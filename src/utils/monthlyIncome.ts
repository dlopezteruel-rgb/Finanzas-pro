import type { RecurringMovementRule, Transaction } from '../types/finance';
import type { FinanceData } from './backup';
import { classificationCatalog } from './budgetCatalog';
import { dateAtDay, realDate, shiftMonth } from './financialCalendar';
import { nextRuleDate, saveMovementRule } from './recurringMovements';
import { positiveCents, saveSharedTransaction } from './sharedExpenses';

type Draft = Omit<Transaction, 'id'>;

export function firstMonthlyIncome(date: string, day: number): string | null {
  if (!realDate(date) || !Number.isInteger(day) || day < 1 || day > 31) return null;
  const month = shiftMonth(date.slice(0, 7), 1);
  return month ? dateAtDay(month, day) : null;
}

// Keep this shortcut from scheduling a second stream for the same account and
// category. Separate streams can still be managed explicitly in recurring movements.
export function existingMonthlyIncome(
  rules: readonly RecurringMovementRule[] | undefined, code: string, walletId: string | undefined, date: string,
) {
  const from = firstMonthlyIncome(date, 1);
  if (!from || !walletId) return undefined;
  return rules?.find(rule => rule.active && !rule.deleted && rule.type === 'INGRESO' && rule.frequency === 'monthly' &&
    rule.code === code && rule.walletId === walletId && nextRuleDate(rule, from) !== null);
}

export function canForecastIncome(tx: Pick<Draft, 'type' | 'recurrence' | 'loanId' | 'transfer' | 'obligationSettlement' | 'reimbursement' | 'splitInfo'>) {
  return tx.type === 'INGRESO' && !tx.recurrence && !tx.loanId && !tx.transfer &&
    !tx.obligationSettlement && !tx.reimbursement && !tx.splitInfo?.isShared;
}

/** Build the manual movement and its optional future proposals in one store mutation. */
export function saveTransactionWithForecast(data: FinanceData, draft: Draft, existingId?: string, payday?: number): FinanceData {
  const next = saveSharedTransaction(data, draft, existingId);
  if (payday === undefined) return next;

  const saved = existingId ? next.transactions.find(t => t.id === existingId) : draft;
  if (!saved || !canForecastIncome(saved)) throw new Error('Solo se puede prever el cobro de un ingreso manual.');
  const startDate = firstMonthlyIncome(saved.date, payday);
  if (!startDate) throw new Error('Fecha inválida.');
  const wallet = data.wallets.find(w => w.name === saved.wallet);
  if (!wallet) throw new Error('La cartera de la regla no existe.');
  const item = classificationCatalog(data.budgetGroups).find(p => p.type === 'INGRESO' && p.code === saved.code);
  if (!item) throw new Error('Selecciona una partida activa para la regla.');
  if (existingMonthlyIncome(data.intelligentFinance?.recurringRules, saved.code, wallet.id, saved.date)) {
    throw new Error('Ya hay una previsión mensual para esta partida y cuenta.');
  }
  // Keep the requested day, even when the first month needs a shorter date.
  return saveMovementRule(next, {
    id: crypto.randomUUID(), concept: saved.description, type: 'INGRESO',
    amountCents: positiveCents(saved.amount), walletId: wallet.id, code: item.code,
    categoryName: item.groupName, subcategoryName: item.name, frequency: 'monthly',
    active: true, day: payday, startDate,
  });
}

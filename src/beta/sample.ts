import { BUDGET_GROUPS } from '../constants/categories';
import type { FinanceData } from '../utils/backup';
import { systemCatalogNames } from '../utils/catalogNames';
import { currentMonth, dateAtDay, shiftMonth } from '../utils/financialCalendar';
import { monthNumber } from '../utils/planningCalendar';
import {
  INITIAL_BUDGET_PLANS,
  INITIAL_CONTACTS,
  INITIAL_LOANS,
  INITIAL_TRANSACTIONS,
  INITIAL_WALLETS,
} from '../utils/seedData';
import { migrateSharedExpenses } from '../utils/sharedExpenses';

const plannedAmounts: Record<string, number> = {
  'INGRESO:L.001.001': 3250, 'INGRESO:F.001.001': 40,
  'GASTO:F.001.001': 980, 'GASTO:F.001.002': 80, 'GASTO:F.003.002': 45,
  'GASTO:E.001.002': 300, 'GASTO:E.002.001': 700, 'GASTO:D.001.004': 60,
};

// Different pay and shopping totals fill the five prior columns of the home chart.
const history = [
  { salary: 3050, groceries: 254.60 },
  { salary: 3340, groceries: 310.75 },
  { salary: 3200, groceries: 276.30 },
  { salary: 3525, groceries: 268.45 },
  { salary: 3100, groceries: 309.20 },
];

export function betaSample(month = currentMonth()): FinanceData {
  const sourceMonth = INITIAL_BUDGET_PLANS[0].monthYear;
  const offset = monthNumber(month) - monthNumber(sourceMonth);
  function moveDate(date: string) {
    const target = shiftMonth(date.slice(0, 7), offset) ?? '0001-01';
    return dateAtDay(target, Number(date.slice(-2)));
  }

  // The quick-entry prompts use the built-in wallet names to select the right account.
  const wallets = INITIAL_WALLETS.map(({ ibanOrDetails, ...wallet }) => wallet);
  const contacts = INITIAL_CONTACTS.map(contact => ({
    ...contact, createdAt: moveDate(contact.createdAt), phoneOrEmail: contact.id + '@example.invalid',
  }));
  const loans = INITIAL_LOANS.map(loan => ({
    ...loan, startDate: moveDate(loan.startDate), entity: 'Banco de ejemplo',
  }));
  const transactions = structuredClone(INITIAL_TRANSACTIONS);
  for (const movement of transactions) {
    movement.date = moveDate(movement.date);
    if (movement.code === 'L.001.001') {
      movement.description = 'Nómina';
      movement.amount = 3250;
    }
    if (movement.id === 'tx-oct-03') movement.description = 'Comunidad del edificio';
    if (movement.loanId) movement.description = movement.description.replace(/ \(\d+\/\d+\)$/, '');
  }

  // Keep the shared debts, pending charge and other one-off purchases in the current month only.
  const recurring = transactions.filter(movement => movement.loanId || movement.id === 'tx-oct-05' ||
    ['L.001.001', 'F.001.001', 'V.002.001'].includes(movement.code));
  const previous = history.flatMap(({ salary, groceries }, index) => {
    const period = shiftMonth(month, index - history.length);
    if (!period) return [];
    return recurring.map(movement => {
      let amount = movement.amount;
      if (movement.code === 'L.001.001') amount = salary;
      if (movement.code === 'V.001.001') amount = groceries;
      return {
        ...movement, id: period + '-' + movement.id, amount,
        date: dateAtDay(period, Number(movement.date.slice(-2))),
      };
    });
  });
  const budgetPlans = INITIAL_BUDGET_PLANS
    .filter(plan => transactions.some(movement => movement.code === plan.code && movement.type === plan.type))
    .map(plan => ({
      ...plan, monthYear: month,
      plannedAmount: plannedAmounts[plan.type + ':' + plan.code] ?? plan.plannedAmount,
    }));

  return migrateSharedExpenses({
    theme: 'dark', budgetGroups: structuredClone(BUDGET_GROUPS), catalogNames: systemCatalogNames(),
    wallets, defaultWalletId: wallets[0].id, contacts, loans, budgetPlans, transactions: [...previous, ...transactions],
  });
}

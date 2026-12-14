import type { MovementType, PlanningLine } from '../types/finance';
import type { FinanceData } from './backup';
import { catalogEntry } from './budgetCatalog';
import { monthlySubitems } from './budgetSubitems';
import { shiftMonth } from './financialCalendar';
import { assertMonth, planCents, planningKey, planningScope, savePlanning } from './planning';
import { effectiveBudgetPlans } from './planningBasis';
import { planningRange } from './planningCalendar';

export interface PeriodEdit {
  month: string;
  type: MovementType;
  code: string;
  amountCents: number;
  scope: string;
}

export function periodMonths(first: string, count: number): string[] {
  if (!Number.isInteger(count) || count < 1 || count > 12) {
    throw new Error('Selecciona entre 1 y 12 meses consecutivos.');
  }
  const last = shiftMonth(first, count - 1);
  if (!last) throw new Error('Periodo inválido; usa AAAA-MM entre 0001 y 9999.');
  return planningRange(first, last);
}

/** Apply only edited base amounts. The store commits the whole result in one mutation. */
export function applyPeriodEdits(data: FinanceData, edits: readonly PeriodEdit[]): FinanceData {
  if (!edits.length) return data;
  const byMonth = new Map<string, Map<string, PeriodEdit>>();
  for (const edit of edits) {
    assertMonth(edit.month);
    const cells = byMonth.get(edit.month) ?? new Map<string, PeriodEdit>();
    const key = planningKey(edit);
    if (cells.has(key)) throw new Error('Partidas inválidas o duplicadas.');
    cells.set(key, edit);
    byMonth.set(edit.month, cells);
  }
  const months = [...byMonth.keys()].sort();
  planningRange(months[0], months[months.length - 1]);

  let next = data;
  for (const month of months) {
    const scope = planningScope(data, month);
    const bases = new Map(data.budgetPlans.filter(p => p.monthYear === month).map(p => [planningKey(p), p.plannedAmount]));
    const changes: PlanningLine[] = [];
    for (const [key, cell] of byMonth.get(month)!) {
      if (cell.scope !== scope) throw new Error('La previsión ha cambiado. Descarta el borrador local y revisa los datos actualizados.');
      const { group, item } = catalogEntry(data, cell);
      if (!group || !item || group.deleted || item.deleted) throw new Error('La partida ya no existe.');
      if (group.archived || item.archived) {
        throw new Error('Catálogo: la previsión de una partida o familia archivada es de solo lectura. Reactiva primero sin modificar importes.');
      }
      if (monthlySubitems(data, month, cell)) {
        throw new Error('Esta base se calcula desde sus subítems. Edita el desglose en Planificación.');
      }
      if (cell.amountCents !== planCents(bases.get(key) ?? 0)) {
        changes.push({ type: cell.type, code: cell.code, amountCents: cell.amountCents });
      }
    }
    if (!changes.length) continue;
    const savings = data.planningMonths?.find(m => m.monthYear === month)?.savingsCents ?? 0;
    next = savePlanning(next, month, changes, savings, scope);
  }
  // A representable base plus a carryover must also be exactly representable.
  if (next !== data && next.planningAutomation?.carryovers.length) effectiveBudgetPlans(next);
  return next;
}

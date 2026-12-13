import type { MonthlyBudgetRow } from '../types/finance';

/** Unplanned spending counts towards actuals, but has no target to measure progress against. */
export function budgetRowsForDisplay(rows: readonly MonthlyBudgetRow[]): MonthlyBudgetRow[] {
  return rows.map(row => row.previsto > 0 ? row : { ...row, percent: 0, status: 'neutral' });
}

export function exceedsSpendingLimit(row: MonthlyBudgetRow): boolean {
  return row.type === 'GASTO' && row.previsto > 0 && row.status === 'exceeded';
}

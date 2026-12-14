import type { BudgetGroup, BudgetPartida, MonthlyBudgetRow } from '../types/finance';
import { planningKey } from './planning';

export const budgetColumns = ['name', 'planned', 'spent', 'remaining'] as const;
export type BudgetColumn = typeof budgetColumns[number];
export type BudgetOrder =
  | { mode: 'groups'; column: 'manual' }
  | { mode: 'groups' | 'list'; column: BudgetColumn; direction: 'asc' | 'desc' };
export const manualOrder: BudgetOrder = { mode: 'groups', column: 'manual' };

export function chooseColumn(order: BudgetOrder, column: BudgetOrder['column']): BudgetOrder {
  if (column === 'manual') return manualOrder;
  const ascending = order.column === column ? order.direction === 'desc' : column === 'name';
  return { mode: order.mode, column, direction: ascending ? 'asc' : 'desc' };
}

export function changeMode(order: BudgetOrder, mode: BudgetOrder['mode']): BudgetOrder {
  if (order.column === 'manual') {
    return mode === 'list' ? { mode, column: 'spent', direction: 'desc' } : manualOrder;
  }
  return { ...order, mode };
}

export type SavedAmounts = ReadonlyMap<string, Pick<MonthlyBudgetRow, 'previsto' | 'ejecutado'>>;
interface Values {
  name: string;
  planned: number;
  spent: number;
  remaining: number | null;
}
export interface BudgetEntry extends Values {
  group: BudgetGroup;
  item: BudgetPartida;
}
interface Family extends Values {
  group: BudgetGroup;
  entries: BudgetEntry[];
}

function values(name: string, planned: number, spent: number): Values {
  return { name, planned, spent, remaining: planned > 0 ? planned - spent : null };
}

// Compare committed effective amounts in cents. A dash is not a zero balance.
// Equal values retain their manual order in either direction.
function comparator(order: BudgetOrder, language: string) {
  if (order.column === 'manual') return null;
  const { column, direction } = order;
  const sign = direction === 'asc' ? 1 : -1;
  if (column === 'name') {
    const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
    return (a: Values, b: Values) => sign * collator.compare(a.name.trim(), b.name.trim());
  }
  return (a: Values, b: Values) => {
    const left = a[column], right = b[column];
    if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
    return sign * (left - right);
  };
}

// Only the new presentation arrays are sorted. Keep the actual owner alongside
// each item: built-in items may store a subgroup code instead of its parent.
export function budgetProjection(groups: readonly BudgetGroup[], amounts: SavedAmounts, order: BudgetOrder,
  language: string, familyName: (g: BudgetGroup) => string, itemName: (p: BudgetPartida) => string) {
  const compare = comparator(order, language);
  const families: Family[] = groups.map(group => {
    let planned = 0, spent = 0;
    const entries = group.partidas.map(item => {
      const row = amounts.get(planningKey(item));
      const target = Math.round((row?.previsto ?? 0) * 100);
      const actual = Math.round((row?.ejecutado ?? 0) * 100);
      planned += target;
      spent += actual;
      return { item, group, ...values(itemName(item), target, actual) };
    });
    return { group, entries, ...values(familyName(group), planned, spent) };
  });
  const entries = families.flatMap(family => family.entries);
  if (compare) {
    if (order.mode === 'list') entries.sort(compare);
    else {
      families.sort(compare);
      for (const family of families) family.entries.sort(compare);
    }
  }
  return { families, entries };
}

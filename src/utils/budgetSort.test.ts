import test from 'node:test';
import assert from 'node:assert/strict';
import type { BudgetGroup, BudgetPartida } from '../types/finance';
import { budgetProjection, chooseColumn, changeMode, manualOrder, type BudgetOrder } from './budgetSort';

const group = (name: string, codes: string[]): BudgetGroup => ({
  type: 'GASTO', code: name, name,
  partidas: codes.map(code => ({ code, name: code, groupCode: 'subgroup', groupName: name, type: 'GASTO', keywords: [] })),
});
const data = [group('B', ['high', 'low']), group('A', ['over', 'none']), group('Empty', [])];
const amounts = new Map([
  ['GASTO:high', { previsto: 1000, ejecutado: 10 }],
  ['GASTO:low', { previsto: 10.02, ejecutado: 10 }],
  ['GASTO:over', { previsto: 90, ejecutado: 100.12 }],
  ['GASTO:none', { previsto: 0, ejecutado: 25 }],
  ['INGRESO:over', { previsto: 2000, ejecutado: 3000 }],
]);
const names: Record<string,string> = { high: 'Zumo', low: 'Árbol 10', over: 'Árbol 2', none: 'Pan' };
const projection = (order: BudgetOrder) => budgetProjection(data, amounts, order, 'es',
  family => family.name, (item: BudgetPartida) => names[item.code]);
const list = changeMode(manualOrder, 'list');
const orderedIds = (order: BudgetOrder) => projection(order).entries.map(row => row.item.code);

test('budget list compares integer cents and keeps the original order of ties', () => {
  const snapshot = JSON.stringify(data);
  assert.deepEqual(orderedIds(list), ['over','none','high','low']);
  assert.deepEqual(orderedIds(chooseColumn(list, 'spent')), ['high','low','none','over']);
  const planned = chooseColumn(list, 'planned');
  assert.deepEqual(orderedIds(planned), ['high','over','low','none']);
  assert.deepEqual(orderedIds(chooseColumn(planned, 'planned')), ['none','low','over','high']);
  assert.deepEqual(projection(planned).entries.map(row => row.group.code), ['B','A','B','A']);
  assert.equal(JSON.stringify(data), snapshot);
  assert.deepEqual(chooseColumn(planned, 'manual'), manualOrder);
  assert.deepEqual(orderedIds(manualOrder), ['high','low','over','none']);
});

test('budget remainder puts no target last in both directions and keeps signed amounts', () => {
  const byLeft = chooseColumn(list, 'remaining');
  assert.deepEqual(projection(byLeft).entries.map(row => row.remaining), [99000,2,-1012,null]);
  assert.deepEqual(orderedIds(chooseColumn(byLeft, 'remaining')), ['over','low','high','none']);
});

test('budget sorting uses translated labels, local collation and natural numbers', () => {
  const byName = chooseColumn(list, 'name');
  assert.deepEqual(orderedIds(byName), ['over','low','none','high']);
  assert.deepEqual(orderedIds(chooseColumn(byName, 'name')), ['high','none','low','over']);
});

test('group ordering includes complete totals, independent sibling order and empty groups', () => {
  const bySpent = changeMode(list, 'groups');
  assert.deepEqual(projection(bySpent).families.map(f => [f.group.code, f.spent, f.entries.map(row => row.item.code)]),
    [['A',12512,['over','none']],['B',2000,['high','low']],['Empty',0,[]]]);
  const byPlanned = chooseColumn(bySpent, 'planned');
  assert.deepEqual(projection(byPlanned).families.map(f => f.planned), [101002,9000,0]);
  assert.deepEqual(projection(chooseColumn(byPlanned, 'planned')).families.map(f => f.entries.map(row => row.item.code)),
    [[],['none','over'],['low','high']]);
  assert.deepEqual(projection(manualOrder).families.map(f => f.group.code), ['B','A','Empty']);
});

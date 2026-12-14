import test from 'node:test';
import assert from 'node:assert/strict';
import type { FinanceData } from './backup';
import { applyPeriodEdits, periodMonths, type PeriodEdit } from './periodPlanning';
import { planningScope, reconcilePlanning, savePlanning } from './planning';
import { effectiveBudgetPlans, emptyAutomation } from './planningBasis';

const dec = '2026-12', jan = '2027-01';
const expense = { type: 'GASTO' as const, code: 'A' };
const income = { type: 'INGRESO' as const, code: 'A' };
const base = (): FinanceData => ({
  theme: 'dark', contacts: [], transactions: [], wallets: [], loans: [], budgetPlans: [],
  budgetGroups: [
    { type: 'GASTO', code: 'G', name: 'Gastos', partidas: [
      { ...expense, groupCode: 'G', groupName: 'Gastos', name: 'Comida', keywords: [] },
    ] },
    { type: 'INGRESO', code: 'I', name: 'Ingresos', partidas: [
      { ...income, groupCode: 'I', groupName: 'Ingresos', name: 'Nómina', keywords: [] },
    ] },
  ],
});
const edit = (data: FinanceData, month: string, amountCents: number): PeriodEdit =>
  ({ ...expense, month, amountCents, scope: planningScope(data, month) });

test('Periodo consecutivo de 1 a 12 meses con cambio de año y límites de calendario', () => {
  assert.deepEqual(periodMonths('9999-12', 1), ['9999-12']);
  assert.deepEqual(periodMonths(dec, 2), [dec, jan]);
  assert.deepEqual(periodMonths(dec, 3), [dec, jan, '2027-02']);
  const months = periodMonths(dec, 12);
  assert.equal(months.length, 12);
  assert.equal(months[11], '2027-11');
  for (const n of [0, -1, 13, 1.5, NaN, Infinity]) assert.throws(() => periodMonths(dec, n));
  for (const m of ['0000-01', '2027-13', '2027-1', '9999-12']) assert.throws(() => periodMonths(m, 2));
  const d = base();
  assert.throws(() => applyPeriodEdits(d, [edit(d, dec, 1), edit(d, '2027-12', 2)]), /12 meses/);
  const year = applyPeriodEdits(d, months.map((m, i) => edit(d, m, i + 1)));
  assert.deepEqual(year.budgetPlans.map(p => p.plannedAmount), months.map((_, i) => (i + 1) / 100));
});

test('Una revisión por mes modificado, sin alterar ahorro, aprobación, histórico ni meses intermedios', () => {
  const d = base();
  d.budgetPlans = [
    { monthYear: dec, type: 'GASTO', code: 'histórico', plannedAmount: 12.31 },
    { monthYear: jan, ...expense, plannedAmount: 8 },
  ];
  const data = savePlanning(d, dec, [{ ...income, amountCents: 50000 }], 1000, planningScope(d, dec), true);
  const before = structuredClone(data);
  const next = applyPeriodEdits(data, [
    edit(data, '2027-02', 4550), edit(data, dec, 2501), { ...edit(data, dec, 60000), ...income },
  ]);
  assert.deepEqual(data, before);
  assert.deepEqual(reconcilePlanning(data, next), next);
  assert.deepEqual(next.planningMonths, [
    { ...before.planningMonths![0], revision: 2 },
    { monthYear: '2027-02', savingsCents: 0, revision: 1 },
  ]);
  assert.deepEqual(next.budgetPlans, [
    ...d.budgetPlans, { monthYear: dec, ...expense, plannedAmount: 25.01 },
    { monthYear: dec, ...income, plannedAmount: 600 }, { monthYear: '2027-02', ...expense, plannedAmount: 45.5 },
  ]);
});

test('Cero quita solo la base editada, conserva arrastres y reglas, y no genera meses vacíos', () => {
  const d = base();
  d.budgetPlans.push({ monthYear: jan, ...expense, plannedAmount: 35 });
  d.planningMonths = [{ monthYear: jan, savingsCents: 500, revision: 2 }];
  d.planningAutomation = {
    ...emptyAutomation(),
    rules: [{ id: 'r', name: 'Mes', target: 'GASTO', code: 'A', amountCents: 3500, frequency: 'monthly', active: true, startMonth: jan }],
    carryovers: [{
      ...expense, id: 'c', fromMonth: dec, toMonth: jan, amountCents: 400, sourceBaseCents: 400,
      sourceExecutedCents: 0, sourceSignature: '0123456789abcdef', createdAt: '2027-01-03T00:00:00.000Z',
    }],
  };
  assert.equal(applyPeriodEdits(d, []), d);
  assert.equal(applyPeriodEdits(d, [edit(d, dec, 0), edit(d, jan, 3500)]), d);
  const next = applyPeriodEdits(d, [edit(d, jan, 0), edit(d, dec, 0)]);
  assert.deepEqual(next.budgetPlans, []);
  assert.deepEqual(next.planningMonths, [{ monthYear: jan, savingsCents: 500, revision: 3 }]);
  assert.equal(next.planningAutomation, d.planningAutomation);
  assert.deepEqual(effectiveBudgetPlans(next), [{ monthYear: jan, ...expense, plannedAmount: 4 }]);
});

test('Conflicto en cualquier celda, duplicado o importe inválido cancela la edición completa', () => {
  const d = base();
  const stale = edit(d, jan, 0);
  const data = savePlanning(d, jan, [], 500, stale.scope);
  const before = structuredClone(data);
  const a = edit(data, dec, 500);
  assert.throws(() => applyPeriodEdits(data, [a, stale]), /ha cambiado/);
  assert.throws(() => applyPeriodEdits(data, [a, { ...edit(data, jan, 10), ...income }, stale]), /ha cambiado/);
  assert.throws(() => applyPeriodEdits(data, [a, a]), /duplicadas/);
  for (const amount of [-1, 0.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => applyPeriodEdits(data, [a, edit(data, jan, amount)]));
  }
  assert.deepEqual(data, before);
});

test('Padres con desglose solo se bloquean en el mes y tipo correspondientes', () => {
  const d = base();
  d.budgetPlans.push({ monthYear: dec, ...expense, plannedAmount: 10 });
  d.budgetSubitems = {
    items: [{ ...expense, id: 's', name: 'Pan', order: 0, archived: false }],
    months: [{ ...expense, monthYear: dec, lines: [{ subitemId: 's', amountCents: 1000 }] }],
  };
  assert.throws(() => applyPeriodEdits(d, [edit(d, dec, 0)]), /subítems/);
  const next = applyPeriodEdits(d, [edit(d, jan, 100), { ...edit(d, dec, 500), ...income }]);
  assert.equal(next.budgetSubitems, d.budgetSubitems);
  assert.deepEqual(next.budgetPlans[0], d.budgetPlans[0]);
});

test('Las partidas históricas, borradas o archivadas y sus familias quedan protegidas', () => {
  const d = base();
  const a = edit(d, dec, 123);
  assert.throws(() => applyPeriodEdits(d, [{ ...a, code: 'histórica' }]), /no existe/);
  const group = d.budgetGroups[0];
  for (const target of [group.partidas[0], group]) {
    target.archived = true;
    assert.throws(() => applyPeriodEdits(d, [a]), /solo lectura/);
    target.deleted = true;
    assert.throws(() => applyPeriodEdits(d, [a]), /no existe/);
    delete target.deleted;
    delete target.archived;
  }
});

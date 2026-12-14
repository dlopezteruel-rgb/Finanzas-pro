import assert from 'node:assert/strict';
import test from 'node:test';
import { multilingualCatalogFixture } from '../../scripts/multilingualCatalogFixture';
import { BUDGET_GROUPS } from '../constants/categories';
import type { BudgetGroup, Transaction } from '../types/finance';
import { editCatalog } from '../utils/budgetCatalog';
import { changePartidaGroup } from '../utils/budgetChanges';
import { INITIAL_TRANSACTIONS } from '../utils/seedData';
import { transferPair } from '../utils/transfers';
import { matchesFamily, transactionFamilies } from './transactionFamilies';
import { visibleEconomicTotals } from './transactionTotals';

const label = (group: BudgetGroup) => group.name;

test('Movimientos agrupa los subgrupos de ejemplo y distingue códigos repetidos entre gastos e ingresos', () => {
  const data = structuredClone({ records: INITIAL_TRANSACTIONS, groups: BUDGET_GROUPS });
  const { options, byId } = transactionFamilies(data.records, data.groups, label, 'es');
  const family = (code: string, type = 'GASTO') => byId.get(data.records.find(t => t.type === type && t.code === code)!.id);
  assert.equal(family('F.001.001')?.label, 'FIJOS');
  assert.equal(family('F.001.001', 'INGRESO')?.label, 'FINANCIEROS');
  assert.equal(family('V.001.001')?.key, 'GASTO:V_EXP');
  assert.equal(family('V.001.001'), family('V.002.001'));
  assert.equal(options.filter(f => f.label === 'VARIABLES').length, 1);
  assert.ok(!options.some(f => f.label === 'PATRIMONIALES'));
  assert.deepEqual(data, { records: INITIAL_TRANSACTIONS, groups: BUDGET_GROUPS });
});

test('El filtro sigue a la partida movida y la familia renombrada sin actualizar el movimiento', () => {
  const data = multilingualCatalogFixture();
  const original = structuredClone(data.transactions);
  const item = data.budgetGroups.find(g => g.code === 'V_EXP')!.partidas.find(p => p.code === 'V.001.002')!;
  const moved = changePartidaGroup(data, item, 'family-fixture-custom');
  const renamed = editCatalog(moved, {kind:'renameFamily', code:'family-fixture-custom', name:'Ámbito personal'});
  const { byId, options } = transactionFamilies(renamed.transactions, renamed.budgetGroups, label, 'es');
  assert.deepEqual(options.map(f => f.label), ['Ámbito personal', 'LABORALES']);
  assert.equal(byId.get('shared')?.key, 'GASTO:family-fixture-custom');
  assert.equal(byId.get('shared'), byId.get('pending'));
  assert.ok(matchesFamily(byId.get('shared'), ' AMBITO '));
  assert.ok(!matchesFamily(byId.get('shared'), 'variables'));
  const selection = renamed.transactions.filter(t => byId.get(t.id)?.key === 'GASTO:family-fixture-custom');
  assert.deepEqual(visibleEconomicTotals(renamed.transactions, selection), { income: 0, expenses: 15 });
  assert.deepEqual(renamed.transactions, original);
});

test('El idioma cambia los nombres y su orden sin afectar a las claves ni perder familias archivadas', () => {
  const data = multilingualCatalogFixture();
  const groups = data.budgetGroups.map(g => ({ ...g, archived: true }));
  const { options, byId } = transactionFamilies(data.transactions, groups, g => g.code === 'V_EXP' ? 'Budget 2' : 'Budget 10', 'en');
  assert.deepEqual(options.map(f => f.label), ['Budget 2', 'Budget 10']);
  assert.equal(byId.get('pending')?.key, 'GASTO:V_EXP');
  assert.ok(matchesFamily(byId.get('income'), 'budget 10'));
});

test('Las categorías históricas de los dos tipos se mantienen separadas del catálogo y entre sí', () => {
  const base = INITIAL_TRANSACTIONS[0];
  const records: Transaction[] = [
    { ...base, id:'existing', type:'INGRESO', code:'L.001.001' },
    { ...base, id:'other', type:'INGRESO', code:'unknown', categoryName:'LABORALES' },
    { ...base, id:'one', type:'GASTO', code:'unknown', categoryName:'LABORALES' },
    { ...base, id:'two', type:'GASTO', code:'other', categoryName:'LABORALES' },
  ];
  const { options, byId } = transactionFamilies(records, BUDGET_GROUPS, label, 'es');
  assert.equal(options.length, 3);
  assert.equal(byId.get('one'), byId.get('two'));
  assert.equal(byId.get('one')?.key, 'historical:GASTO:LABORALES');
  assert.equal(byId.get('other')?.key, 'historical:INGRESO:LABORALES');
  assert.equal(byId.get('existing')?.key, 'INGRESO:L');
});

test('Los traspasos y cobros vinculados no heredan la familia de un seguro con el mismo código', () => {
  const data = multilingualCatalogFixture();
  const [out, incoming] = transferPair(data.wallets, {
    amount: 25, date: '2026-11-02', processed: true, fromWalletId: 'bank', toWalletId: 'rev', concept: '',
  }, 'another');
  const records: Transaction[] = [out, incoming,
    { ...out, id:'older', transfer:undefined },
    { ...out, id:'insurance', transfer:undefined, subcategoryName:'Seguro médico' },
    ...data.transactions.filter(t => t.reimbursement),
  ];
  const { options, byId } = transactionFamilies(records, data.budgetGroups, label, 'es');
  assert.deepEqual([...byId.keys()], ['insurance']);
  assert.deepEqual(options.map(f => f.label), ['FIJOS']);
  assert.equal(matchesFamily(byId.get(out.id), 'fijos'), false);
});

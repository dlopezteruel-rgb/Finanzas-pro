import test from 'node:test';
import assert from 'node:assert/strict';
import { intelligentFixture } from '../../scripts/intelligentFixture';
import { memoryFinanceStorage } from '../platform/financeBinding';
import type { Transaction } from '../types/finance';
import { DATA_KEY, makeBackup, parseBackup } from './backup';
import { calculateWalletBalances } from './finance';
import { FinanceStore } from './financeStore';
import { existingMonthlyIncome, firstMonthlyIncome, saveTransactionWithForecast } from './monthlyIncome';
import { applyOccurrenceBatch, occurrencePreviews, occurrenceScope } from './recurringMovements';

const salary: Omit<Transaction, 'id'> = {
  date: '2028-01-26', amount: 1250.37, type: 'INGRESO', code: 'i',
  categoryName: 'Ingresos ficticios', subcategoryName: 'Nómina ficticia',
  description: 'Nómina principal', wallet: 'BANCO FICTICIO', processed: true,
};

test('El día de cobro se aplica desde el mes siguiente, con calendario real', () => {
  assert.equal(firstMonthlyIncome('2026-12-01', 1), '2027-01-01');
  assert.equal(firstMonthlyIncome('2027-01-26', 31), '2027-02-28');
  assert.equal(firstMonthlyIncome('2028-01-26', 30), '2028-02-29');
  assert.equal(firstMonthlyIncome('2028-03-26', 31), '2028-04-30');
  assert.equal(firstMonthlyIncome('2028-04-26', 17), '2028-05-17');
  for (const day of [0, -1, 1.5, 32, NaN, Infinity]) assert.equal(firstMonthlyIncome(salary.date, day), null);
  for (const date of ['', '2028-02-30', '9999-12-01']) assert.equal(firstMonthlyIncome(date, 15), null);
});

test('Una nómina con previsión se guarda una sola vez. Las propuestas no crean movimientos ni presupuestos', async () => {
  const storage = memoryFinanceStorage();
  const store = new FinanceStore(storage, intelligentFixture(), async write => write());
  const data = await store.mutate(draft => saveTransactionWithForecast(draft, salary, undefined, 31));
  assert.equal(data.transactions.length, 1);
  assert.equal(data.transactions[0].recurrence, undefined);
  assert.deepEqual(data.budgetPlans, []);
  const rule = data.intelligentFinance!.recurringRules[0];
  assert.equal(data.intelligentFinance!.recurringRules.length, 1);
  assert.equal(rule.day, 31);
  assert.equal(rule.startDate, '2028-02-29');
  assert.equal(rule.amountCents, 125037);
  assert.equal(rule.walletId, 'bank');
  assert.equal(rule.concept, salary.description);
  assert.equal(calculateWalletBalances(data.wallets, data.transactions)[salary.wallet], 2250.37);
  const restored = new FinanceStore(storage, intelligentFixture(), async write => write()).data;
  assert.deepEqual(occurrencePreviews(restored, '2028-01', '2028-04').map(o => [o.dueDate, o.status]), [
    ['2028-02-29', 'proposed'], ['2028-03-31', 'proposed'], ['2028-04-30', 'proposed'],
  ]);
  assert.equal(restored.transactions.length, 1);
  assert.deepEqual(restored.intelligentFinance!.occurrences, []);
  const before = storage.getItem(DATA_KEY);
  await assert.rejects(store.mutate(d => saveTransactionWithForecast(d, { ...salary, amount: 1750 }, undefined, 15)), /previsión mensual/);
  assert.equal(storage.getItem(DATA_KEY), before);
  assert.equal(store.data.transactions.length, 1);
});

test('Añadir la previsión al editar en una copia anterior conserva la nómina y su identificador', () => {
  const simple = saveTransactionWithForecast(intelligentFixture(), salary);
  assert.equal(simple.intelligentFinance, undefined);
  assert.equal(makeBackup(simple).version, '2.5');
  const imported = parseBackup(JSON.stringify(makeBackup(simple)));
  const id = imported.transactions[0].id;
  const scheduled = saveTransactionWithForecast(imported, { ...salary, amount: 1400 }, id, 23);
  assert.deepEqual(scheduled.transactions.map(t => [t.id, t.amount]), [[id, 1400]]);
  const edited = saveTransactionWithForecast(scheduled, { ...salary, amount: 1450 }, id);
  assert.deepEqual(edited.transactions.map(t => [t.id, t.amount]), [[id, 1450]]);
  assert.equal(edited.intelligentFinance!.recurringRules[0].amountCents, 140000);
  assert.equal(edited.intelligentFinance!.recurringRules.length, 1);
});

test('Solo bloquean una segunda previsión las reglas mensuales vigentes de la misma partida y cuenta', () => {
  const data = saveTransactionWithForecast(intelligentFixture(), salary, undefined, 31);
  const rule = data.intelligentFinance!.recurringRules[0];
  assert.equal(existingMonthlyIncome([rule], 'i', 'bank', salary.date), rule);
  assert.equal(existingMonthlyIncome([rule], 'i', 'other', salary.date), undefined);
  const otherRules = [
    { ...rule, code: 'other' }, { ...rule, type: 'GASTO' as const }, { ...rule, active: false },
    { ...rule, active: false, deleted: true }, { ...rule, frequency: 'quarterly' as const },
    { ...rule, startDate: '2027-03-31', endDate: '2028-01-31' },
  ];
  assert.equal(existingMonthlyIncome(otherRules, 'i', 'bank', salary.date), undefined);
});

test('El motor detecta cobros manuales coincidentes y evita volver a programar uno periódico', () => {
  const data = saveTransactionWithForecast(intelligentFixture(), salary, undefined, 26);
  const first = '2028-02';
  const occurrence = occurrencePreviews(data, first)[0];
  const manual = saveTransactionWithForecast(data, { ...salary, date: occurrence.dueDate });
  const batch = { first, last: first, ids: [occurrence.id], action: 'register' as const, acknowledgeCollisions: false };
  assert.throws(() => applyOccurrenceBatch(manual, { ...batch, scope: occurrenceScope(manual) }), /coincidencia/);
  const registered = applyOccurrenceBatch(data, { ...batch, scope: occurrenceScope(data) });
  const linked = registered.transactions.find(t => t.recurrence)!;
  assert.equal(linked.processed, false);
  assert.throws(() => saveTransactionWithForecast(registered, salary, linked.id, 26), /ingreso manual/);
});

test('Si la regla es inválida no se persiste el movimiento parcial ni cambia el saldo', async () => {
  const storage = memoryFinanceStorage();
  const store = new FinanceStore(storage, intelligentFixture(), async write => write());
  await assert.rejects(store.mutate(d => saveTransactionWithForecast(d, salary, undefined, 32)), /Fecha/);
  for (const overrides of [
    { amount: 0 }, { amount: 0.001 }, { code: 'missing' }, { wallet: 'missing' },
    { type: 'GASTO' as const }, { loanId: 'loan' }, { description: ' ' }, { description: 'x'.repeat(501) },
  ]) await assert.rejects(store.mutate(d => saveTransactionWithForecast(d, { ...salary, ...overrides }, undefined, 20)));
  const archived = intelligentFixture();
  archived.budgetGroups[0].partidas[0].archived = true;
  assert.throws(() => saveTransactionWithForecast(archived, salary, undefined, 20), /partida activa/);
  assert.equal(storage.getItem(DATA_KEY), null);
  assert.deepEqual(store.data.transactions, []);
  assert.equal(store.data.intelligentFinance, undefined);
  assert.equal(calculateWalletBalances(store.data.wallets, store.data.transactions)[salary.wallet], 1000);
});

test('Un fallo del almacenamiento deja intacta la copia anterior con su ingreso pendiente', async () => {
  const storage = memoryFinanceStorage();
  const store = new FinanceStore(storage, intelligentFixture(), async write => write());
  const pending = { ...salary, processed: false };
  const previous = await store.mutate(d => saveTransactionWithForecast(d, pending));
  const snapshot = storage.getItem(DATA_KEY);
  const setItem = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === DATA_KEY) throw new Error('Cuota agotada');
    return setItem(key, value);
  };
  await assert.rejects(store.mutate(d => saveTransactionWithForecast(d, salary, previous.transactions[0].id, 27)));
  assert.equal(storage.getItem(DATA_KEY), snapshot);
  assert.equal(store.data.transactions[0].processed, false);
  assert.equal(store.data.intelligentFinance, undefined);
  assert.equal(calculateWalletBalances(store.data.wallets, store.data.transactions)[salary.wallet], 1000);
});

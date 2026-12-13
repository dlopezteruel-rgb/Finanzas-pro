import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nProvider } from '../i18n';
import type { BudgetSubitem, Transaction } from '../types/finance';
import { sortByLabel } from '../utils/sortByLabel';
import { SubitemSelector } from './SubitemSelector';
import { TransactionsView } from './TransactionsView';

const optionValues = (html: string) =>
  Array.from(html.matchAll(/<option\b[^>]*\bvalue="([^"]*)"/g), match => match[1]);

test('Menús: se ordena la etiqueta visible según el idioma, con números naturales y empates estables', () => {
  const items = Object.freeze(['Nube', 'Ñandú', 'Oca', 'Árbol 10', ' Árbol 2 ', 'arbol 2']
    .map((label, id) => Object.freeze({ id, label })));
  const sorted = sortByLabel(items, i => i.label, 'es');
  assert.deepEqual(sorted.map(i => i.id), [4, 5, 3, 0, 1, 2]);
  assert.equal(sorted[0], items[4]);
  assert.deepEqual(sortByLabel(items, i => i.label, 'en').map(i => i.id), [4, 5, 3, 1, 0, 2]);
  assert.deepEqual(items.map(i => i.id), [0, 1, 2, 3, 4, 5]);
});

test('Subpartidas: se mantiene la opción vacía y la selección archivada del movimiento', () => {
  const item: BudgetSubitem = { id: 'old', name: 'Zeta', type: 'GASTO', code: 'A', order: 0, archived: true };
  const items = [item, { ...item, id: 'inactive' }, { ...item, id: 'other', code: 'B', archived: false },
    { ...item, id: 'last', name: 'Café 10', order: 1, archived: false },
    { ...item, id: 'first', name: 'Café 2', order: 2, archived: false }];
  const before = structuredClone(items);
  const render = (value: string) => renderToStaticMarkup(<I18nProvider requested="es">
    <SubitemSelector items={items} type="GASTO" code="A" value={value} onChange={() => {}} />
  </I18nProvider>);
  const html = render('old');
  assert.deepEqual(optionValues(html), ['', 'first', 'last', 'old']);
  assert.match(html, /<option(?=[^>]*value="old")(?=[^>]*selected)/);
  assert.deepEqual(optionValues(render('')), ['', 'first', 'last']);
  assert.deepEqual(items, before);
});

test('Movimientos: el filtro de carteras conserva Todas y no cambia los datos históricos', () => {
  const transactions = ['Cuenta 10', 'Cuenta 2', 'Ático', 'Cuenta 2'].map((wallet, i): Transaction => ({
    id: String(i), date: '2026-01-01', amount: 10, type: 'GASTO', code: 'A',
    categoryName: 'Grupo', subcategoryName: 'Partida', description: 'Compra', wallet, processed: true,
  }));
  const before = structuredClone(transactions);
  const noop = () => {};
  const html = renderToStaticMarkup(<I18nProvider requested="es">
    <TransactionsView transactions={transactions} onToggleProcessed={noop} onDeleteTransaction={noop}
      onEditTransaction={noop} onOpenNewTransaction={noop} />
  </I18nProvider>);
  const wallets = html.match(/<select\b[^>]*>[\s\S]*?<\/select>/g)?.find(select => select.includes('Cuenta 10'));
  assert.deepEqual(optionValues(wallets ?? ''), ['ALL', 'Ático', 'Cuenta 2', 'Cuenta 10']);
  assert.deepEqual(transactions, before);
});

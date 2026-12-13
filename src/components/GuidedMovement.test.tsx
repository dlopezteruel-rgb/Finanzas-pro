import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nProvider, languages, type Language } from '../i18n';
import { guidedMovement } from '../i18n/guidedMovement';
import { CatalogNamesProvider } from '../i18n/catalogNames';
import { BUDGET_GROUPS } from '../constants/categories';
import type { MovementType } from '../types/finance';
import type { FinanceData } from '../utils/backup';
import { classificationCatalog } from '../utils/budgetCatalog';
import { systemCatalogNames } from '../utils/catalogNames';
import { budgetSubitemFixture } from '../../scripts/budgetSubitemFixture';
import { GuidedCategories, GuidedOptions } from './GuidedMovement';

function fixture(): FinanceData {
  return { ...budgetSubitemFixture(true, true), budgetGroups: structuredClone(BUDGET_GROUPS), catalogNames: systemCatalogNames() };
}
function render(data: FinanceData, type: MovementType, language: Language = 'es') {
  return renderToStaticMarkup(<I18nProvider requested={language}><CatalogNamesProvider value={data}>
    <GuidedCategories type={type} active={classificationCatalog(data.budgetGroups)} value="V.001.001"
      onChange={() => assert.fail('No debe autoseleccionar ninguna categoría')}/>
  </CatalogNamesProvider></I18nProvider>);
}

test('Registro guiado ofrece tres accesos por tipo y conserva la elección en los cinco idiomas', () => {
  const data = fixture(), before = structuredClone(data);
  for (const language of Object.keys(languages) as Language[]) {
    const expense = render(data, 'GASTO', language), income = render(data, 'INGRESO', language);
    for (const key of ['market','dining','transit'] as const) assert.ok(expense.includes(guidedMovement[language][key]));
    for (const key of ['salary','bonus','sale'] as const) assert.ok(income.includes(guidedMovement[language][key]));
    assert.equal(expense.match(/aria-pressed="true"/g)?.length, 1);
    assert.equal(income.includes('aria-pressed="true"'), false);
  }
  assert.deepEqual(data, before);
});

test('Los atajos omiten partidas archivadas, borradas, trasladadas, personalizadas o de procedencia desconocida', () => {
  const data = fixture();
  const find = (code: string) => data.budgetGroups.flatMap(g => g.partidas).find(p => p.type === 'GASTO' && p.code === code)!;
  find('V.001.001').archived = true;
  find('V.001.002').deleted = true;
  find('V.002.002').groupCode = 'nuevo';
  assert.equal(render(data, 'GASTO'), '');
  data.budgetGroups.find(g => g.code === 'L')!.archived = true;
  const income = render(data, 'INGRESO');
  assert.ok(income.includes('Venta ocasional'));
  assert.ok(!income.includes('Nómina'));
  data.catalogNames!.items = data.catalogNames!.items.filter(p => p.code !== 'X.001.001');
  assert.equal(render(data, 'INGRESO'), '');
  assert.equal(render({ ...fixture(), catalogNames: undefined }, 'GASTO'), '');
});

test('Las opciones comienzan recogidas solo si ya hay cuenta de destino', () => {
  const renderOptions = (wallet?: string) => renderToStaticMarkup(<I18nProvider requested="es">
    <GuidedOptions status="Pagado" wallet={wallet} shared={false} error={false}><input /></GuidedOptions>
  </I18nProvider>);
  assert.match(renderOptions('Prueba'), /aria-expanded="false".*Prueba.*Pagado/);
  assert.match(renderOptions(), /aria-expanded="true".*Selecciona una cuenta/);
});

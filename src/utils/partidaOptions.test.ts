import test from 'node:test';
import assert from 'node:assert/strict';
import { BUDGET_GROUPS } from '../constants/categories';
import { catalogPresentation } from '../i18n/catalogNames';
import { languages, loadDictionary, translatorFor, type Language } from '../i18n/messages';
import { partidaHelp } from '../i18n/partidaHelp';
import type { FinanceData } from './backup';
import { systemCatalogNames } from './catalogNames';
import { partidaCatalog } from './partidaSearch';
import { partidaOptions } from './partidaOptions';

const fixture = (): FinanceData => ({
  theme: 'dark', budgetGroups: structuredClone(BUDGET_GROUPS), catalogNames: systemCatalogNames(),
  transactions: [], budgetPlans: [], loans: [], wallets: [], contacts: [],
});

function options(data: FinanceData, language: Language = 'es') {
  const labels = catalogPresentation(data, translatorFor(language));
  const catalog = partidaCatalog(data.budgetGroups);
  return {
    labels, catalog,
    find: (query = '', family = '', group = '', type: 'GASTO' | 'INGRESO' = 'GASTO') =>
      partidaOptions(catalog, data.budgetGroups, labels, language, type, query, family, group),
  };
}

for (const language of Object.keys(languages) as Language[]) {
  test(language + ' · el selector ordena las etiquetas visibles y distingue usos para una cena', async () => {
    await loadDictionary(language);
    const data = fixture(), before = structuredClone(data);
    const { labels, catalog, find } = options(data, language);
    const { compare } = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
    const sorted = (values: string[]) => assert.deepEqual(values, [...values].sort(compare));
    for (const type of ['GASTO', 'INGRESO'] as const) {
      const { families, subgroups, results, offerExample } = find('', '', '', type);
      sorted(families.map(labels.family));
      sorted(subgroups.map(([, label]) => label));
      sorted(results.map(c => c.item));
      assert.equal(results.length, catalog.filter(c => c.partida.type === type).length);
      assert.equal(offerExample, type === 'GASTO');
    }
    const dinner = find(partidaHelp[language].query);
    assert.equal(dinner.showChoice, true);
    assert.equal(dinner.results.length, 3);
    assert.equal(dinner.results.find(c => c.context === 'meal')?.partida.code, 'V.001.002');
    assert.equal(dinner.results.find(c => c.context === 'social')?.partida.code, 'P.001.003');
    assert.equal(dinner.results.find(c => c.context === 'travel')?.partida.code, 'P.002.003');
    sorted(dinner.results.map(c => c.item));
    for (const choice of dinner.results) {
      assert.equal(choice.item, labels.item(choice.partida));
      assert.ok(catalog.some(c => c.partida === choice.partida));
    }
    assert.deepEqual(data, before);
  });
}

test('La búsqueda de cenas mantiene los filtros y permite elegir una partida concreta', () => {
  const { find } = options(fixture());
  for (const term of ['cena con amigos', 'cenar fuera', 'comer fuera', 'RESTAURANTE', 'sopar fora', 'dining out', 'ristorante']) {
    assert.deepEqual(find(term).results.map(c => c.partida.code).sort(), ['P.001.003', 'P.002.003', 'V.001.002'], term);
  }
  const social = find('diversion').results.find(c => c.context === 'social')!;
  const subgroup = social.partida.groupCode + ':' + social.partida.groupName;
  assert.deepEqual(find('cena', social.familyCode).results.map(c => c.partida.code).sort(), ['P.001.003', 'P.002.003']);
  for (const found of [find('cena', '', subgroup), find('cena ocio'), find('P.001.003')]) {
    assert.deepEqual(found.results.map(c => c.partida.code), ['P.001.003']);
    assert.equal(found.showChoice, false);
  }
  assert.deepEqual(find('cena', '', '', 'INGRESO').results.map(c => c.partida.code), ['O.001.001']);
  assert.equal(find('cena desconocida').results.length, 0);
});

test('Los filtros excluyen partidas inactivas y respetan nombres personalizados con el mismo código', () => {
  const data = fixture();
  const social = partidaCatalog(data.budgetGroups).find(c => c.partida.type === 'GASTO' && c.partida.code === 'P.001.003')!;
  social.partida.archived = true;
  assert.equal(options(data).find().offerExample, false);
  assert.deepEqual(options(data).find('cena').results.map(c => c.partida.code).sort(), ['P.002.003', 'V.001.002']);
  data.catalogNames = undefined;
  Object.assign(social.partida, { archived: false, name: 'Huerto', description: '', keywords: [] });
  const renamed = options(data);
  assert.equal(renamed.find('huerto').results[0].partida, social.partida);
  assert.equal(renamed.find('cena').showChoice, false);
  assert.equal(renamed.find('restaurante').results.some(c => c.partida === social.partida), false);
  data.budgetGroups.find(g => g.code === social.familyCode)!.deleted = true;
  assert.equal(options(data).find('huerto').results.length, 0);
});

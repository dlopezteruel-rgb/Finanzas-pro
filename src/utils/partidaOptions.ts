import type { BudgetGroup, BudgetPartida, MovementType } from '../types/finance';
import type { catalogPresentation } from '../i18n/catalogNames';
import { defaultItems, nameRefKey } from './catalogNames';
import { normalizeSearch, type CatalogItem } from './partidaSearch';
import { sortByLabel } from './sortByLabel';

type Labels = Pick<ReturnType<typeof catalogPresentation>, 'family' | 'item' | 'subgroup' | 'familyRef'>;
const dinnerItems = new Map<string, 'meal' | 'social' | 'travel'>([
  ['V.001.002', 'meal'],
  ['P.001.003', 'social'],
  ['P.002.003', 'travel'],
]);

// Extra search hints for the original categories only. A matching code in an imported
// or renamed catalogue is not enough to make an unrelated item a dining suggestion.
function dinnerChoice(p: BudgetPartida) {
  if (p.type !== 'GASTO') return;
  const original = defaultItems.get(nameRefKey(p));
  if (!original || original.name !== p.name || original.groupCode !== p.groupCode || original.groupName !== p.groupName) return;
  return dinnerItems.get(p.code);
}

const diningWords = new Set([
  'cena', 'cenas', 'cenar', 'cene', 'cenamos', 'cenando', 'sopar', 'sopars',
  'restaurante', 'restaurantes', 'restaurant', 'restaurants', 'dinner', 'supper',
  'diner', 'diners', 'resto', 'cenare', 'ristorante', 'ristoranti', 'jantar', 'jantares',
]);
const mealContexts = new Set([
  'fuera', 'en', 'el', 'un', 'una', 'con', 'amigos', 'amigas', 'familia', 'pareja', 'fora', 'amb', 'amics',
  'out', 'with', 'friends', 'au', 'dehors', 'avec', 'amis', 'fuori', 'al', 'amici', 'com',
]);

export function partidaOptions(
  catalog: CatalogItem[], groups: BudgetGroup[], labels: Labels, language: string,
  type: MovementType, query: string, family: string, group: string,
) {
  const search = normalizeSearch(query);
  const terms = search.split(/\s+/).filter(Boolean);
  const mealPhrase = /^(comer fuera|comer fora|eating out|dining out|eat out|dine out|manger dehors|mangiare fuori|pasti fuori|refeicoes fora)$/.test(terms.join(' '));
  const dinner = type === 'GASTO' && (mealPhrase || terms.some(term => diningWords.has(term)));
  const qualifiers = dinner && !mealPhrase ? terms.filter(term => !diningWords.has(term) && !mealContexts.has(term)) : [];
  const families = sortByLabel(groups.filter(g => g.type === type && !g.archived && !g.deleted), labels.family, language);
  const byGroup = new Map<string, string>();
  const choices: Array<{
    partida: BudgetPartida; item: string; parent: string; subgroup: string;
    familyCode: string; context: ReturnType<typeof dinnerChoice>;
  }> = [];
  for (const { partida: p, familyCode, familyName } of catalog) {
    if (p.type !== type || (family && familyCode !== family)) continue;
    const key = `${p.groupCode}:${p.groupName}`;
    const subgroup = labels.subgroup(p);
    byGroup.set(key, subgroup);
    if (group && group !== key) continue;

    const item = labels.item(p);
    const parent = labels.familyRef(familyCode, familyName);
    const context = dinnerChoice(p);
    if (terms.length) {
      const text = normalizeSearch([
        p.code, p.groupCode, familyCode, p.name, p.groupName, familyName, p.description ?? '',
        ...p.keywords, item, subgroup, parent, context === 'social' ? 'diversión' : '',
      ].join(' '));
      const required = dinner && context ? qualifiers : terms;
      // Avoid matching «dîner» to «dinero» and «cena» to «almacenamiento».
      if (!required.every(term => dinner && diningWords.has(term)
        ? text.split(/[^\p{L}]+/u).includes(term)
        : text.includes(term))) continue;
    }
    choices.push({ partida: p, item, parent, subgroup, familyCode, context });
  }
  const both = choices.some(c => c.context === 'meal') && choices.some(c => c.context === 'social');
  return {
    families,
    subgroups: sortByLabel([...byGroup], ([, name]) => name, language),
    results: sortByLabel(choices, c => c.item, language),
    offerExample: !search && both,
    showChoice: dinner && both,
  };
}

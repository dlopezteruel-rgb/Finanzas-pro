import type {Language} from './messages';

const es = {
  filter: 'Filtrar grupos o partidas', clear: 'Limpiar filtro', noResults: 'Sin coincidencias',
  charts: 'Gráficos', presets: 'Gráficos predefinidos', comparison: 'Ingresos y gastos',
  balance: 'Balance', distribution: 'Distribución',
  filters: 'Filtros del gráfico', appearance: 'Editar gráfico',
};
type Copy = {[K in keyof typeof es]: string};
const copy:Record<Language,Copy> = {
  es,
  en: {filter:'Filter groups or items',clear:'Clear filter',noResults:'No matches',charts:'Charts',presets:'Chart presets',comparison:'Income and expenses',balance:'Balance',distribution:'Distribution',filters:'Chart filters',appearance:'Edit chart'},
  it: {filter:'Filtra gruppi o voci',clear:'Cancella filtro',noResults:'Nessuna corrispondenza',charts:'Grafici',presets:'Grafici predefiniti',comparison:'Entrate e spese',balance:'Saldo',distribution:'Distribuzione',filters:'Filtri del grafico',appearance:'Modifica grafico'},
  fr: {filter:'Filtrer les groupes ou postes',clear:'Effacer le filtre',noResults:'Aucun résultat',charts:'Graphiques',presets:'Graphiques prédéfinis',comparison:'Revenus et dépenses',balance:'Solde',distribution:'Répartition',filters:'Filtres du graphique',appearance:'Modifier le graphique'},
  pt: {filter:'Filtrar grupos ou rubricas',clear:'Limpar filtro',noResults:'Sem resultados',charts:'Gráficos',presets:'Gráficos predefinidos',comparison:'Receitas e despesas',balance:'Saldo',distribution:'Distribuição',filters:'Filtros do gráfico',appearance:'Editar gráfico'},
};
export const workspaceMessages=(language:Language)=>copy[language];

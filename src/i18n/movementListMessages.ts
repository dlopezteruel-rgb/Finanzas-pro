import type { Language } from './messages';

const copy = {
  es: { family: 'Filtrar por familia', period: 'Periodo', reset: 'Quitar filtros', history: 'Histórico', search:'Buscar' },
  en: { family: 'Filter by family', period: 'Period', reset: 'Clear filters', history: 'Historical', search:'Search' },
  it: { family: 'Filtra per famiglia', period: 'Periodo', reset: 'Rimuovi filtri', history: 'Storico', search:'Cerca' },
  fr: { family: 'Filtrer par famille', period: 'Période', reset: 'Effacer les filtres', history: 'Historique', search:'Chercher' },
  pt: { family: 'Filtrar por família', period: 'Período', reset: 'Limpar filtros', history: 'Histórico', search:'Pesquisar' },
};
export const movementListMessages = (language: Language) => copy[language];

import type { Language } from './messages';

const es = {
  groups: 'Por grupos', list: 'Lista', manual: 'Mi orden', restore: 'Recuperar mi orden manual',
  mode: 'Vista de las partidas', item: 'Partida', planned: 'Previsto', spent: 'Gastado',
  received: 'Cobrado', remaining: 'Resto', pending: 'Pendiente', sortBy: 'Ordenar por',
  largest: 'Mayor primero', smallest: 'Menor primero', az: 'A a Z', za: 'Z a A',
  invert: 'Invertir orden', total: 'Total del mes', filter: 'Filtrar',
} as const;

type Copy = { [K in keyof typeof es]: string };
const copy: Record<Language, Copy> = {
  es,
  en: {
    groups: 'By group', list: 'List', manual: 'My order', restore: 'Restore my manual order',
    mode: 'Budget item view', item: 'Item', planned: 'Planned', spent: 'Spent',
    received: 'Received', remaining: 'Left', pending: 'Pending', sortBy: 'Sort by',
    largest: 'Highest first', smallest: 'Lowest first', az: 'A to Z', za: 'Z to A',
    invert: 'Reverse order', total: 'Monthly total', filter: 'Filter',
  },
  it: {
    groups: 'Per gruppo', list: 'Elenco', manual: 'Il mio ordine', restore: 'Ripristina il mio ordine manuale',
    mode: 'Vista delle voci', item: 'Voce', planned: 'Previsto', spent: 'Speso',
    received: 'Incassato', remaining: 'Residuo', pending: 'Da incassare', sortBy: 'Ordina per',
    largest: 'Decrescente', smallest: 'Crescente', az: 'Da A a Z', za: 'Da Z a A',
    invert: 'Inverti ordine', total: 'Totale del mese', filter: 'Filtra',
  },
  fr: {
    groups: 'Par groupe', list: 'Liste', manual: 'Mon ordre', restore: 'Rétablir mon ordre manuel',
    mode: 'Affichage des postes', item: 'Poste', planned: 'Prévu', spent: 'Dépensé',
    received: 'Reçu', remaining: 'Reste', pending: 'À recevoir', sortBy: 'Trier par',
    largest: 'Décroissant', smallest: 'Croissant', az: 'De A à Z', za: 'De Z à A',
    invert: 'Inverser le tri', total: 'Total du mois', filter: 'Filtrer',
  },
  pt: {
    groups: 'Por grupo', list: 'Lista', manual: 'A minha ordem', restore: 'Repor a minha ordem manual',
    mode: 'Vista das rubricas', item: 'Rubrica', planned: 'Previsto', spent: 'Pago',
    received: 'Recebido', remaining: 'Restante', pending: 'A receber', sortBy: 'Ordenar por',
    largest: 'Decrescente', smallest: 'Crescente', az: 'De A a Z', za: 'De Z a A',
    invert: 'Inverter ordem', total: 'Total do mês', filter: 'Filtrar',
  },
};

export function budgetSortMessages(language: Language): Copy {
  return copy[language];
}

import type { Language } from './messages';

const es = {
  open: 'Planificar varios meses', back: 'Volver al mes', first: 'Mes inicial', count: 'Número de meses',
  two: 'Bimestral', three: 'Trimestral', year: 'Anual', months: 'meses', month: 'mes',
  fill: 'Rellenar previstos', replace: 'Sustituir importes existentes',
  empty: 'Solo se rellenan los meses sin importe. Los desgloses se conservan.',
  amount: 'Importe por mes', apply: 'Aplicar', locked: 'Edita el desglose en la vista mensual',
  notice: 'Los importes son los previstos base. Los remanentes se muestran en la vista mensual.',
  next: 'Meses siguientes', prev: 'Meses anteriores',
  hint: 'Escribe en una celda o usa el botón de cada partida para repetir un importe.',
  none: 'No hay partidas que mostrar', rangeError: 'El periodo debe terminar antes del año 10000.',
  total: 'Total', pending: 'Pendiente de guardar', readonly: 'Partida archivada',
  affected: 'Meses que se actualizarán', all: 'Todas las partidas',
} as const;

type Copy = { [K in keyof typeof es]: string };
const copy: Record<Language, Copy> = {
  es,
  en: {
    open: 'Plan multiple months', back: 'Back to month', first: 'Start month', count: 'Number of months',
    two: '2 months', three: 'Quarterly', year: 'Annual', months: 'months', month: 'month',
    fill: 'Fill planned amounts', replace: 'Replace existing amounts',
    empty: 'Only months without an amount will be filled. Breakdowns are preserved.',
    amount: 'Amount per month', apply: 'Apply', locked: 'Edit the breakdown in the monthly view',
    notice: 'These are the base planned amounts. Carryovers appear in the monthly view.',
    next: 'Next months', prev: 'Previous months',
    hint: 'Type in a cell or use the button next to an item to repeat an amount.',
    none: 'No items to show', rangeError: 'The period must end before the year 10000.',
    total: 'Total', pending: 'Unsaved changes', readonly: 'Archived item',
    affected: 'Months to update', all: 'All items',
  },
  it: {
    open: 'Pianifica più mesi', back: 'Torna al mese', first: 'Mese iniziale', count: 'Numero di mesi',
    two: 'Bimestrale', three: 'Trimestrale', year: 'Annuale', months: 'mesi', month: 'mese',
    fill: 'Compila gli importi previsti', replace: 'Sostituisci gli importi esistenti',
    empty: 'Vengono compilati solo i mesi senza importo. Le ripartizioni restano invariate.',
    amount: 'Importo mensile', apply: 'Applica', locked: 'Modifica la ripartizione nella vista mensile',
    notice: 'Gli importi indicati sono le previsioni di base. I riporti sono visibili nella vista mensile.',
    next: 'Mesi successivi', prev: 'Mesi precedenti',
    hint: 'Scrivi in una cella o usa il pulsante accanto a ogni voce per ripetere un importo.',
    none: 'Nessuna voce da mostrare', rangeError: 'Il periodo deve terminare prima dell’anno 10000.',
    total: 'Totale', pending: 'Modifiche da salvare', readonly: 'Voce archiviata',
    affected: 'Mesi da aggiornare', all: 'Tutte le voci',
  },
  fr: {
    open: 'Planifier plusieurs mois', back: 'Retour au mois', first: 'Mois de début', count: 'Nombre de mois',
    two: 'Bimestriel', three: 'Trimestriel', year: 'Annuel', months: 'mois', month: 'mois',
    fill: 'Remplir les montants prévus', replace: 'Remplacer les montants existants',
    empty: 'Seuls les mois sans montant seront remplis. Les répartitions sont conservées.',
    amount: 'Montant par mois', apply: 'Appliquer', locked: 'Modifiez la répartition dans la vue mensuelle',
    notice: 'Ces montants correspondent aux prévisions de base. Les reports de solde figurent dans la vue mensuelle.',
    next: 'Mois suivants', prev: 'Mois précédents',
    hint: 'Saisissez un montant dans une cellule ou utilisez le bouton de chaque poste pour répéter un montant.',
    none: 'Aucun poste à afficher', rangeError: 'La période doit se terminer avant l’année 10000.',
    total: 'Total', pending: 'Modifications en attente', readonly: 'Poste archivé',
    affected: 'Mois à mettre à jour', all: 'Tous les postes',
  },
  pt: {
    open: 'Planear vários meses', back: 'Voltar ao mês', first: 'Mês inicial', count: 'Número de meses',
    two: 'Bimestral', three: 'Trimestral', year: 'Anual', months: 'meses', month: 'mês',
    fill: 'Preencher valores previstos', replace: 'Substituir valores existentes',
    empty: 'Só são preenchidos os meses sem valor. As repartições mantêm-se.',
    amount: 'Valor por mês', apply: 'Aplicar', locked: 'Edite a repartição na vista mensal',
    notice: 'Estes são os valores previstos de base. Os saldos transitados aparecem na vista mensal.',
    next: 'Meses seguintes', prev: 'Meses anteriores',
    hint: 'Escreva numa célula ou use o botão de cada rubrica para repetir um valor.',
    none: 'Não há rubricas a mostrar', rangeError: 'O período tem de terminar antes do ano 10000.',
    total: 'Total', pending: 'Alterações por guardar', readonly: 'Rubrica arquivada',
    affected: 'Meses a atualizar', all: 'Todas as rubricas',
  },
};

export function periodMessages(language: Language): Copy {
  return copy[language];
}

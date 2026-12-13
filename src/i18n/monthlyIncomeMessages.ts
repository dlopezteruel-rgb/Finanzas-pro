import type { Language } from './messages';

const es = {
  example: 'Ej. Nómina principal',
  expenseExample: 'Ej. Cena con Ana', paid: 'Pagado', received: 'Cobrado',
  enable: 'Prever este cobro cada mes',
  day: 'Día de cobro',
  first: 'Primera previsión',
  shortMonth: 'En meses más cortos se usa el último día.',
  confirm: 'Confirma cada cobro en Movimientos periódicos.',
  existing: 'Ya hay una previsión mensual para esta partida y cuenta. Edítala en Movimientos periódicos.',
  unavailable: 'Elige una fecha con un mes posterior disponible.',
};
type Copy = { [K in keyof typeof es]: string };

export const monthlyIncomeMessages: Record<Language, Copy> = {
  es,
  en: {
    example: 'e.g. Salary',
    expenseExample: 'e.g. Dinner with Ana', paid: 'Paid', received: 'Received',
    enable: 'Forecast this income every month',
    day: 'Payday',
    first: 'First expected payment',
    shortMonth: 'Shorter months use the last day.',
    confirm: 'Confirm each payment in Recurring transactions.',
    existing: 'This category and account already have a monthly forecast. Edit it in Recurring transactions.',
    unavailable: 'Choose a date with an available following month.',
  },
  fr: {
    example: 'Ex. Salaire',
    expenseExample: 'Ex. Dîner avec Ana', paid: 'Payé', received: 'Reçu',
    enable: 'Prévoir ce revenu chaque mois',
    day: 'Jour de versement',
    first: 'Premier versement prévu',
    shortMonth: 'Pour les mois plus courts, le dernier jour sera utilisé.',
    confirm: 'Confirmez chaque versement dans Opérations périodiques.',
    existing: 'Une prévision mensuelle existe déjà pour ce poste et ce compte. Modifiez-la dans Opérations périodiques.',
    unavailable: 'Choisissez une date avec un mois suivant disponible.',
  },
  it: {
    example: 'Es. Stipendio',
    expenseExample: 'Es. Cena con Ana', paid: 'Pagato', received: 'Incassato',
    enable: 'Prevedi questa entrata ogni mese',
    day: 'Giorno di accredito',
    first: 'Primo accredito previsto',
    shortMonth: 'Nei mesi più brevi si usa l’ultimo giorno.',
    confirm: 'Conferma ogni accredito in Movimenti periodici.',
    existing: 'Esiste già una previsione mensile per questa voce e questo conto. Modificala in Movimenti periodici.',
    unavailable: 'Scegli una data con un mese successivo disponibile.',
  },
  pt: {
    example: 'Ex. Salário',
    expenseExample: 'Ex. Jantar com a Ana', paid: 'Pago', received: 'Recebido',
    enable: 'Prever este recebimento todos os meses',
    day: 'Dia de recebimento',
    first: 'Primeiro recebimento previsto',
    shortMonth: 'Nos meses mais curtos, usa-se o último dia.',
    confirm: 'Confirme cada recebimento em Movimentos periódicos.',
    existing: 'Já existe uma previsão mensal para esta rubrica e conta. Edite-a em Movimentos periódicos.',
    unavailable: 'Escolha uma data com um mês seguinte disponível.',
  },
};

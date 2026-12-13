import type { Language } from './messages';

export const budgetHelp = {
  es: {
    empty: 'Sin límites de gasto este mes. Pulsa un importe de «Previsto» para fijar uno.',
    badge: 'El número de Presupuestos indica cuántas partidas superan el límite de gasto que fijaste para este mes.',
    terms: 'El grupo reúne partidas. La partida indica en qué gastas, por ejemplo «Comer fuera». El concepto te recuerda el detalle, como «Cena con Ana».',
    salary: '«Fijo» clasifica la nómina. Para prever los siguientes cobros, edita el ingreso y elige el día del mes. Confirma cada cobro cuando llegue.',
  },
  en: {
    empty: 'No spending limits this month. Tap a planned amount to set one.',
    badge: 'The number on Budgets counts items that have gone over the spending limit you set for this month.',
    terms: 'A group contains budget items. The item tells you what you spent money on, such as eating out. The description adds detail, like “Dinner with Ana”.',
    salary: '“Fixed” is a salary category. To forecast future payments, edit the income and choose a day of the month. Confirm each payment when it arrives.',
  },
  fr: {
    empty: 'Aucun plafond de dépenses ce mois-ci. Touchez un montant prévu pour en fixer un.',
    badge: 'Le nombre sur Budgets indique combien de postes dépassent le plafond de dépenses fixé pour ce mois.',
    terms: 'Un groupe réunit plusieurs postes. Le poste indique la nature de la dépense, par exemple « Restaurant ». Le libellé précise les détails, comme « Dîner avec Ana ».',
    salary: '« Fixe » classe le salaire. Pour prévoir les prochains versements, modifiez le revenu et choisissez le jour du mois. Confirmez chaque versement à sa réception.',
  },
  it: {
    empty: 'Nessun limite di spesa questo mese. Tocca un importo previsto per impostarne uno.',
    badge: 'Il numero su Budget indica quante voci hanno superato il limite di spesa fissato per questo mese.',
    terms: 'Un gruppo riunisce più voci. La voce indica il tipo di spesa, ad esempio «Ristorante». La descrizione aggiunge i dettagli, come «Cena con Ana».',
    salary: '«Fisso» classifica lo stipendio. Per prevedere gli incassi successivi, modifica l’entrata e scegli il giorno del mese. Conferma ogni incasso quando arriva.',
  },
  pt: {
    empty: 'Sem limites de despesa este mês. Toque num valor previsto para definir um limite.',
    badge: 'O número em Orçamentos indica quantas rubricas ultrapassaram o limite de despesa definido para este mês.',
    terms: 'Um grupo reúne várias rubricas. A rubrica indica o tipo de despesa, por exemplo «Restaurante». A descrição acrescenta pormenores, como «Jantar com a Ana».',
    salary: '«Fixo» classifica o salário. Para prever os próximos recebimentos, edite o rendimento e escolha o dia do mês. Confirme cada recebimento quando chegar.',
  },
} satisfies Record<Language, Record<'empty' | 'badge' | 'terms' | 'salary', string>>;

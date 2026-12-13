import type { Language } from './messages';

const es = {
  market: 'Supermercado', dining: 'Comer fuera', transit: 'Transporte público',
  salary: 'Nómina', bonus: 'Paga extra', sale: 'Venta ocasional',
  all: 'Ver todas las categorías', more: 'Más opciones', account: 'Cuenta',
  optional: 'Opcional', missing: 'Selecciona una cuenta',
};

export const guidedMovement: Record<Language, typeof es> = {
  es,
  en: {
    market: 'Groceries', dining: 'Eating out', transit: 'Public transport',
    salary: 'Salary', bonus: 'Extra pay', sale: 'One-off sale',
    all: 'Browse all categories', more: 'More options', account: 'Account',
    optional: 'Optional', missing: 'Choose an account',
  },
  fr: {
    market: 'Courses', dining: 'Restaurant', transit: 'Transports publics',
    salary: 'Salaire', bonus: 'Prime salariale', sale: 'Vente ponctuelle',
    all: 'Voir les catégories', more: 'Plus d’options', account: 'Compte',
    optional: 'Facultatif', missing: 'Choisissez un compte',
  },
  it: {
    market: 'Spesa', dining: 'Mangiare fuori', transit: 'Trasporto pubblico',
    salary: 'Stipendio', bonus: 'Mensilità extra', sale: 'Vendita occasionale',
    all: 'Tutte le categorie', more: 'Altre opzioni', account: 'Conto',
    optional: 'Facoltativo', missing: 'Scegli un conto',
  },
  pt: {
    market: 'Supermercado', dining: 'Comer fora', transit: 'Transportes públicos',
    salary: 'Salário', bonus: 'Salário extra', sale: 'Venda ocasional',
    all: 'Ver todas as categorias', more: 'Mais opções', account: 'Conta',
    optional: 'Opcional', missing: 'Escolha uma conta',
  },
};

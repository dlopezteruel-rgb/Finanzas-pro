import { useState } from 'react';
import { ArrowRight, FileUp, MonitorSmartphone, Wallet } from 'lucide-react';
import { Brand } from '../components/Brand';
import { LanguageSelector } from '../components/LanguageSelector';
import { BUDGET_GROUPS } from '../constants/categories';
import { useI18n } from '../i18n';
import type { FinanceData } from '../utils/backup';
import { systemCatalogNames } from '../utils/catalogNames';
import { parsePlanningMoney } from '../utils/planningMoney';
import { betaSample } from './sample';

export const setupMessages = {
  es: {
    title: 'Tu primera cuenta', restart: 'Empezar de nuevo', name: 'Nombre de la cuenta', account: 'Mi cuenta',
    balance: 'Saldo inicial (€)', start: 'Empezar desde cero', example: 'Usar datos de ejemplo',
    demoTitle: 'Explora la aplicación', demo: 'Seis meses de movimientos, cuentas y presupuestos ficticios.',
    restore: 'Importar copia', privacy: 'Guardado automático en este navegador',
    tip: 'Evita el modo incógnito. Quien use tu perfil del navegador podrá ver tus datos. Descarga una copia antes de borrar los datos del sitio o cambiar de dispositivo. El archivo JSON contiene tus datos sin cifrar.',
    invalid: 'Indica el saldo con un máximo de dos decimales.', blocked: 'El guardado está bloqueado. Recarga antes de continuar.',
  },
  en: {
    title: 'Your first account', restart: 'Start over', name: 'Account name', account: 'My account',
    balance: 'Opening balance (€)', start: 'Start from scratch', example: 'Use sample data',
    demoTitle: 'Explore the app', demo: 'Six months of sample transactions, accounts and budgets.',
    restore: 'Import backup', privacy: 'Saved automatically in this browser',
    tip: 'Use your own browser profile and avoid private mode. Anyone using this profile can see your data. Store unencrypted JSON backups privately before clearing site data or changing devices.',
    invalid: 'Enter the balance with up to two decimal places.', blocked: 'Saving is blocked. Reload before continuing.',
  },
  fr: {
    title: 'Votre premier compte', restart: 'Recommencer', name: 'Nom du compte', account: 'Mon compte',
    balance: 'Solde initial (€)', start: 'Partir de zéro', example: 'Utiliser les exemples',
    demoTitle: 'Explorer l’application', demo: 'Six mois de transactions, de comptes et de budgets fictifs.',
    restore: 'Importer une sauvegarde', privacy: 'Enregistrement automatique dans ce navigateur',
    tip: 'Utilisez votre profil et évitez la navigation privée. Toute personne utilisant ce profil peut voir vos données. Conservez les copies JSON non chiffrées en lieu sûr avant d’effacer les données du site ou de changer d’appareil.',
    invalid: 'Saisissez un solde avec deux décimales au maximum.', blocked: 'Enregistrement bloqué. Rechargez la page pour continuer.',
  },
  it: {
    title: 'Il tuo primo conto', restart: 'Ricomincia', name: 'Nome del conto', account: 'Il mio conto',
    balance: 'Saldo iniziale (€)', start: 'Inizia da zero', example: 'Usa dati di esempio',
    demoTitle: 'Esplora l’app', demo: 'Sei mesi di movimenti, conti e budget di esempio.',
    restore: 'Importa copia', privacy: 'Salvataggio automatico in questo browser',
    tip: 'Usa il tuo profilo ed evita la navigazione in incognito. Chi usa il profilo può vedere i dati. Conserva le copie JSON non cifrate in un luogo sicuro prima di cancellare i dati del sito o cambiare dispositivo.',
    invalid: 'Inserisci un saldo con al massimo due decimali.', blocked: 'Salvataggio bloccato. Ricarica per continuare.',
  },
  pt: {
    title: 'A sua primeira conta', restart: 'Recomeçar', name: 'Nome da conta', account: 'A minha conta',
    balance: 'Saldo inicial (€)', start: 'Começar do zero', example: 'Usar dados de exemplo',
    demoTitle: 'Explorar a aplicação', demo: 'Seis meses de movimentos, contas e orçamentos fictícios.',
    restore: 'Importar cópia', privacy: 'Gravação automática neste navegador',
    tip: 'Use o seu perfil e evite a navegação privada. Qualquer pessoa com este perfil pode ver os seus dados. Guarde as cópias JSON não encriptadas em local seguro antes de limpar os dados do site ou mudar de dispositivo.',
    invalid: 'Indique o saldo com um máximo de duas casas decimais.', blocked: 'Gravação bloqueada. Recarregue para continuar.',
  },
};

export function emptyData(): FinanceData {
  return {
    theme: 'dark', budgetGroups: structuredClone(BUDGET_GROUPS), catalogNames: systemCatalogNames(),
    transactions: [], budgetPlans: [], wallets: [], contacts: [], loans: [],
  };
}

type Props = {
  onStart: (data: FinanceData) => void;
  onCancel?: () => void;
  onImport: () => void;
  busy: boolean;
  blocked: boolean;
  error: string;
};

export function Welcome({ onStart, onCancel, onImport, busy, blocked, error }: Props) {
  const { language, t } = useI18n();
  const text = setupMessages[language];
  const [name, setName] = useState('');
  const [balance, setBalance] = useState('');
  const [invalid, setInvalid] = useState(false);
  const disabled = busy || blocked;

  function startEmpty() {
    const raw = balance.trim() || '0';
    let cents: number;
    try {
      cents = parsePlanningMoney(raw.replace(/^[-−]/, '')) * (/^[-−]/.test(raw) ? -1 : 1);
      if (Math.round((cents / 100) * 100) !== cents) throw new RangeError();
    } catch { setInvalid(true); return; }
    const id = crypto.randomUUID();
    onStart({ ...emptyData(), defaultWalletId: id, wallets: [{
      id, name: (name.trim() || text.account).toUpperCase(), initialBalance: cents / 100,
      type: 'BANK', color: '#315fc8',
    }] });
  }

  return <main className="beta-start" aria-busy={busy}>
    <header><Brand/><LanguageSelector appearance="landing"/></header>
    {(blocked || error) && <div role="alert">{blocked && <strong>{text.blocked} </strong>}{error}</div>}
    <section>
      <form autoComplete="off" onSubmit={event => { event.preventDefault(); if (!disabled) startEmpty(); }}>
        <h1><Wallet size={23}/>{text.title}</h1>
        <label>{text.name}
          <input value={name} onChange={event => setName(event.target.value)} placeholder={text.account} maxLength={54}/>
        </label>
        <label>{text.balance}
          <input value={balance} onChange={event => { setBalance(event.target.value); setInvalid(false); }}
            placeholder={(0).toLocaleString(language, { minimumFractionDigits: 2 })} inputMode="decimal" maxLength={20} aria-invalid={invalid}/>
        </label>
        {invalid && <p role="alert">{text.invalid}</p>}
        <button type="submit" disabled={disabled}>{busy ? t('common.saving') : text.start}<ArrowRight size={17}/></button>
      </form>
      <div className="beta-example">
        <div className="beta-bars" aria-hidden="true">
          {[[56,34],[71,47],[61,40],[82,61],[75,46],[98,66]].map(([a,b]) =>
            <span key={a}><i style={{height: a+'%'}}/><i style={{height: b+'%'}}/></span>)}
        </div>
        <h2>{text.demoTitle}</h2><p>{text.demo}</p>
        <button disabled={disabled} onClick={() => onStart(betaSample())}>{text.example}</button>
      </div>
    </section>
    <footer>
      <div><MonitorSmartphone size={19}/><strong>{text.privacy}</strong></div>
      <p>{text.tip}</p>
      <nav>
        <button disabled={disabled} onClick={onImport}><FileUp size={16}/>{text.restore}</button>
        {onCancel && <button disabled={busy} onClick={onCancel}>{t('common.cancel')}</button>}
      </nav>
    </footer>
  </main>;
}

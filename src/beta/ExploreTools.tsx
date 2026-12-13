import { useId } from 'react';
import {
  CalendarDays, CalendarRange, ChartPie, CreditCard, House, Landmark,
  Minus, Plus, ReceiptText, Repeat2, Sparkles, Users,
} from 'lucide-react';
import type { NavTab } from '../components/Navigation';
import { useI18n } from '../i18n';
import { compactMessages } from '../i18n/compactMessages';
import { exploreMessages } from './exploreMessages';
import './explore.css';

export type ExploreTarget = NavTab | 'recurring' | 'treasury' | 'planning';

const groups = [
  { id: 'daily', entries: ['dashboard', 'transactions', 'wallets'] },
  { id: 'month', entries: ['budgets', 'planning', 'recurring', 'treasury'] },
  { id: 'more', entries: ['contacts', 'loans', 'assistant'] },
] as const;

/** Navigation only. A visit to a tool never creates a transaction or changes a limit. */
export function ExploreTools({ onExplore }: { onExplore: (target: ExploreTarget) => void }) {
  const { t, language } = useI18n();
  const text = exploreMessages[language];
  const compact = compactMessages(language);
  const uid = useId();
  const tools = {
    dashboard: [House, t('nav.home')],
    transactions: [ReceiptText, t('nav.movements')],
    wallets: [Landmark, t('nav.accounts')],
    budgets: [ChartPie, t('nav.budgets') + ' · ' + compact.budget],
    planning: [CalendarRange, compact.planning],
    recurring: [Repeat2, t('app.movimientos_periodicos')],
    treasury: [CalendarDays, t('app.proximos_30_dias')],
    contacts: [Users, t('nav.contacts')],
    loans: [CreditCard, t('nav.debts')],
    assistant: [Sparkles, t('nav.assistant')],
  } as const;

  return <section className="beta-explore" aria-labelledby={uid}>
    <h3 id={uid}>{text.title}</h3>
    {groups.map(({ id, entries }) =>
      <details key={id} open={id === 'daily'}>
        {/* The overlay includes elements with explicit tabIndex in its focus loop. */}
        <summary tabIndex={0}>
          <span>{text[id][0]}<small>{text[id][1]}</small></span>
          <Plus aria-hidden="true" size={17} />
          <Minus aria-hidden="true" size={17} />
        </summary>
        {entries.map(target => {
          const [Icon, label] = tools[target];
          const hintId = uid + '-' + target;
          return <button key={target} type="button" aria-describedby={hintId}
            aria-labelledby={hintId + '-label'} onClick={() => onExplore(target)}>
            <Icon aria-hidden="true" size={18} />
            <span>
              <strong id={hintId + '-label'}>{label}</strong>
              <small id={hintId}>{text[target]}</small>
            </span>
          </button>;
        })}
      </details>
    )}
  </section>;
}

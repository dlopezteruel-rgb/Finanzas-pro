import React, { useState } from 'react';
import { Home, ArrowLeftRight, PieChart, CreditCard, Sparkles, Landmark, Users, MoreHorizontal, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import {compactMessages} from '../i18n/compactMessages';
import { Overlay } from './Overlay';
import {preloadIntentProps,type FeatureIntent,type PreloadTarget} from '../app/intentPreload';
import { useI18n } from '../i18n';

export type NavTab = 'dashboard' | 'transactions' | 'budgets' | 'contacts' | 'loans' | 'wallets' | 'assistant';
interface NavigationProps {
  collapsed: boolean; onToggleCollapsed: () => void;
  onFeatureIntent?:FeatureIntent;
  activeTab: NavTab; onSelectTab: (tab: NavTab) => void;
  pendingTransactionsCount: number; exceededBudgetsCount: number; pendingDebtsCount?: number;
}
export const Navigation: React.FC<NavigationProps> = ({ collapsed, onToggleCollapsed, onFeatureIntent, activeTab, onSelectTab, pendingTransactionsCount, exceededBudgetsCount, pendingDebtsCount = 0 }) => {
  const { t,tn,language } = useI18n(),m=compactMessages(language);
  const budgetNotice = exceededBudgetsCount > 0 ? tn('overBudget',exceededBudgetsCount) : undefined;
  const [moreOpen, setMoreOpen] = useState(false);
  const tabs = [
    { id: 'dashboard' as NavTab, label: t('nav.home'), icon: Home, badge: 0 },
    { id: 'transactions' as NavTab, label: t('nav.movements'), icon: ArrowLeftRight, badge: pendingTransactionsCount },
    { id: 'budgets' as NavTab, label: t('nav.budgets'), icon: PieChart, badge: exceededBudgetsCount, notice: budgetNotice },
    { id: 'contacts' as NavTab, label: t('nav.contacts'), icon: Users, badge: pendingDebtsCount },
    { id: 'loans' as NavTab, label: t('nav.debts'), icon: CreditCard, badge: 0 },
    { id: 'wallets' as NavTab, label: t('nav.accounts'), icon: Landmark, badge: 0 },
    { id: 'assistant' as NavTab, label: t('nav.assistant'), icon: Sparkles, badge: 0 },
  ];
  const primary = tabs.filter(tab => ['dashboard', 'transactions', 'budgets', 'wallets'].includes(tab.id));
  const secondary = tabs.filter(tab => ['contacts', 'loans', 'assistant'].includes(tab.id));
  const preloadTarget=(tab:NavTab):PreloadTarget|undefined=>tab==='budgets'?'planning':tab==='assistant'?'assistant':undefined;
  const select = (tab: NavTab) => { const target=preloadTarget(tab);if(target)onFeatureIntent?.(target,'use'); setMoreOpen(false); onSelectTab(tab); };
  const item = (tab: typeof tabs[number],compact=false) => <button {...preloadIntentProps(onFeatureIntent,preloadTarget(tab.id))} type="button" key={tab.id} className="nav-button" aria-label={compact?tab.label+(tab.badge>0?' '+tab.badge:''):undefined}
    aria-description={tab.notice} title={tab.notice ?? (compact?tab.label:undefined)}
    aria-current={activeTab === tab.id ? 'page' : undefined} onClick={() => select(tab.id)}>
    <tab.icon size={18} aria-hidden="true" /><span className="nav-label">{tab.label}</span>{tab.badge > 0 && <span className="nav-badge" aria-hidden="true">{tab.badge}</span>}
  </button>;
  return <>
    <nav aria-label={t('nav.label')} className="desktop-navigation hidden md:block"><div className="app-shell"><button type="button" className="nav-collapse" aria-expanded={!collapsed} aria-label={collapsed?m.expand:m.collapse} title={collapsed?m.expand:m.collapse} onClick={onToggleCollapsed}>{collapsed?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}<span>{m.collapse}</span></button><div className="desktop-nav-items">{tabs.map(tab=>item(tab,collapsed))}</div></div></nav>
    <nav aria-label={t('nav.label')} className="mobile-navigation md:hidden"><div className="mobile-nav-items">{primary.map(tab=>item(tab))}
      <button type="button" className="nav-button" aria-current={secondary.some(tab => tab.id === activeTab) ? 'page' : undefined} aria-haspopup="dialog" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}>
        <MoreHorizontal size={20} aria-hidden="true" /><span>{t('nav.more')}</span>{pendingDebtsCount > 0 && <span className="nav-badge">{pendingDebtsCount}</span>}
      </button>
    </div></nav>
    {moreOpen && <Overlay title={t('nav.moreTitle')} onClose={() => setMoreOpen(false)}>
      <section role="dialog" aria-modal="true" aria-label={t('nav.moreTitle')} className="more-dialog">
        <h2>{t('nav.moreTitle')}</h2><div className="more-options">{secondary.map(tab=>item(tab))}</div>
        <button type="button" className="button-secondary" onClick={() => setMoreOpen(false)}>{t('nav.close')}</button>
      </section>
    </Overlay>}
  </>;
};

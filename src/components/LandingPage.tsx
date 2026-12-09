import {compactMessages} from '../i18n/compactMessages';
import React from 'react';
import { ArrowUpRight, Wallet, ChartNoAxesCombined, CalendarDays, HardDrive } from 'lucide-react';
import { Brand } from './Brand';
import { LanguageSelector } from './LanguageSelector';
import { useI18n } from '../i18n';
import { paths } from '../app/paths';
export function LandingPage() {
  const { t,language,formatMoney } = useI18n(),m=compactMessages(language);

  return <div className="landing">
    <a className="skip-link" href="#landing-content">{t('common.skip')}</a>
    <header className="landing-header"><Brand /><div className="landing-header-controls"><LanguageSelector appearance="landing" /><a className="button-primary" href={paths.app}>{t('landing.open')}<ArrowUpRight size={18} aria-hidden="true" /></a></div></header>
    <main id="landing-content" tabIndex={-1}>
      <section className="landing-hero">
        <div><p className="eyebrow">{t('landing.eyebrow')}</p><h1>{m.title}</h1><p className="landing-intro">{m.intro}</p>
          <div className="landing-cta"><a className="button-primary" href={paths.app}>{t('landing.open')}<ArrowUpRight size={20} aria-hidden="true" /></a><a className="button-secondary" href="#beneficios">{t('landing.details')}</a><a className="button-secondary" href={paths.home+'access'}>{t('auth.login')}</a></div>
          <p className="landing-local"><HardDrive size={20} aria-hidden="true" />{t('landing.local')}</p>
        </div>
        <figure className="landing-preview landing-live-preview">
          <div className="compact-heading"><strong>{m.overview}</strong><span>{t('nav.home')}</span></div>
          <div className="landing-preview-metrics"><div><span>{t('dashboard.saldo_liquido_actual')}</span><strong>{formatMoney(8420)}</strong></div><div><span>{t('planning.ingresos')}</span><strong>{formatMoney(2650)}</strong></div><div><span>{t('planning.gastos')}</span><strong>{formatMoney(1480)}</strong></div></div>
          <svg viewBox="0 0 360 120" preserveAspectRatio="none" role="img" aria-label={m.sample}><line x1="0" x2="360" y1="105" y2="105" className="compact-grid"/><line x1="0" x2="360" y1="55" y2="55" className="compact-grid"/><path d="M4 96 L70 76 L140 82 L210 42 L280 51 L356 12" className="landing-preview-line" fill="none" strokeWidth="3"/></svg>
          <figcaption>{m.sample}</figcaption>
        </figure>
      </section>
      <section id="beneficios" className="landing-benefits" aria-labelledby="benefits-title"><h2 id="benefits-title">{t('landing.benefits')}</h2><div className="benefits-grid">
        {([
          [Wallet, 'landing.accountsTitle', 'landing.accountsBody'],
          [ChartNoAxesCombined, 'landing.budgetTitle', 'landing.budgetBody'],
          [CalendarDays, 'landing.futureTitle', 'landing.futureBody'],
        ] as const).map(([Icon, title, body]) => <article key={title}><Icon size={26} aria-hidden="true" /><h3>{t(title)}</h3><p>{t(body)}</p></article>)}
      </div></section>
      <details className="landing-data"><summary>{m.details}</summary><div className="landing-data-content"><div><p className="eyebrow">{t('landing.dataEyebrow')}</p><h2 id="data-title">{t('landing.dataTitle')}</h2></div><div><p>{t('landing.dataBody')}</p><p>{t('landing.assistantBody')}</p><p>{t('landing.notice')}</p><p>{t('auth.legacy')}</p><a className="button-primary" href={paths.app}>{t('landing.open')}<ArrowUpRight size={18} aria-hidden="true" /></a></div></div></details>
    </main><footer className="landing-footer"><Brand /><p>{t('landing.footer')}</p></footer>
  </div>;
}

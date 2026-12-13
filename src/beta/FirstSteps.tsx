import { useState } from 'react';
import { BadgeEuro, BookOpen, Check, CircleHelp, Landmark, Pencil, PieChart, Plus, ReceiptText, ShoppingCart, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { guidedMovement } from '../i18n/guidedMovement';
import type { NavTab } from '../components/Navigation';
import type { MovementType } from '../types/finance';
import { ExploreTools, type ExploreTarget } from './ExploreTools';
import { firstStepsMessages } from './firstStepsMessages';
import type { GuideStep } from './useGuide';

const stages = {entry:1,review:2,budget:3};
const progress = (step:GuideStep) => [stages[step],Object.keys(stages).length].join('/');

export function GuideHelp({step,onStart,onExplore}:{
  step: GuideStep|null;
  onStart?: () => void;
  onExplore: (target:ExploreTarget) => void;
}) {
  const {language}=useI18n();
  const text=firstStepsMessages[language];
  return <>
    {onStart && <button className="steps-resume" type="button" onClick={onStart}>
      <BookOpen size={18} aria-hidden="true"/>{step?text.resume:text.guide}
      {step && <span>{progress(step)}</span>}
    </button>}
    <ExploreTools onExplore={onExplore}/>
  </>;
}

interface Props {
  step: GuideStep;
  simple: boolean;
  screen: NavTab;
  balance: number;
  account?: string;
  hasMovements: boolean;
  hasLimit: boolean;
  suggested: boolean;
  onLocate?: () => void;
  onEntry: (type: MovementType) => void;
  onAccount: () => void;
  onReview: () => void;
  onBudget: () => void;
  onFinish: (showTools:boolean) => void;
}

export function FirstSteps({ step,simple,screen,balance,account,hasMovements,hasLimit,suggested,onLocate,
  onEntry,onAccount,onReview,onBudget,onFinish }: Props) {
  const {t,language,formatMoney}=useI18n();
  const text=firstStepsMessages[language],example=guidedMovement[language];
  const [income,setIncome]=useState(false);
  const inLedger=screen==='transactions',inBudget=screen==='budgets';
  const locating=inBudget&&!hasLimit;
  const number=stages[step];
  const title=step==='entry' ? (hasMovements?text.repeat:text.title)
    : step==='review' ? (inLedger?text.edit:text.review)
    : hasLimit?text.compare:text.budget;
  const description=step==='entry'?text.prompt
    : step==='review' ? (inLedger?text.editHint:text.reviewHint)
    : !inBudget?text.more:hasLimit?text.compareHint:text.budgetHint;
  const action=locating?onLocate:step==='entry'?()=>onEntry(income?'INGRESO':'GASTO')
    : inBudget?()=>onFinish(true):step==='budget'||inLedger?onBudget:onReview;
  const label=locating?(suggested?text.locate:text.find):step==='entry'?(simple?t('dashboard.anadir'):text.repeat):inBudget?text.tools:step==='budget'||inLedger?text.limit:text.open;
  const Icon=locating?PieChart:step==='entry'?Plus:inBudget?BookOpen:inLedger||step==='budget'?PieChart:ReceiptText;
  const ExampleIcon=income?BadgeEuro:ShoppingCart;
  const Heading=simple?'h1':'h2';
  return <section className={simple?'first-steps steps-empty':'first-steps steps-inline'} aria-label={text.guide} data-step={step}>
    {simple && <button className="steps-account" type="button" onClick={onAccount}>
      <Landmark size={21} aria-hidden="true"/>
      <span>{account}<small>{t('dashboard.saldo_liquido_actual')}</small></span>
      <strong>{formatMoney(balance)}</strong>
    </button>}
    <div className="steps-panel">
      <div className="steps-heading">
        <span>{text.guide}</span><span>{progress(step)}</span>
        <div className="steps-meter" aria-hidden="true">{[1,2,3].map(n=><i key={n} data-current={n<=number}/>)}</div>
        <button type="button" className="steps-hide" title={text.hide} aria-label={text.hide} onClick={()=>onFinish(false)}><X size={17} aria-hidden="true"/></button>
      </div>
      <div className="steps-body">
        <div className="steps-copy" aria-live="polite">
          <Heading>{inLedger && <Pencil size={15} aria-hidden="true"/>}{title}</Heading>
          <p>{description}</p>
        </div>
        {simple && <>
          <div className="steps-toggle">
            <button type="button" aria-pressed={!income} onClick={()=>setIncome(false)}>{t('movement_proposal.gasto')}</button>
            <button type="button" aria-pressed={income} onClick={()=>setIncome(true)}>{t('movement_proposal.ingreso')}</button>
          </div>
          <div className="steps-example" aria-live="polite">
            <small>{text.example}</small>
            <ExampleIcon size={20} aria-hidden="true"/>
            <span>{income?text.pay:text.buy}<small>{income?example.salary:example.market}</small></span>
            <strong data-income={income}>{income?'+':'−'}{formatMoney(income?1600:28.5)}</strong>
          </div>
        </>}
        <div className="steps-buttons">
          <button type="button" className="steps-primary" disabled={!action} onClick={action}><Icon size={17} aria-hidden="true"/>{label}</button>
          {step==='entry'&&hasMovements&&<button type="button" onClick={onReview}>{text.open}</button>}
          {simple&&<button type="button" onClick={()=>onFinish(false)}>{text.full}</button>}
          {inBudget&&<button type="button" onClick={()=>onFinish(locating)}>{locating?text.later:<><Check size={16} aria-hidden="true"/>{text.end}</>}</button>}
        </div>
      </div>
    </div>
    {simple&&<p className="steps-note"><CircleHelp size={17} aria-hidden="true"/>{text.hint}</p>}
  </section>;
}

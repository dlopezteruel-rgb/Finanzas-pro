import {CatalogToolbar,CatalogFamilyActions,CatalogItemActions,AddCatalogItem} from './CatalogEditing';
import {Hint} from './ContextHelp';
import {useCatalogNames} from '../i18n/catalogNames';
import {rememberHistoricalPartida,partidaDisplayName} from '../i18n/labels';
import {storageOwnedText} from '../i18n/storageMessages';

import { useI18n, I18nText, type MessageKey } from "../i18n";
import {personalMessages} from '../i18n/personalMessages';
import {Check,CloudUpload,RotateCcw} from 'lucide-react';
import { PlanningSubitems } from './PlanningSubitems';
import { subitemContent, subitemSum } from '../utils/budgetSubitems';
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FinanceData } from '../utils/backup';
import type { BudgetPartida, MonthlyBudgetRow, PlanningLine, PlanningTotals, MonthlySubitemPlan } from '../types/finance';
import type { SaveResult } from '../utils/saveResult';
import { annualPlanning, planningKey, planningLines, planningScope, planningStatus, safeCents, parsePlanningMoney, planningMoneyInput } from '../utils/planning';
import { calculateMonthlySummary } from '../utils/finance';
import { PlanningAutomationPanel } from './PlanningAutomationPanel';
import type { AutomationPreview } from '../utils/planningAutomation';
import { carryLines, combineLines, planningBudgetRows } from '../utils/planningBasis';

import { ChartSlot } from './charts/ChartSlot';
import { PlanningSection } from './PlanningSection';
import { PlanningLiveSummary } from './PlanningLiveSummary';
import { planningDraftPreview } from './planningPreview';
import { carryIsStale } from '../utils/planningCarry';


const labels = { income: 'planning.metric.income', expenses: 'planning.metric.expenses', savings: 'planning.metric.savings', available: 'planning.metric.available', margin: 'planning.metric.margin', balance: 'planning.metric.balance' } as const satisfies Record<keyof PlanningTotals, MessageKey>;

function Totals({ totals }: { totals: PlanningTotals | null }) {
  const { t: uiText , formatCents: money } = useI18n();
  return <dl className="planning-totals">{(['income','expenses','savings','margin'] as (keyof PlanningTotals)[]).map(key => <div key={key}><dt>{uiText(labels[key])}</dt><dd>{totals ? money(totals[key]) : '—'}</dd></div>)}</dl>;
}
interface Props {
  data: FinanceData;
  month: string;
  onMonth: (month: string) => void;
  onSave: (edits: PlanningLine[], savings: number, scope: string, subitems?: MonthlySubitemPlan[]) => Promise<SaveResult & {scope?:string}>;
  onDirty: (dirty: boolean, saving: boolean) => void;
  onRegisterNavigationSave?: (save: (()=>Promise<boolean>) | null) => void;
  onAutomation: (preview: AutomationPreview) => Promise<SaveResult>;
  onDetail: (partida: BudgetPartida, row: MonthlyBudgetRow) => void;
}
export function PlanningView({ data, month, onMonth, onSave, onDirty, onDetail, onAutomation, onRegisterNavigationSave }: Props) {
  const { language, t: uiText , formatMoney: formatCurrency, formatCents: money , formatDate,formatMonth,formatNumber } = useI18n();
  const catalogNames=useCatalogNames();
  const m=personalMessages(language);
  const statusText = (status:string) => status === 'Sin plan' ? m.empty : m.planned;
  // Preserve unknown historical plans as editable rows rather than dropping them.
  const catalog = data.budgetGroups.filter(g=>!g.deleted).flatMap(g=>g.partidas.filter(p=>!p.deleted).map(p=>({...p,archived:!!g.archived||!!p.archived}))).filter(p=>!p.archived||data.budgetPlans.some(b=>b.monthYear===month&&planningKey(b)===planningKey(p))||data.transactions.some(t=>t.date.startsWith(month)&&planningKey(t)===planningKey(p)));
  const known = new Set(catalog.map(planningKey));
  const historicPlans = [...data.budgetPlans,...carryLines(data,month).map(l=>({monthYear:month,code:l.code,type:l.type,plannedAmount:0}))];
  const missing: BudgetPartida[] = [...new Map(historicPlans.filter(p => p.monthYear === month && !known.has(planningKey(p))).map((p,index) => {const sourceName=data.transactions.find(t => planningKey(t) === planningKey(p))?.subcategoryName;return rememberHistoricalPartida({ ...p, name: sourceName ?? `Partida histórica ${index + 1}`, groupName: 'Fuera del catálogo', groupCode: 'historical', keywords: [] },sourceName==null?index+1:undefined);}).map(p=>[planningKey(p),p])).values()];
  const partidas = [...catalog, ...missing];
  const displayName=(p:BudgetPartida)=>partidaDisplayName(p,uiText,formatNumber,catalogNames.item);
  const initialFields = Object.fromEntries(partidas.map(p => [planningKey(p), String(data.budgetPlans.find(b => b.monthYear === month && planningKey(b) === planningKey(p))?.plannedAmount ?? 0)]));
  const initialSavings = planningMoneyInput(data.planningMonths?.find(m => m.monthYear === month)?.savingsCents ?? 0);
  const initialBreakdowns:Record<string,Record<string,string>>=Object.fromEntries(subitemContent(data,month).map(m=>[planningKey(m),Object.fromEntries(m.lines.map(l=>[l.subitemId,planningMoneyInput(l.amountCents)]))]));
  const [breakdowns,setBreakdowns]=useState(initialBreakdowns);
  const [fields, setFields] = useState(initialFields);
  const [savings, setSavings] = useState(initialSavings);
  const [base, setBase] = useState(() => ({ fields: initialFields, breakdowns:initialBreakdowns, savings: initialSavings, scope: planningScope(data, month) }));
  const [annual, setAnnual] = useState(false);
  const [editorTab, setEditorTab] = useState<'GASTO' | 'INGRESO'>('GASTO');
  const editorId = useId();
  const editorTabs = (['GASTO','INGRESO'] as const).map(id=>({id,name:uiText(id==='GASTO'?'planning.gastos':'planning.ingresos')}));
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const isOpen = (key: string) => expanded[key] ?? true;
  const toggle = (key: string) => setExpanded(previous => ({ ...previous, [key]: !(previous[key] ?? true) }));
  const [savingNow,setSavingNow]=useState(false),[saveError,setSaveError]=useState('');
  const submission={saving:savingNow,error:saveError,clearError:()=>setSaveError('')};
  const fingerprint=(v:{fields:Record<string,string>;breakdowns:Record<string,Record<string,string>>;savings:string})=>JSON.stringify([v.fields,v.breakdowns,v.savings]);
  const savedRef=useRef(base);
  const savingRef=useRef<Promise<boolean>|null>(null);
  const [automationBusy,setAutomationBusy]=useState(false);
  const [carryReview,setCarryReview]=useState<{id:string}|null>(null);
  const dirty = savings !== base.savings || JSON.stringify(fields) !== JSON.stringify(base.fields) || JSON.stringify(breakdowns)!==JSON.stringify(base.breakdowns);
  useLayoutEffect(() => { onDirty(dirty, submission.saving || automationBusy); }, [dirty, submission.saving, automationBusy, onDirty]);
  useEffect(() => {
    const prevent = (event: BeforeUnloadEvent) => { if (dirty || submission.saving || automationBusy) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty, submission.saving, automationBusy]);
  // Changes from another UI refresh an untouched editor; local edits stay visible.
  const scope = planningScope(data, month);
  useEffect(() => {
    if (!dirty && scope !== base.scope) {
      setBreakdowns(initialBreakdowns); setFields(initialFields); setSavings(initialSavings); setBase({ fields: initialFields, breakdowns:initialBreakdowns, savings: initialSavings, scope });
      savedRef.current={fields:initialFields,breakdowns:initialBreakdowns,savings:initialSavings,scope};
    }
  }, [scope]);
  const adjustments=carryLines(data,month);
  const breakdownDrafts:MonthlySubitemPlan[]=[],calculated:Record<string,string>={};
  for(const [key,values] of Object.entries(breakdowns)) {
    const parent=partidas.find(p=>planningKey(p)===key);
    if(!parent)continue;
    try {
      const lines=Object.entries(values).map(([subitemId,input])=>({subitemId,amountCents:parsePlanningMoney(input)}));
      calculated[key]=planningMoneyInput(subitemSum(lines));
      breakdownDrafts.push({monthYear:month,type:parent.type,code:parent.code,lines});
    }catch{calculated[key]='Importes de subítems pendientes de corregir';}
  }
  const preview=planningDraftPreview(partidas.map(p=>({type:p.type,code:p.code,input:calculated[planningKey(p)] ?? fields[planningKey(p)] ?? '0'})),savings,adjustments);
  const {edits,errors,totals,savingsError,totalError}=preview;
  const valid = !!totals && !Object.keys(errors).length && !savingsError;
  const deficit = !!totals && (totals.margin < 0 || totals.savings > totals.income);
  const rows = planningBudgetRows(data,month,partidas);
  const summary = calculateMonthlySummary(month, data.transactions, data.budgetPlans, partidas);
  const yearRows = useMemo(() => {
    try {
      const rows = annualPlanning(data, month.slice(0, 4));
      for (const key of Object.keys(labels) as (keyof PlanningTotals)[]) rows.reduce((sum, r) => safeCents(sum + r.totals[key], false), 0);
      return rows;
    } catch { return null; }
  }, [data, month]);
  const live=useRef({fields,breakdowns,savings,valid,totals,edits,breakdownDrafts});
  live.current={fields,breakdowns,savings,valid,totals,edits,breakdownDrafts};
  const persist=():Promise<boolean>=>{
    if(savingRef.current)return savingRef.current;
    const run=async()=>{
      setSavingNow(true);setSaveError('');
      try {
        // Serialize saves and keep typing responsive. Each acknowledgement advances
        // the expected scope; a later edit is saved only after the previous write.
        while(fingerprint(live.current)!==fingerprint(savedRef.current)){
          const value=live.current;
          if(!value.valid||!value.totals)return false;
          const result=await onSave(value.edits,value.totals.savings,savedRef.current.scope,value.breakdownDrafts);
          if(!result.ok){setSaveError(result.error);return false;}
          const next={fields:value.fields,breakdowns:value.breakdowns,savings:value.savings,scope:result.scope??savedRef.current.scope};
          savedRef.current=next;setBase(next);
        }
        return true;
      }catch(error){setSaveError(error instanceof Error?error.message:m.saveError);return false;}
      finally{setSavingNow(false);savingRef.current=null;}
    };
    const promise=run();savingRef.current=promise;
    // A no-op has no await and may already have completed.
    void promise.finally(()=>{if(savingRef.current===promise)savingRef.current=null;});
    return promise;
  };
  const draftKey=fingerprint({fields,breakdowns,savings});
  useEffect(()=>{
    if(!dirty||!valid||saveError)return;
    const timer=setTimeout(()=>void persist(),700);
    return()=>clearTimeout(timer);
  },[draftKey,valid]);
  const discard=()=>{const next={fields:initialFields,breakdowns:initialBreakdowns,savings:initialSavings,scope};savedRef.current=next;setFields(initialFields);setBreakdowns(initialBreakdowns);setSavings(initialSavings);setBase(next);setSaveError('');};
  useLayoutEffect(()=>{onRegisterNavigationSave?.(persist);return()=>onRegisterNavigationSave?.(null);});
  return <section className="planning personal-planning" onBlurCapture={e=>{if(e.currentTarget.contains(e.target)&&(e.target as HTMLElement).closest('.planning-row,.planning-savings-label'))void persist();}} onKeyDown={e=>{if(e.key==='Enter'&&e.target instanceof HTMLInputElement&&e.currentTarget.contains(e.target)&&e.target.closest('.planning-row,.planning-savings-label')){e.preventDefault();e.target.blur();}}} aria-label={uiText("planning.planificacion_financiera")}>
    <PlanningAutomationPanel data={data} month={month} blocked={dirty||submission.saving} onBusy={setAutomationBusy} onApply={onAutomation} requestCarryReview={carryReview}/>
    <div className="planning-card planning-overview">
      <div className="compact-heading"><h2 className="text-xl font-bold">{uiText("planning.planificacion_financiera")}</h2><div className="catalog-inline-actions"><Hint>{uiText("planning.ingresos_ahorro_objetivo_y_distribucion_de_gastos_el_ahorro")}</Hint><CatalogToolbar/></div></div>
      <div className="planning-period-bar">
        <label>{uiText("planning.mes_de_planificacion")}<input aria-label={uiText("planning.mes_de_planificacion_358662")} type="month" min="0001-01" max="9999-12" value={month} disabled={submission.saving} onChange={e => { if (/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) onMonth(e.target.value); }} /></label>
        <button type="button" aria-pressed={annual} onClick={() => setAnnual(!annual)}>{annual ? uiText("planning.ocultar_resumen_anual") : uiText("planning.ver_resumen_anual")}</button>
      </div>
      <span className="planning-save-state" role="status" title={m.auto} data-save-state={submission.error?'error':!valid?'invalid':dirty||submission.saving?'saving':'saved'}>{dirty||submission.saving?<CloudUpload size={14}/>:<Check size={14}/>} {submission.error?m.saveError:!valid?m.invalid:dirty||submission.saving?m.saving:m.saved}</span>
      <label className="planning-savings-label">{uiText("planning.ahorro_objetivo")}<input aria-label={uiText("planning.ahorro_objetivo_a54274")} inputMode="decimal" value={savings} aria-invalid={!!savingsError} aria-describedby={savingsError ? 'planning-savings-error' : undefined} onChange={e => { setSavings(e.target.value); submission.clearError(); }} /></label>
      {savingsError && <p id="planning-savings-error" role="alert">{storageOwnedText(savingsError,uiText)}</p>}

      {!totals && <p role="alert"><I18nText id="planning.corrige_los_importes_para_calcular_y_guardar_los_totales" values={{ totalError: (totalError ? storageOwnedText(totalError,uiText) : totalError) }} /></p>}
      {deficit && <p role="alert">{uiText("planning.advertencia_deficit_de_asignacion_o_ahorro_objetivo_superior_a")}</p>}
      <p><I18nText id="planning.balance_real_ahorro_realizado_solo_movimientos_procesados_con_las" values={{ balanceReal: (<strong>{formatCurrency(summary.balanceReal)}</strong>) }} /></p>
      <Totals totals={totals}/>
      {submission.error && <p role="alert">{storageOwnedText(submission.error,uiText)}</p>}

      {(submission.error||!valid)&&<div className="planning-recovery"><button type="button" disabled={submission.saving||!valid} onClick={()=>void persist()}>{m.retry}</button><button type="button" disabled={submission.saving} onClick={discard}><RotateCcw size={14}/>{m.restore}</button></div>}
    </div>
    <div className="planning-editor-layout">
      <div className="planning-editor-tabs budget-tabs" role="tablist" aria-label={uiText("planning.areas_de_planificacion")}>
        {editorTabs.map((tab, index) => <button type="button" key={tab.id} id={`${editorId}-tab-${tab.id}`} role="tab" aria-selected={editorTab === tab.id}
          aria-controls={`${editorId}-panel-${tab.id}`} tabIndex={editorTab === tab.id ? 0 : -1} onClick={() => setEditorTab(tab.id)}
          onKeyDown={event => {
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? editorTabs.length - 1 : event.key === 'ArrowRight' ? (index + 1) % editorTabs.length : event.key === 'ArrowLeft' ? (index + editorTabs.length - 1) % editorTabs.length : null;
            if (next !== null) { event.preventDefault(); document.getElementById(`${editorId}-tab-${editorTabs[next].id}`)?.focus(); }
          }}>{tab.name}{partidas.some(p => p.type === tab.id && errors[planningKey(p)]) ? uiText("planning.revisar_importes") : ''}</button>)}
      </div>
    <div className="planning-workbench">
      <PlanningLiveSummary preview={preview} dirty={dirty}/>
      <div className="planning-partidas">
    {(['INGRESO', 'GASTO'] as const).map(type => {
      const title = type === 'INGRESO' ? uiText("planning.ingresos") : uiText("planning.gastos");
      const blockKey = `block:${type}`;
      const groups = [...data.budgetGroups.filter(g => g.type === type&&!g.deleted).map(g => ({ ...g, partidas:catalog.filter(p=>g.partidas.some(i=>planningKey(i)===planningKey(p))), key: `family:${type}:${g.code}` })),
        ...(missing.some(p => p.type === type) ? [{ code:'', key: `historical:${type}`, name: uiText('chart.row.outsideCatalog'), partidas: missing.filter(p => p.type === type) }] : [])];
      const stats = (items: BudgetPartida[]) => {
        const keys = new Set(items.map(planningKey));
        const effectiveEdits=combineLines(edits,carryLines(data,month));
        const invalidCount = items.filter(p => errors[planningKey(p)]).length;
        let planned: number | null = null;
        if (!invalidCount) try { planned = effectiveEdits.filter(l => keys.has(planningKey(l))).reduce((sum, l) => safeCents(sum + l.amountCents), 0); } catch { /* Keep invalid totals explicit. */ }
        const executed = rows.filter(r => keys.has(planningKey(r))).reduce((sum, r) => sum + Math.round(r.ejecutado * 100), 0);
        const deviation = planned === null ? '' : type === 'GASTO' && executed > planned
          ? uiText("planning.desviacion_el_ejecutado_supera_el_previsto_en", { money: money(executed - planned) })
          : type === 'INGRESO' && executed < planned ? uiText("planning.pendiente_de_ingresar_respecto_al_previsto", { money: money(planned - executed) }) : '';
        const carried=adjustments.filter(l=>keys.has(planningKey(l))).reduce((sum,l)=>safeCents(sum+l.amountCents),0);
        return { planned, executed, invalidCount, count: items.length, warning: deviation, carried };
      };
      const blockStats = stats(partidas.filter(p => p.type === type));
      const deficitWarning = totals && (type === 'INGRESO' ? totals.savings > totals.income : totals.margin < 0)
        ? type === 'INGRESO' ? uiText("planning.advertencia_ahorro_objetivo_superior_a_los_ingresos_previstos") : uiText("planning.advertencia_margen_por_asignar_negativo") : '';
      return <div key={type} id={`${editorId}-panel-${type}`} role="tabpanel" aria-labelledby={`${editorId}-tab-${type}`} hidden={editorTab !== type}>
      <PlanningSection title={title} open={isOpen(blockKey)} onToggle={() => toggle(blockKey)}
        {...blockStats} warning={[blockStats.warning, deficitWarning].filter(Boolean).join(' ')}
        onAll={open => setExpanded(previous => ({ ...previous, [blockKey]: true, ...Object.fromEntries(groups.map(g => [g.key, open])) }))}>
        {groups.map(group => <PlanningSection key={group.key} title={catalogNames.familyRef(group.code,group.name)} family actions={group.code?<CatalogFamilyActions group={data.budgetGroups.find(g=>g.code===group.code)!}/>:undefined} open={isOpen(group.key)} onToggle={() => toggle(group.key)} {...stats(group.partidas)}>
          <fieldset className="space-y-2" aria-label={uiText("planning.importes_de", { name: catalogNames.familyRef(group.code,group.name) })}>
            {group.partidas.map(p => { const key = planningKey(p), row = rows.find(r => planningKey(r) === key)!;
              const carries=data.planningAutomation?.carryovers.filter(c=>c.toMonth===month&&c.code===p.code&&p.type==='GASTO') ?? [];
              const cents = errors[key]?undefined:combineLines(edits,carryLines(data,month)).find(l => planningKey(l) === key)?.amountCents ?? 0;
              return <div className="planning-row" key={key}>
                <label htmlFor={`plan-${key}`}>{displayName(p)}{p.archived?uiText("planning.archivada"):''}<span className="planning-base-label">{uiText("planning.presupuesto_base")}</span></label>
                <div><input id={`plan-${key}`} aria-label={uiText("planning.previsto", { type: uiText(type === "GASTO" ? "planning.expenseType" : "planning.incomeType"), name: displayName(p) })} inputMode="decimal" readOnly={!!p.archived||breakdowns[key]!==undefined} value={calculated[key]!==undefined ? storageOwnedText(calculated[key],uiText) : fields[key] ?? '0'} aria-invalid={!!errors[key]} aria-describedby={errors[key] ? `error-${key}` : undefined} onChange={e => { setFields(prev => ({ ...prev, [key]: e.target.value })); submission.clearError(); }} />
                  {errors[key] && <p id={`error-${key}`} role="alert">{storageOwnedText(errors[key],uiText)}</p>}</div>
                <span><I18nText id="planning.ejecutado" values={{ ejecutado: (formatCurrency(row.ejecutado)) }} /></span><span><I18nText id="planning.diferencia" values={{ content: (cents === undefined ? '—' : money(cents - Math.round(row.ejecutado * 100))) }} /></span>
                <div className="catalog-inline-actions"><CatalogItemActions item={p}/><button onClick={() => onDetail(p, row)} type="button" aria-label={uiText("planning.detalle_06a921", { name: displayName(p) })}>{uiText("planning.detalle")}</button></div>
                {!p.archived&&<PlanningSubitems data={data} partida={p} month={month} value={breakdowns[key]} onChange={value=>{setBreakdowns(prev=>({...prev,[key]:value}));submission.clearError();}}/>}
                {carries.length>0&&<div className="planning-carry" role="group" aria-label={uiText("planning.arrastre_de", { name: displayName(p) })}>
                  {carries.map(c=><div key={c.id}><p><I18nText id="planning.arrastrados_de" values={{ amountCents: (<strong>+{money(c.amountCents)}</strong>), content: (formatDate(`${c.fromMonth}-15T12:00:00Z`, {month:'long',year:'numeric'})), fromMonth: (<span>({c.fromMonth})</span>) }} /></p>
                    {carryIsStale(data,c)&&<p role="status" className="planning-warning">{uiText("planning.arrastre_potencialmente_desactualizado_revisa_el_origen_el_ajuste_no")}</p>}
                    <button type="button" disabled={dirty||submission.saving||automationBusy} onClick={()=>setCarryReview({id:c.id})}><I18nText id="planning.revisar_arrastre_de" values={{ name: (displayName(p)) }} /></button>
                  </div>)}
                  <p><I18nText id="planning.presupuesto_efectivo_base_editable_arrastre_guardado" values={{ content: (<strong>{cents===undefined?uiText("planning_section.pendiente_de_corregir"):money(cents)}</strong>) }} /></p>
                  {dirty&&<p>{m.pending}</p>}
                </div>}
              </div>;
            })}
          </fieldset>
          {group.code&&<AddCatalogItem group={data.budgetGroups.find(g=>g.code===group.code)!}/>}
        </PlanningSection>)}
      </PlanningSection></div>;
    })}
      </div>
    </div>
    </div>
    {annual && <div className="planning-card overflow-x-auto"><h2 className="text-lg font-bold"><I18nText id="planning.resumen_anual" values={{ content: (month.slice(0,4)) }} /></h2>
      {yearRows ? <><p><I18nText id="planning.cobertura_12_meses_suma_parcial_de_meses_planificados_no" values={{ length: (yearRows.filter(r => r.status !== 'Sin plan').length) }} /></p>
        <table><caption>{uiText("planning.previsiones_mensuales_guardadas")}</caption><thead><tr><th>{uiText("planning.mes")}</th>{Object.values(labels).map(label => <th key={label}>{uiText(label)}</th>)}<th>{uiText("planning.base_gastos")}</th><th>{uiText("planning.arrastre")}</th><th>{uiText("planning.ejecutado_propio")}</th><th>{uiText("planning.procedencia_registrada")}</th><th>{uiText("planning.estado")}</th></tr></thead><tbody>
          {yearRows.map(r => <tr key={r.monthYear}><th><button onClick={() => onMonth(r.monthYear)}><time dateTime={r.monthYear}>{formatMonth(r.monthYear)}</time></button></th>{(Object.keys(labels) as (keyof PlanningTotals)[]).map(k => <td key={k}>{money(r.totals[k])}</td>)}<td>{money(r.baseExpenses)}</td><td>{money(r.carryoverCents)}</td><td>{formatCurrency(r.executed)}</td><td>{r.origins.map(o=>o==='copy'?uiText("planning.copiada"):o==='rule'?uiText("planning.regla"):uiText("planning.manual")).join(' / ')||(r.status==='Sin plan'?'—':uiText("planning.manual"))}</td><td>{statusText(r.status)}</td></tr>)}
        </tbody><tfoot><tr><th>{uiText("planning.total_planificado")}</th>{(Object.keys(labels) as (keyof PlanningTotals)[]).map(k => <td key={k}>{money(yearRows.filter(r => r.status !== 'Sin plan').reduce((sum,r) => sum+r.totals[k],0))}</td>)}<td colSpan={5}>{uiText("planning.parcial_si_cobertura_12")}</td></tr></tfoot></table></> : <p role="alert">{uiText("planning.hay_importes_historicos_con_mas_de_dos_decimales_o")}</p>}
    </div>}
    <ChartSlot data={data} month={month} kind="planning"/>
  </section>;
}

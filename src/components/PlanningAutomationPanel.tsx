import { sortByLabel } from '../utils/sortByLabel';
import {personalMessages} from '../i18n/personalMessages';
import {Copy,Repeat2,CalendarClock,ArrowRightLeft} from 'lucide-react';
import {useCatalogNames} from '../i18n/catalogNames';
import {storageOwnedText} from '../i18n/storageMessages';
import {automationReasonText} from '../i18n/planningMessages';
import { useI18n, I18nText } from "../i18n";
import {planningStatusText} from '../i18n/presenters';
import {classificationCatalog} from '../utils/budgetCatalog';
import React,{useEffect,useLayoutEffect,useState} from 'react';
import type { FinanceData } from '../utils/backup';
import type { PlanningRule } from '../types/finance';
import type { SaveResult } from '../utils/saveResult';
import { applyAutomationPreview, previewAutomation, carryObservation, carryIsStale, protectedMonth, hasMonthPlan, type AutomationPreview, type AutomationRequest } from '../utils/planningAutomation';
import { annualPlanning, planningKey, parsePlanningMoney, planningMoneyInput } from '../utils/planning';
import { nextMonth, monthNumber } from '../utils/planningCalendar';
import { SafeDialog } from './SafeDialog';
import { useAsyncForm } from '../utils/useAsyncForm';

const previousMonth=(month:string)=>{const n=monthNumber(month)-1;return `${String(Math.floor(n/12)).padStart(4,'0')}-${String(n%12+1).padStart(2,'0')}`};
const labels={copy:'automation.open.copy',rules:'automation.open.rules',recurrences:'automation.open.recurrences',carry:'automation.open.carry'} as const;
const actionLabels={copy:'automation.open.copy',recurrences:'automation.open.recurrences',rule:'automation.action.rule',deleteRule:'automation.action.deleteRule',carry:'automation.open.carry',removeCarry:'automation.action.removeCarry',reviewCarry:'automation.action.reviewCarry'} as const;
type Mode=keyof typeof labels;
const destinationAfter=(month:string)=>{try{return nextMonth(month)}catch{return month}};
export function PlanningAutomationPanel({data,month,blocked,onBusy,onApply,requestCarryReview}:{data:FinanceData;month:string;blocked:boolean;onBusy:(busy:boolean)=>void;onApply:(preview:AutomationPreview)=>Promise<SaveResult>;requestCarryReview?:{id:string}|null}) {
  const { language,t: uiText , formatCents: money , formatDate,formatMonth } = useI18n();
  const catalogNames=useCatalogNames(),m=personalMessages(language);
  const icons={copy:Copy,rules:Repeat2,recurrences:CalendarClock,carry:ArrowRightLeft};
  const [mode,setMode]=useState<Mode|null>(null),[preview,setPreview]=useState<AutomationPreview|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(false);
  const submission=useAsyncForm();useLayoutEffect(()=>onBusy(submission.saving),[submission.saving,onBusy]);
  const [source,setSource]=useState(month),[first,setFirst]=useState(()=>destinationAfter(month)),[last,setLast]=useState(()=>destinationAfter(month)),[copySavings,setCopySavings]=useState(true);
  const [keys,setKeys]=useState(()=>data.budgetPlans.filter(p=>p.monthYear===month).map(planningKey));
  const [carrySource,setCarrySource]=useState(()=>previousMonth(month)),[amounts,setAmounts]=useState<Record<string,string>>({});
  const [ruleId,setRuleId]=useState(''),[ruleName,setRuleName]=useState(''),[ruleTarget,setRuleTarget]=useState('SAVINGS'),[ruleAmount,setRuleAmount]=useState('0'),[frequency,setFrequency]=useState<PlanningRule['frequency']>('monthly'),[ruleStart,setRuleStart]=useState(month),[ruleEnd,setRuleEnd]=useState(''),[active,setActive]=useState(true);
  const a=data.planningAutomation;
  const catalog=new Map(data.budgetGroups.flatMap(g=>g.partidas).map(p=>[planningKey(p),catalogNames.item(p)]));
  const partName=(type:string,code?:string)=>type==='SAVINGS'?uiText('planning.metric.savings'):uiText('automation.itemLabel',{type:type==='GASTO'?uiText('planning.expenseType'):type==='INGRESO'?uiText('planning.incomeType'):type,name:catalog.get(`${type}:${code}`) ?? uiText('planning.partida_historica')});
  const prepare=(request:AutomationRequest)=>{try{setError('');submission.clearError();setPreview(previewAutomation(data,request))}catch(e){setError((e as Error).message)}};
  // A row opens the same reviewed operation; browsing never applies it.
  useEffect(()=>{if(requestCarryReview&&!blocked)prepare({kind:'reviewCarry',id:requestCarryReview.id})},[requestCarryReview]);
  const close=()=>{if(!submission.saving){setMode(null);setError('');setPreview(null)}};
  const editRule=(rule:PlanningRule)=>{setRuleId(rule.id);setRuleName(rule.name);setRuleTarget(rule.target==='SAVINGS'?'SAVINGS':`${rule.target}:${rule.code}`);setRuleAmount(planningMoneyInput(rule.amountCents));setFrequency(rule.frequency);setRuleStart(rule.startMonth);setRuleEnd(rule.endMonth ?? '');setActive(rule.active)};
  const newRule=()=>{setRuleId('');setRuleName('');setRuleTarget('SAVINGS');setRuleAmount('0');setFrequency('monthly');setRuleStart(month);setRuleEnd('');setActive(true)};
  const start=(next:Mode)=>{if(blocked)return;setMode(next);setError('');setNotice(false);if(next==='copy'){setFirst(destinationAfter(month));setLast(destinationAfter(month));setSource(month);setKeys(data.budgetPlans.filter(p=>p.monthYear===month).map(planningKey));setCopySavings(true)}if(next==='recurrences'){setFirst(month);setLast(month)}if(next==='rules')newRule()};
  let after:FinanceData|undefined;
  if(preview)try{after=applyAutomationPreview(data,preview)}catch{}
  const totals=(d:FinanceData,m:string)=>annualPlanning(d,m.slice(0,4)).find(r=>r.monthYear===m)!;
  const targetOptions=new Map([...classificationCatalog(data.budgetGroups).map(p=>[planningKey(p),partName(p.type,p.code)] as const),...(a?.rules.filter(r=>r.code&&r.id===ruleId).map(r=>[`${r.target}:${r.code}`,partName(r.target,r.code)] as const) ?? [])]);
  return <section className="planning-automation-strip" aria-label={uiText("planning_automation_panel.automatizacion_de_planificacion")}>
    <span className="planning-automation-title">{m.multi}</span>
    <div className="planning-automation-actions">{(['copy','rules','recurrences','carry'] as const).map(key=>{const Icon=icons[key],label=m[key==='recurrences'?'apply':key];return <button key={key} type="button" title={uiText(labels[key])} aria-label={label} disabled={blocked||submission.saving} onClick={()=>start(key)}><Icon size={15}/><span>{label}</span></button>;})}</div>
    {blocked&&<span role="status" className="planning-automation-status">{m.pending}</span>}
    {notice&&<span role="status" className="planning-automation-status">{m.saved}</span>}
    {!!a?.carryovers.length&&<details className="planning-carry-history"><summary>{uiText("planning_automation_panel.ajustes_de_arrastre_guardados")}</summary>{a.carryovers.filter(c=>c.toMonth===month||c.fromMonth===month).map(c=><div key={c.id} className="planning-family">
      <p>{uiText('planning.carryLabel',{from:formatMonth(c.fromMonth),to:formatMonth(c.toMonth),item:partName(c.type,c.code),amount:money(c.amountCents)})}</p>
      {carryIsStale(data,c)&&<p role="status" className="planning-warning">{uiText("planning_automation_panel.arrastre_potencialmente_desactualizado_cambio_el_presupuesto_el_libro_o")}</p>}
      <button disabled={blocked||submission.saving} onClick={()=>prepare({kind:'reviewCarry',id:c.id})}>{uiText("planning_automation_panel.revisar_este_arrastre")}</button><button disabled={blocked||submission.saving} onClick={()=>prepare({kind:'removeCarry',id:c.id})}>{uiText("planning_automation_panel.eliminar_este_arrastre")}</button>
    </div>)}</details>}
    {mode&&<SafeDialog title={uiText(labels[mode])} onCancel={close}><div className="planning space-y-3">
      {error&&<p role="alert">{storageOwnedText(error,uiText)}</p>}
      {(mode==='copy'||mode==='recurrences')&&<><label className="block">{uiText("planning_automation_panel.primer_mes_destino")}<input type="month" aria-label={uiText("planning_automation_panel.primer_mes_destino_50db68")} value={first} onChange={e=>setFirst(e.target.value)}/></label><label className="block">{uiText("planning_automation_panel.ultimo_mes_destino")}<input type="month" aria-label={uiText("planning_automation_panel.ultimo_mes_destino_03c7b2")} value={last} onChange={e=>setLast(e.target.value)}/></label><p>{uiText("planning_automation_panel.maximo_12_meses_mes_actual_o_futuro_los_meses")}</p></>}
      {mode==='copy'&&<>
        <label className="block">{uiText("planning_automation_panel.mes_origen_guardado")}<input type="month" aria-label={uiText("planning_automation_panel.mes_origen_guardado_d31eb9")} value={source} onChange={e=>{setSource(e.target.value);setKeys(data.budgetPlans.filter(p=>p.monthYear===e.target.value).map(planningKey))}}/></label>
        <fieldset><legend>{uiText("planning_automation_panel.partidas_base_seleccionadas_incluye_historicas")}</legend>{data.budgetPlans.filter(p=>p.monthYear===source).map(p=><label className="block" key={planningKey(p)}><input type="checkbox" checked={keys.includes(planningKey(p))} onChange={e=>setKeys(previous=>e.target.checked?[...previous,planningKey(p)]:previous.filter(k=>k!==planningKey(p)))}/> {partName(p.type,p.code)} · {money(Math.round(p.plannedAmount*100))}</label>)}</fieldset>
        <label className="block"><input type="checkbox" checked={copySavings} onChange={e=>setCopySavings(e.target.checked)}/>{uiText("planning_automation_panel.copiar_ahorro_objetivo_guardado")}</label>
        <p>{uiText("planning_automation_panel.solo_base_y_objetivo_seleccionados_no_copia_arrastres_fotografias")}</p>
        <button onClick={()=>prepare({kind:'copy',source,first,last,keys,savings:copySavings,overwrite:[]})}>{uiText("planning_automation_panel.previsualizar_copia")}</button>
      </>}
      {mode==='recurrences'&&<><p>{uiText("planning_automation_panel.aplica_manualmente_las_reglas_activas_cada_conflicto_se_omite")}</p><button onClick={()=>prepare({kind:'recurrences',first,last,overwrite:[]})}>{uiText("planning_automation_panel.previsualizar_recurrencias")}</button></>}
      {mode==='rules'&&<>
        <p>{uiText("planning_automation_panel.guardar_editar_pausar_o_eliminar_una_regla_no_altera")}</p>
        <div>{a?.rules.map(r=><div className="planning-family" key={r.id}><p>{r.name} · {partName(r.target,r.code)} · {money(r.amountCents)} · {r.frequency==='monthly'?uiText("planning_automation_panel.mensual"):r.frequency==='quarterly'?uiText("planning_automation_panel.trimestral"):uiText("planning_automation_panel.anual")} · {r.active?uiText("planning_automation_panel.activa"):uiText("planning_automation_panel.pausada")}</p><button onClick={()=>editRule(r)}><I18nText id="planning_automation_panel.editar_regla" values={{ name: (r.name) }} /></button><button onClick={()=>prepare({kind:'rule',rule:{...r,active:!r.active}})}><I18nText id={r.active?"automation.pauseNamed":"automation.activateNamed"} values={{name:r.name}} /></button><button onClick={()=>prepare({kind:'deleteRule',id:r.id})}><I18nText id="planning_automation_panel.eliminar_regla" values={{ name: (r.name) }} /></button></div>)}</div>
        <button onClick={newRule}>{uiText("planning_automation_panel.nueva_regla")}</button>
        <label className="block planning-field-label">{uiText("planning_automation_panel.nombre_de_regla")}<input aria-label={uiText("planning_automation_panel.nombre_de_regla_f09b8d")} value={ruleName} maxLength={300} onChange={e=>setRuleName(e.target.value)}/></label>
        <label className="block planning-field-label">{uiText("planning_automation_panel.destino_de_regla")}<select aria-label={uiText("planning_automation_panel.destino_de_regla_7463f5")} value={ruleTarget} onChange={e=>setRuleTarget(e.target.value)}><option value="SAVINGS">{uiText("planning_automation_panel.ahorro_objetivo")}</option>{sortByLabel([...targetOptions], ([,name]) => name, language).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
        <label className="block planning-field-label">{uiText("planning_automation_panel.importe_de_regla")}<input aria-label={uiText("planning_automation_panel.importe_de_regla_e8610a")} inputMode="decimal" value={ruleAmount} onChange={e=>setRuleAmount(e.target.value)}/></label>
        <label className="block planning-field-label">{uiText("planning_automation_panel.frecuencia")}<select aria-label={uiText("planning_automation_panel.frecuencia_e1867c")} value={frequency} onChange={e=>setFrequency(e.target.value as typeof frequency)}><option value="monthly">{uiText("planning_automation_panel.mensual")}</option><option value="quarterly">{uiText("planning_automation_panel.trimestral")}</option><option value="yearly">{uiText("planning_automation_panel.anual")}</option></select></label>
        <label className="block planning-field-label">{uiText("planning_automation_panel.inicio_de_regla")}<input aria-label={uiText("planning_automation_panel.inicio_de_regla_c24e7f")} type="month" value={ruleStart} onChange={e=>setRuleStart(e.target.value)}/></label>
        <label className="block planning-field-label">{uiText("planning_automation_panel.fin_de_regla_opcional")}<input aria-label={uiText("planning_automation_panel.fin_de_regla_opcional_3d6d00")} type="month" value={ruleEnd} onChange={e=>setRuleEnd(e.target.value)}/></label>
        <label><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>{uiText("planning_automation_panel.regla_activa")}</label>
        <button onClick={()=>{try{const [target,...code]=ruleTarget.split(':');prepare({kind:'rule',rule:{id:ruleId||crypto.randomUUID(),name:ruleName,target:target as PlanningRule['target'],...(target==='SAVINGS'?{}:{code:code.join(':')}),amountCents:parsePlanningMoney(ruleAmount),frequency,startMonth:ruleStart,...(ruleEnd?{endMonth:ruleEnd}:{}),active}})}catch(e){setError((e as Error).message)}}}>{uiText("planning_automation_panel.previsualizar_regla")}</button>
      </>}
      {mode==='carry'&&<>
        <label className="block">{uiText("planning_automation_panel.mes_de_origen_del_remanente")}<input aria-label={uiText("planning_automation_panel.mes_de_origen_del_remanente_142ca8")} type="month" value={carrySource} onChange={e=>{setCarrySource(e.target.value);setAmounts({})}}/></label>
        <p>{uiText("planning_automation_panel.solo_gastos_de_un_mes_transcurrido_destino_consecutivo_se")}</p>
        {data.budgetPlans.filter(p=>p.monthYear===carrySource&&p.type==='GASTO').map(p=>{
          let o:ReturnType<typeof carryObservation>;try{o=carryObservation(data,carrySource,p.code)}catch{return <p key={p.code} role="alert"><I18nText id="planning_automation_panel.revisa_los_importes_historicos_de_antes_de_arrastrar" values={{ item: (partName(p.type,p.code)) }} /></p>}
          return <div key={p.code} className="planning-family"><p><I18nText id="planning_automation_panel.base_propio_procesado_remanente" values={{ item: (partName(p.type,p.code)), baseCents: (money(o.baseCents)), executedCents: (money(o.executedCents)), remainder: (money(o.remainder)) }} /></p>
            <label><input type="checkbox" aria-label={uiText("planning_automation_panel.seleccionar_remanente", { item: partName(p.type,p.code) })} checked={Object.hasOwn(amounts,p.code)} onChange={e=>setAmounts(previous=>{const next={...previous};if(e.target.checked)next[p.code]=planningMoneyInput(o.remainder);else delete next[p.code];return next})}/>{uiText("planning_automation_panel.seleccionar_partida")}</label>
            {Object.hasOwn(amounts,p.code)&&<label>{uiText("planning_automation_panel.arrastre")}<input aria-label={uiText("planning_automation_panel.arrastre_ae215c", { item: partName(p.type,p.code) })} inputMode="decimal" value={amounts[p.code]} onChange={e=>setAmounts(previous=>({...previous,[p.code]:e.target.value}))}/></label>}
          </div>;
        })}
        <button onClick={()=>{try{prepare({kind:'carry',source:carrySource,amounts:Object.entries(amounts).map(([code,value])=>({code,amountCents:parsePlanningMoney(value)}))})}catch(e){setError((e as Error).message)}}}>{uiText("planning_automation_panel.previsualizar_arrastre")}</button>
      </>}
      <button disabled={submission.saving} onClick={close}>{uiText("planning_automation_panel.cerrar_operacion")}</button>
    </div></SafeDialog>}
    {preview&&<SafeDialog title={uiText("planning_automation_panel.confirmar_operacion_de_planificacion")} onCancel={()=>{if(!submission.saving)setPreview(null)}}><div className="planning space-y-3">
      <p><I18nText id="planning_automation_panel.accion_revisa_antes_despues_y_omisiones_no_se_generaran" values={{ action: (uiText(actionLabels[preview.request.kind])), source: (preview.request.kind==='copy'?uiText("planning_automation_panel.origen_guardado", { source: preview.request.source }):preview.request.kind==='carry'?uiText("planning_automation_panel.origen", { source: preview.request.source }):uiText("planning_automation_panel.solo_los_cambios_aplicables")) }} /></p>
      {preview.request.kind==='copy'&&[...new Set(preview.rows.map(r=>r.month))].map(m=>hasMonthPlan(data,m)&&!protectedMonth(data,m)?<label className="block" key={m}><input type="checkbox" checked={preview.request.kind==='copy'&&preview.request.overwrite.includes(m)} onChange={e=>{const request=preview.request;if(request.kind==='copy')prepare({...request,overwrite:e.target.checked?[...request.overwrite,m]:request.overwrite.filter(k=>k!==m)})}}/><I18nText id="automation.allowCopyMerge" values={{month:m}} /></label>:null)}
      {preview.request.kind==='recurrences'&&preview.rows.filter(r=>!protectedMonth(data,r.month)&&(r.status==='skip'||preview.request.kind==='recurrences'&&preview.request.overwrite.includes(r.id))).map(r=><label className="block" key={r.id}><input type="checkbox" checked={preview.request.kind==='recurrences'&&preview.request.overwrite.includes(r.id)} onChange={e=>{const request=preview.request;if(request.kind==='recurrences')prepare({...request,overwrite:e.target.checked?[...request.overwrite,r.id]:request.overwrite.filter(k=>k!==r.id)})}}/><I18nText id="automation.allowRecurrence" values={{month:r.month,item:partName(r.target,r.code),rule:r.origin?.ruleName ?? uiText("planning_automation_panel.regla_70addf"),amount:r.after===null?'—':money(r.after)}} /></label>)}
      <p>{uiText("planning_automation_panel.la_tabla_se_puede_desplazar_horizontalmente_con_teclado_enfocala")}</p>
      <div className="chart-table automation-table" tabIndex={0} role="region" aria-label={uiText("planning_automation_panel.diferencias_de_planificacion_desplazables")}><table><caption>{uiText("planning_automation_panel.vista_previa_de_diferencias")}</caption><thead><tr><th>{uiText("planning_automation_panel.mes_partida")}</th><th>{uiText("planning_automation_panel.antes")}</th><th>{uiText("planning_automation_panel.despues")}</th><th>{uiText("planning_automation_panel.diferencia")}</th><th>{uiText("planning_automation_panel.resultado_y_motivo")}</th></tr></thead><tbody>{preview.rows.map(r=><tr key={r.id} data-planning-month={r.month}><th>{uiText('planning.monthItem',{month:formatMonth(r.month),item:partName(r.target,r.code)})}</th><td>{r.before===null?uiText("planning_automation_panel.sin_dato"):money(r.before)}</td><td>{r.after===null?uiText("planning_automation_panel.eliminar"):money(r.after)}</td><td>{r.after===null?'—':money(r.after-(r.before ?? 0))}</td><td>{r.status==='apply'?uiText("planning_automation_panel.aplicar"):r.status==='blocked'?uiText("planning_automation_panel.bloqueado"):uiText("planning_automation_panel.omitido")} · {automationReasonText(data,preview,r,uiText,money)}</td></tr>)}</tbody></table></div>
      {preview.rows.filter(r=>r.subitems).map(r=><details key={r.id}><summary><I18nText id="planning_automation_panel.desglose_de_la_copia" values={{ month: (r.month), item: (partName(r.target,r.code)) }} /></summary>{r.subitems!.map(l=><p key={l.subitemId}><I18nText id="planning_automation_panel.antes_despues" values={{ name: (l.name), before: (l.before===null?uiText("planning_automation_panel.sin_distribucion"):money(l.before)), after: (l.after===null?uiText("planning_automation_panel.sin_distribucion"):money(l.after)) }} /></p>)}</details>)}
      {after&&<div>{[...new Set(preview.rows.map(r=>r.month))].map(m=>{try{const before=totals(data,m),result=totals(after!,m);return <p key={m}><I18nText id="planning_automation_panel.resumen_ingresos_base_gastos_arrastre_efectivo_gastos_ahorro_margen" values={{ month: (m), beforeStatus: (planningStatusText(before.status,uiText)), afterStatus: (planningStatusText(result.status,uiText)), beforeIncome: (money(before.totals.income)), afterIncome: (money(result.totals.income)), beforeBase: (money(before.baseExpenses)), afterBase: (money(result.baseExpenses)), beforeCarry: (money(before.carryoverCents)), afterCarry: (money(result.carryoverCents)), beforeExpenses: (money(before.totals.expenses)), afterExpenses: (money(result.totals.expenses)), beforeSavings: (money(before.totals.savings)), afterSavings: (money(result.totals.savings)), beforeMargin: (money(before.totals.margin)), afterMargin: (money(result.totals.margin)) }} /></p>}catch{return <p key={m} role="alert"><I18nText id="planning_automation_panel.no_se_pudo_calcular_el_resumen_de_revisa_los" values={{ m: (m) }} /></p>}})}</div>}
      {submission.error&&<p role="alert">{storageOwnedText(submission.error,uiText)}</p>}
      {!preview.rows.some(r=>r.status==='apply')&&<p role="status">{uiText("planning_automation_panel.no_hay_cambios_aplicables_no_se_escribira_nada")}</p>}
      <div className="flex flex-wrap gap-2"><button disabled={submission.saving} onClick={()=>setPreview(null)}>{uiText("planning_automation_panel.cancelar")}</button><button disabled={submission.saving||!preview.rows.some(r=>r.status==='apply')} onClick={()=>void submission.submit(()=>onApply(preview),()=>{setPreview(null);setMode(null);setNotice(true)} )}>{submission.saving?uiText("planning_automation_panel.guardando"):uiText("planning_automation_panel.confirmar_cambios_de_planificacion")}</button></div>
    </div></SafeDialog>}
  </section>;
}

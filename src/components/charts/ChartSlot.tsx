import { useI18n } from "../../i18n";
import React, {useState} from 'react';
import {deferredFeature} from '../DeferredFeature';
import type { FinancialChartProps } from './FinancialCharts';
import {BarChart3, X} from 'lucide-react';
import {Overlay} from '../Overlay';
import {compactMessages} from '../../i18n/compactMessages';
import {workspaceMessages} from '../../i18n/workspaceMessages';
const FinancialCharts=deferredFeature(()=>import('./FinancialCharts'),'feature.charts','chart_slot.cargando_graficos_locales');
export function ChartSlot(props:FinancialChartProps) {
  const { t: uiText, language } = useI18n();
  const [mounted,setMounted]=useState(!!props.initialFilter);
  const [open,setOpen]=useState(!!props.initialFilter);
  const title=uiText(props.kind==='home'?'chart.slot.home':props.kind==='movements'?'chart.slot.movements':props.kind==='planning'?'chart.slot.planning':'chart.slot.wallets');
  if(props.kind==='movements')return <>
    <button type="button" className="movement-charts-button" aria-label={title} aria-haspopup="dialog" aria-expanded={open} onClick={()=>{setMounted(true);setOpen(true);}}><BarChart3 size={17}/><span>{workspaceMessages(language).charts}</span></button>
    {mounted&&<Overlay level="panel" title={title} active={open} onClose={()=>setOpen(false)}>
      <aside className="movement-chart-drawer">
        <header><h2>{title}</h2><button type="button" data-autofocus aria-label={compactMessages(language).close} onClick={()=>setOpen(false)}><X size={20}/></button></header>
        <div className="movement-chart-body"><FinancialCharts {...props}/></div>
      </aside>
    </Overlay>}
  </>;
  if(props.kind==='planning')return <section className="financial-charts planning-charts-always" aria-label={title}><header className="planning-charts-heading"><BarChart3 size={19}/><h2>{title}</h2></header><FinancialCharts {...props}/></section>;
  return <details className="financial-charts" open={props.initialFilter?true:undefined} onToggle={e=>{if(e.currentTarget.open)setMounted(true)}}>
    <summary>{title}</summary>
    {mounted&&<FinancialCharts {...props}/>}
  </details>;
}

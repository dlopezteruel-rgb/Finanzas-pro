import React,{useMemo} from 'react';
import {useI18n} from '../i18n';
import {useCatalogNames} from '../i18n/catalogNames';
import {compactMessages} from '../i18n/compactMessages';
import {economicChartData,monthEnd,type EconomicFilter} from '../utils/chartData';
import type {FinanceData} from '../utils/backup';
import {Hint} from './ContextHelp';

export function CompactCharts({data,month,navigate}:{data:FinanceData;month:string;navigate:(filter:EconomicFilter)=>void}){
 const {language,t,formatMoney,formatDate}=useI18n(),m=compactMessages(language),names=useCatalogNames();
 const result=useMemo(()=>{
  try{
   const end=new Date(`${month}-01T12:00:00Z`);end.setUTCMonth(end.getUTCMonth()-5);
   const from=end.getUTCFullYear()<1?'0001-01-01':end.toISOString().slice(0,10);
   const filter:EconomicFilter={from,to:monthEnd(month),granularity:'month',type:'all',family:'all',processed:true};
   return {filter,series:economicChartData(data,filter),current:economicChartData(data,{...filter,from:month+'-01'})};
  }catch{return null;}
 },[data,month]);
 if(!result)return <p role="status">{t('chart_slot.cargando_graficos_locales')}</p>;
 const {series,current,filter}=result,max=Math.max(1,...series.periods.flatMap(p=>[p.values.income??0,p.values.expenses??0]));
 return <div className="compact-charts">
 <section className="compact-chart"><div className="compact-heading"><h2>{m.evolution}</h2><Hint>{m.period}</Hint></div>
 <div className="compact-chart-legend"><span><i className="income-mark"/>{t('planning.ingresos')}</span><span><i className="expense-mark"/>{t('planning.gastos')}</span><span>{formatMoney(max)}</span></div>
 <svg className="compact-bars" viewBox="0 0 360 112" preserveAspectRatio="none" role="img" aria-label={`${m.evolution}: ${filter.from} – ${filter.to}`}>
 {[10,55,100].map(y=><line key={y} x1="0" x2="360" y1={y} y2={y} className="compact-grid"/>)}
 {series.periods.map((p,i)=>{const slot=360/series.periods.length,x=slot*i+slot*.24;return <g key={p.id}><rect className="income-bar" x={x} y={100-(p.values.income??0)/max*90} width={slot*.2} height={(p.values.income??0)/max*90} rx="2"/><rect className="expense-bar" x={x+slot*.24} y={100-(p.values.expenses??0)/max*90} width={slot*.2} height={(p.values.expenses??0)/max*90} rx="2"/></g>;})}
 </svg>
 <div className="compact-chart-months">{series.periods.map(p=><button type="button" key={p.id} title={`${t('planning.ingresos')}: ${formatMoney(p.values.income??0)} · ${t('planning.gastos')}: ${formatMoney(p.values.expenses??0)}`} aria-label={`${formatDate(p.from!,{month:'short'})} — ${formatDate(p.from!,{month:'long',year:'numeric'})}: ${t('planning.ingresos')} ${formatMoney(p.values.income??0)}, ${t('planning.gastos')} ${formatMoney(p.values.expenses??0)}`} onClick={()=>navigate({...filter,from:p.from!,to:p.to!})}>{formatDate(p.from!,{month:'short'})}</button>)}</div>
 {!series.hasData&&<p className="compact-empty">{m.empty}</p>}
 </section>
 <section className="compact-chart"><div className="compact-heading"><h2>{m.distribution}</h2><span>{formatDate(month+'-15',{month:'short'})}</span></div>
 <div className="compact-distribution">{current.distribution.slice(0,4).map(row=>{const group=data.budgetGroups.find(g=>`${g.type}:${g.code}`===row.id);return <button type="button" key={row.id} onClick={()=>navigate({...filter,from:month+'-01',family:row.id,type:'GASTO'})}><span>{group?names.family(group):row.label}<strong>{formatMoney(row.values.amount??0)}</strong></span><i><b style={{width:Math.min(100,row.values.percent??0)+'%'}}/></i></button>;})}</div>
 {!current.distribution.length&&<p className="compact-empty">{m.empty}</p>}
 {current.distribution.length>4&&<button type="button" className="compact-link" onClick={()=>navigate({...filter,from:month+'-01',type:'GASTO'})}>{t('dashboard.ver')}</button>}
 </section>
 </div>;
}

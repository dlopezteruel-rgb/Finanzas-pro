import { sortByLabel } from '../utils/sortByLabel';
import {CatalogToolbar,CatalogFamilyActions,CatalogItemActions,AddCatalogItem} from './CatalogEditing';
import {compactMessages} from '../i18n/compactMessages';
import {budgetHelp} from '../i18n/budgetHelp';
import {exceedsSpendingLimit} from '../utils/budgetAlerts';
import {workspaceMessages} from '../i18n/workspaceMessages';
import {Hint} from './ContextHelp';
import {useCatalogNames} from '../i18n/catalogNames';
import {storageOwnedText} from '../i18n/storageMessages';

import { useI18n, I18nText } from "../i18n";
import {useCatalogDrag} from './useCatalogDrag';
import {catalogReorderScope,type ReorderCallback} from '../utils/catalogReorder';
import type {FinanceData} from '../utils/backup';
import { parsePlanningMoney } from '../utils/planning';
import { Overlay } from './Overlay';
import { useAsyncForm } from '../utils/useAsyncForm';
import type { SaveResult } from '../utils/saveResult';
import React, { useState, useMemo, useRef } from 'react';
import {
  MonthlySummary,
  MonthlyBudgetRow,
  BudgetGroup,
  BudgetPartida,
  MovementType
} from '../types/finance';

import {
  ChevronDown,
  Search,
  ChevronUp,
  ArrowUp,
  ArrowDown,
  Copy,
  FolderInput,
  Edit2,
  Check,
  X,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Plus
} from 'lucide-react';

interface BudgetsViewProps {
  suggestedExpense?: string;
  guideFocus?: React.Ref<{focus:()=>void}>;
  data:FinanceData;
  onReorder:ReorderCallback;
  currentMonthYear: string;
  summary: MonthlySummary;
  budgetRows: MonthlyBudgetRow[];
  budgetGroups: BudgetGroup[];
  onUpdateBudgetPlan: (code: string, type: MovementType, amount: number) => Promise<SaveResult>;
  onMovePartida: (groupCode: string, partidaIndex: number, direction: 'UP' | 'DOWN') => Promise<SaveResult>;
  onDuplicatePartida: (partida: BudgetPartida) => Promise<SaveResult>;
  onChangePartidaGroup: (partida: BudgetPartida, targetGroupCode: string) => Promise<SaveResult>;
  onSelectPartidaToView: (partida: BudgetPartida, row: MonthlyBudgetRow) => void;
}

export const BudgetsView: React.FC<BudgetsViewProps> = ({
  data,onReorder,currentMonthYear,suggestedExpense,guideFocus,
  summary,
  budgetRows,
  budgetGroups,
  onUpdateBudgetPlan,
  onMovePartida,
  onDuplicatePartida,
  onChangePartidaGroup,
  onSelectPartidaToView,
}) => {
  const { t: uiText, tn: uiCount , formatMoney: formatCurrency,formatPercent,language } = useI18n();
  const compact=compactMessages(language);
  const copy=workspaceMessages(language);
  const catalogNames=useCatalogNames();
  const [activeTab, setActiveTab] = useState<'GASTO' | 'INGRESO'>('GASTO');
  const [typedQuery,setQuery]=useState<string|null>(null);
  const suggestion = suggestedExpense && activeTab==='GASTO' && !typedQuery
    ? budgetRows.find(row=>row.code===suggestedExpense&&row.type==='GASTO') : null;
  const query = typedQuery ?? (suggestion ? catalogNames.itemRef(suggestion.type,suggestion.code,suggestion.name) : '');
  const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase().trim();
  const search=normalize(query);
  const overBudget=budgetRows.filter(exceedsSpendingLimit);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const editSubmission = useAsyncForm();
  const [editError, setEditError] = useState('');
  const editButtons=useRef<Record<string,HTMLButtonElement|null>>({});
  const filterInput=useRef<HTMLInputElement>(null);
  React.useImperativeHandle(guideFocus,()=>({focus:()=>{
    const target=suggestedExpense && activeTab==='GASTO' ? editButtons.current['GASTO:'+suggestedExpense] : null;
    const field=target && !target.disabled ? target : filterInput.current;
    field?.scrollIntoView({block:'center'});
    field?.focus({preventScroll:true});
  }}),[suggestedExpense,activeTab]);
  const finishEdit=()=>{const key=editingKey;setEditingKey(null);setEditError('');editSubmission.clearError();requestAnimationFrame(()=>{if(key)editButtons.current[key]?.focus({preventScroll:true});});};

  // Moving out of package confirmation state
  const [movingPartida, setMovingPartida] = useState<BudgetPartida | null>(null);
  const [targetGroupCode, setTargetGroupCode] = useState<string>('');
  const moveSubmission = useAsyncForm();
  const catalogSubmission = useAsyncForm();
  const drag=useCatalogDrag(catalogReorderScope(data),onReorder,!!search||catalogSubmission.saving||moveSubmission.saving||editSubmission.saving);

  // Quick lookup of budget rows by key
  const rowMap = useMemo(() => {
    const map: Record<string, MonthlyBudgetRow> = {};
    budgetRows.forEach(r => {
      map[`${r.type}:${r.code}`] = r;
    });
    return map;
  }, [budgetRows]);

  // Filter groups by active tab
  const filteredGroups = useMemo(() => {
    return budgetGroups.filter(g => g.type === activeTab&&!g.deleted).map(g=>({...g,partidas:g.partidas.filter(p=>!p.deleted)}));
  }, [budgetGroups, activeTab]);
  const matchesGroup=(group:BudgetGroup)=>normalize(`${group.code} ${catalogNames.family(group)}`).includes(search);
  const matchesItem=(item:BudgetPartida)=>normalize(`${item.code} ${catalogNames.item(item)}`).includes(search)||editingKey===`${item.type}:${item.code}`;
  const visibleGroups=filteredGroups.filter(group=>matchesGroup(group)||group.partidas.some(matchesItem));

  // Toggle accordion group open/close
  const toggleGroup = (groupCode: string) => {
    setOpenGroups(prev => {
      // Default open if not touched yet
      const current = prev[groupCode] ?? true;
      return { ...prev, [groupCode]: !current };
    });
  };

  const isGroupOpen = (groupCode: string) => {
    return openGroups[groupCode] ?? true;
  };

  const handleExpandAll = (expand: boolean) => {
    const next: Record<string, boolean> = {};
    filteredGroups.forEach(g => {
      next[g.code] = expand;
    });
    setOpenGroups(previous=>({...previous,...next}));
  };

  const startEdit = (row: MonthlyBudgetRow) => {
    if(editSubmission.saving)return;
    setEditError('');editSubmission.clearError();
    setEditingKey(`${row.type}:${row.code}`);
    setEditValue((row.basePrevisto ?? row.previsto).toString());
  };

  const saveEdit = (row: MonthlyBudgetRow) => {
    try {
      const val = parsePlanningMoney(editValue) / 100;
      setEditError('');
      void editSubmission.submit(() => onUpdateBudgetPlan(row.code, row.type, val), finishEdit);
    } catch (error) { setEditError((error as Error).message); }
  };

  return (
    <div className="catalog-view space-y-4 pb-16 md:pb-6">
      {(editError || editSubmission.error) && <p role="alert">{storageOwnedText(editError || editSubmission.error,uiText)}</p>}
      {catalogSubmission.error && <p role="alert">{storageOwnedText(catalogSubmission.error,uiText)}</p>}
      {catalogSubmission.saving && <p role="status">{uiText("budgets.guardando_catalogo")}</p>}
      <div className="compact-budget-summary">
        <span>{uiText('budgets.balance_real_mes')} <strong>{formatCurrency(summary.balanceReal)}</strong></span>
        <span>{uiText('budgets.balance_previsto')} <strong>{formatCurrency(summary.balancePrevisto)}</strong></span>
        <span>{uiText('budgets.margen_resto_total')} <strong>{summary.gastosPrevistos>0?formatCurrency(summary.restoTotal):'—'}</strong></span>
        <span>{uiText('budgets.tasa_de_ahorro')} <strong>{formatPercent(summary.tasaAhorroReal)}</strong></span>
      </div>
      <div className="compact-heading">
        <div className="finance-actions" role="group" aria-label={uiText('catalog_manager.tipo_principal')}>
          <button type="button" aria-pressed={activeTab==='GASTO'} disabled={editSubmission.saving} onClick={()=>setActiveTab('GASTO')}>{uiText('planning.gastos')}</button>
          <button type="button" aria-pressed={activeTab==='INGRESO'} disabled={editSubmission.saving} onClick={()=>setActiveTab('INGRESO')}>{uiText('planning.ingresos')}</button>
        </div><div className="catalog-inline-actions"><Hint>{compact.budgets}</Hint><CatalogToolbar/></div>
      </div>
      {activeTab==='GASTO' && !summary.gastosPrevistos && <p className="text-xs text-[var(--muted)]">{budgetHelp[language].empty}</p>}
      {activeTab==='GASTO' && overBudget.length>0 && <details className="budget-alerts">
        <summary>{uiCount('overBudget',overBudget.length)}</summary>
        <ul>{overBudget.map(row=><li key={row.code}>
          <span>{catalogNames.itemRef(row.type,row.code,row.name)}</span>
          <span>{uiText('planning.gastos')} <strong>{formatCurrency(row.ejecutado)}</strong> · {uiText('budgets.previsto')} <strong>{formatCurrency(row.previsto)}</strong></span>
        </li>)}</ul>
      </details>}
      <div className="catalog-filter-bar">
        <div className="catalog-search"><Search size={16} aria-hidden="true"/><input ref={filterInput} type="search" aria-label={copy.filter} placeholder={copy.filter} value={query} disabled={editSubmission.saving} onChange={e=>{setQuery(e.target.value);handleExpandAll(true);}}/>{query&&<button type="button" aria-label={copy.clear} onClick={()=>setQuery('')}><X size={16}/></button>}</div>
        <div className="catalog-fold-controls"><button type="button" onClick={()=>handleExpandAll(true)}>{uiText('budgets.desplegar_todos')}</button><button type="button" onClick={()=>handleExpandAll(false)}>{uiText('budgets.contraer_todos')}</button></div>
      </div>
      {!visibleGroups.length&&<p role="status">{copy.noResults}</p>}
      <div className="compact-budget-columns" aria-hidden="true"><span>{compact.budget}</span><span>{uiText('budgets.previsto')}</span><span>{uiText(activeTab==='GASTO'?'planning.gastos':'planning.ingresos')}</span><span>{uiText('budgets.resto')}</span><span/></div>
      <div className="catalog-families">
      {visibleGroups.map(group=>{
        const isOpen=isGroupOpen(group.code),totals=group.partidas.reduce((sum,p)=>{const r=rowMap[`${p.type}:${p.code}`];return {planned:sum.planned+(r?.previsto??0),spent:sum.spent+(r?.ejecutado??0)};},{planned:0,spent:0});
        return <section key={group.code} data-group={group.code} className="compact-budget-family" {...drag.target(drag.sourceKind==='partida'?{kind:'partida',type:group.type,groupCode:group.code,label:group.name,disabled:!!group.archived}:{kind:'family',type:group.type,code:group.code,label:group.name})}>
          <div className="compact-budget-row compact-family-row">
            <div className="compact-row-name">{drag.handle({kind:'family',type:group.type,code:group.code,label:group.name})}<button type="button" aria-expanded={isOpen} aria-label={uiText('budgets.familia',{name:catalogNames.family(group)})} onClick={()=>toggleGroup(group.code)}>{isOpen?<ChevronDown size={15}/>:<ChevronUp size={15}/>}<span>{catalogNames.family(group)}{group.archived?uiText('catalog_manager.archivada'):''}</span></button></div>
            <strong className="compact-planned" data-column={uiText('budgets.previsto')}>{formatCurrency(totals.planned)}</strong><span className="compact-spent" data-column={uiText(activeTab==='GASTO'?'planning.gastos':'planning.ingresos')}>{formatCurrency(totals.spent)}</span><span className="compact-remaining" data-column={uiText('budgets.resto')}>{totals.planned>0?formatCurrency(totals.planned-totals.spent):'—'}</span><CatalogFamilyActions group={group}/>
          </div>
          {isOpen&&<div>{group.partidas.map((partida,index)=>{
            if(!matchesGroup(group)&&!matchesItem(partida))return null;
            const key=`${partida.type}:${partida.code}`,name=catalogNames.item(partida),row:MonthlyBudgetRow=rowMap[key]??{code:partida.code,groupName:partida.groupName,name,type:partida.type,previsto:0,ejecutado:0,resto:0,percent:0,status:'neutral',transactionCount:0};
            const editing=editingKey===key;
            return <div key={key} data-partida={key} className="compact-budget-row compact-partida-row" {...drag.target({kind:'partida',type:partida.type,groupCode:group.code,beforeCode:partida.code,label:partida.name,disabled:!!group.archived})}>
              <div className="compact-row-name">{drag.handle({kind:'partida',type:partida.type,code:partida.code,label:partida.name})}<button type="button" aria-label={uiText('budgets.ver_partida',{name})} onClick={()=>onSelectPartidaToView(partida,row)}><span>{name}{partida.archived?uiText('catalog_manager.archivada'):''}</span></button></div>
              <div className="compact-planned" data-column={uiText('budgets.previsto')}>{editing?<form className="compact-amount-editor" aria-busy={editSubmission.saving} onSubmit={e=>{e.preventDefault();saveEdit(row);}}><input autoFocus aria-label={`${uiText('budgets.previsto')}: ${name}`} inputMode="decimal" disabled={editSubmission.saving} value={editValue} onChange={e=>setEditValue(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'&&!editSubmission.saving){e.preventDefault();finishEdit();}}}/><button type="submit" disabled={editSubmission.saving} aria-label={compact.save}><Check size={16}/></button><button type="button" disabled={editSubmission.saving} aria-label={compact.cancel} onClick={finishEdit}><X size={16}/></button></form>:<button type="button" className="compact-amount" ref={node=>{editButtons.current[key]=node;}} disabled={!!group.archived||!!partida.archived||drag.saving||editSubmission.saving} aria-label={`${uiText('budgets.editar_importe_previsto')}: ${name}, ${formatCurrency(row.previsto)}`} onClick={()=>startEdit(row)}>{formatCurrency(row.previsto)}{row.arrastre?<span aria-label={uiText('budgets.effectiveWithCarry',{effective:formatCurrency(row.previsto),base:formatCurrency(row.basePrevisto),carry:formatCurrency(row.arrastre)})}> *</span>:null}</button>}</div>
              <span className="compact-spent" data-column={uiText(activeTab==='GASTO'?'planning.gastos':'planning.ingresos')} aria-label={`${uiText(activeTab==='GASTO'?'planning.gastos':'planning.ingresos')}: ${formatCurrency(row.ejecutado)}`}>{formatCurrency(row.ejecutado)}</span>
              <span data-column={uiText('budgets.resto')} className={`compact-remaining ${row.status==='exceeded'?'compact-negative':''}`}>{row.previsto>0?formatCurrency(row.resto):'—'}</span>
              <CatalogItemActions item={partida}>
                <button type="button" disabled={!!search||index===0||catalogSubmission.saving||drag.saving} onClick={()=>void catalogSubmission.submit(()=>onMovePartida(group.code,index,'UP'),()=>{})}>{uiText('budgets.subir_partida',{name})}</button>
                <button type="button" disabled={!!search||index===group.partidas.length-1||catalogSubmission.saving||drag.saving} onClick={()=>void catalogSubmission.submit(()=>onMovePartida(group.code,index,'DOWN'),()=>{})}>{uiText('budgets.bajar_partida',{name})}</button>
              </CatalogItemActions>
            </div>;
          })}<AddCatalogItem group={group}/></div>}
        </section>;
      })}
      </div>

      {!search&&drag.sourceKind!=='partida'&&<div className="catalog-drop-end" {...drag.target({kind:'family',type:activeTab,label:''})}>{uiText("budgets.final_de_las_familias")}</div>}
      {drag.feedback}
      {/* Confirmation Modal for Moving a Partida across packages */}
      {movingPartida && (
        <Overlay title={uiText("budgets.mover_partida")} onClose={() => moveSubmission.close(() => setMovingPartida(null))}>
          <form role="dialog" aria-modal="true" aria-label={uiText("budgets.mover_partida")} aria-busy={moveSubmission.saving}
            onSubmit={e => { e.preventDefault(); void moveSubmission.submit(() => budgetGroups.some(g => g.code === targetGroupCode && g.type === movingPartida.type)
              ? onChangePartidaGroup(movingPartida, targetGroupCode)
              : Promise.resolve({ ok: false, error: 'Elige una familia del mismo tipo. No se permite cambiar entre Ingresos y Gastos.' }), () => setMovingPartida(null)); }}
            className="bg-[#141926] border border-white/10 rounded-2xl max-w-sm w-full p-5 shadow-2xl text-xs space-y-3.5">
          <fieldset disabled={moveSubmission.saving} className="space-y-3.5">
            {moveSubmission.error && <p role="alert" className="text-rose-300">{storageOwnedText(moveSubmission.error,uiText)}</p>}
            <h3 className="text-sm font-bold text-white">{uiText("budgets.mover_partida_a_otro_paquete")}</h3>
            <p className="text-slate-300"><I18nText id="budgets.a_que_paquete_deseas_mover_la_partida" values={{ name: (<strong className="text-white">{catalogNames.item(movingPartida)}</strong>) }} /></p>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">{uiText("budgets.paquete_de_destino")}</label>
              <select
                aria-label={uiText("budgets.paquete_de_destino")}
                value={targetGroupCode}
                onChange={e => setTargetGroupCode(e.target.value)}
                className="w-full bg-[#0c0f17] border border-white/[0.08] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-sky-500 text-xs"
              >
                {sortByLabel(budgetGroups.filter(g => g.type === movingPartida.type&&!g.archived&&!g.deleted), catalogNames.family, language).map(g => (
                  <option key={g.code} value={g.code}>
                    {uiText('catalog.familyOption',{type:uiText(g.type==='INGRESO'?'movement_proposal.ingreso':'movement_proposal.gasto'),name:catalogNames.family(g)})}
                  </option>
                ))}
              </select>
            </div>

            <p>{uiText("budgets.solo_puedes_mover_la_partida_entre_familias_del_mismo")}</p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => moveSubmission.close(() => setMovingPartida(null))} disabled={moveSubmission.saving}
                className="px-3.5 py-2 rounded-xl text-slate-400 hover:text-white"
              >{uiText("catalog_manager.cancelar")}</button>
              <button
                type="submit" disabled={moveSubmission.saving}
                className="bg-white hover:bg-slate-100 text-slate-950 font-bold px-4 py-2 rounded-xl transition-all shadow cursor-pointer"
              >
                {moveSubmission.saving ? uiText("catalog_manager.guardando") : uiText("budgets.confirmar_traslado")}
              </button>
            </div>
          </fieldset>
          </form>
        </Overlay>
      )}
    </div>
  );
};

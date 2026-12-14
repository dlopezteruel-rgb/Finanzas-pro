import React, { useState, useMemo, useRef } from 'react';
import { Check, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { compactMessages } from '../i18n/compactMessages';
import { budgetHelp } from '../i18n/budgetHelp';
import { useCatalogNames } from '../i18n/catalogNames';
import { storageOwnedText } from '../i18n/storageMessages';
import { exceedsSpendingLimit } from '../utils/budgetAlerts';
import type { FinanceData } from '../utils/backup';
import { parsePlanningMoney, planningKey } from '../utils/planning';
import { useAsyncForm } from '../utils/useAsyncForm';
import type { SaveResult } from '../utils/saveResult';
import type { MonthlySummary, MonthlyBudgetRow, BudgetPartida, MovementType } from '../types/finance';
import { BudgetList } from './BudgetList';
import { useBudgetListState } from './BudgetWorkspace';

interface BudgetsViewProps {
  suggestedExpense?: string;
  guideFocus?: React.Ref<{focus:()=>void}>;
  data: FinanceData;
  summary: MonthlySummary;
  budgetRows: MonthlyBudgetRow[];
  onUpdateBudgetPlan: (code: string, type: MovementType, amount: number) => Promise<SaveResult>;
  onSelectPartidaToView: (partida: BudgetPartida, row: MonthlyBudgetRow) => void;
}

export const BudgetsView: React.FC<BudgetsViewProps> = ({
  data, suggestedExpense, guideFocus, summary, budgetRows, onUpdateBudgetPlan, onSelectPartidaToView,
}) => {
  const { t: uiText, tn: uiCount, formatMoney: formatCurrency, formatPercent, language } = useI18n();
  const compact = compactMessages(language);
  const catalogNames = useCatalogNames();
  const { type: activeTab, selected, filters } = useBudgetListState();
  const suggestion = suggestedExpense && activeTab === 'GASTO' && !filters[activeTab]
    ? budgetRows.find(row => row.code === suggestedExpense && row.type === 'GASTO') : null;
  const overBudget = budgetRows.filter(exceedsSpendingLimit);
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


  const rowMap = useMemo(() => new Map(budgetRows.map(row => [planningKey(row), row])), [budgetRows]);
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
      <div className="compact-budget-summary">
        <span>{uiText('budgets.balance_real_mes')} <strong>{formatCurrency(summary.balanceReal)}</strong></span>
        <span>{uiText('budgets.balance_previsto')} <strong>{formatCurrency(summary.balancePrevisto)}</strong></span>
        <span>{uiText('budgets.margen_resto_total')} <strong>{summary.gastosPrevistos>0?formatCurrency(summary.restoTotal):'—'}</strong></span>
        <span>{uiText('budgets.tasa_de_ahorro')} <strong>{formatPercent(summary.tasaAhorroReal)}</strong></span>
      </div>
      {selected === 'catalog' && <BudgetList data={data} amounts={rowMap} busy={editSubmission.saving} hint={compact.budgets}
        filterInput={filterInput} editingKey={editingKey}
        suggestion={suggestion ? catalogNames.itemRef(suggestion.type,suggestion.code,suggestion.name) : undefined}
        itemName={catalogNames.item}
        groupValues={items => {
          let planned = 0, spent = 0;
          for (const item of items) {
            const row = rowMap.get(planningKey(item));
            planned += row?.previsto ?? 0;
            spent += row?.ejecutado ?? 0;
          }
          return { planned: formatCurrency(planned), spent: formatCurrency(spent), remaining: planned > 0 ? formatCurrency(planned - spent) : '—',
            negative: activeTab === 'GASTO' && planned > 0 && Math.round(spent * 100) > Math.round(planned * 100) };
        }}
        itemValues={(partida, locked) => {
          const key = planningKey(partida), name = catalogNames.item(partida);
          const row: MonthlyBudgetRow = rowMap.get(key) ?? {
            code: partida.code, groupName: partida.groupName, name, type: partida.type,
            previsto: 0, ejecutado: 0, resto: 0, percent: 0, status: 'neutral', transactionCount: 0,
          };
          const editing = editingKey === key;
          return {
            detailLabel: uiText('budgets.ver_partida', {name}),
            onDetail: () => onSelectPartidaToView(partida,row),
            planned: editing?<form className="compact-amount-editor" aria-busy={editSubmission.saving} onSubmit={e=>{e.preventDefault();saveEdit(row);}}><input autoFocus aria-label={`${uiText('budgets.previsto')}: ${name}`} inputMode="decimal" disabled={editSubmission.saving} value={editValue} onChange={e=>setEditValue(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'&&!editSubmission.saving){e.preventDefault();finishEdit();}}}/><button type="submit" disabled={editSubmission.saving} aria-label={compact.save}><Check size={16}/></button><button type="button" disabled={editSubmission.saving} aria-label={compact.cancel} onClick={finishEdit}><X size={16}/></button></form>:<button type="button" className="compact-amount" ref={node=>{editButtons.current[key]=node;}} disabled={locked} aria-label={`${uiText('budgets.editar_importe_previsto')}: ${name}, ${formatCurrency(row.previsto)}`} onClick={()=>startEdit(row)}>{formatCurrency(row.previsto)}{row.arrastre?<span aria-label={uiText('budgets.effectiveWithCarry',{effective:formatCurrency(row.previsto),base:formatCurrency(row.basePrevisto),carry:formatCurrency(row.arrastre)})}> *</span>:null}</button>,
            spent: formatCurrency(row.ejecutado),
            remaining: row.previsto > 0 ? formatCurrency(row.resto) : '—',
            negative: row.status === 'exceeded',
          };
        }}>
      {activeTab==='GASTO' && !summary.gastosPrevistos && <p className="text-xs text-[var(--muted)]">{budgetHelp[language].empty}</p>}
      {activeTab==='GASTO' && overBudget.length>0 && <details className="budget-alerts">
        <summary>{uiCount('overBudget',overBudget.length)}</summary>
        <ul>{overBudget.map(row=><li key={row.code}>
          <span>{catalogNames.itemRef(row.type,row.code,row.name)}</span>
          <span>{uiText('planning.gastos')} <strong>{formatCurrency(row.ejecutado)}</strong> · {uiText('budgets.previsto')} <strong>{formatCurrency(row.previsto)}</strong></span>
        </li>)}</ul>
      </details>}
      </BudgetList>}
    </div>
  );
};

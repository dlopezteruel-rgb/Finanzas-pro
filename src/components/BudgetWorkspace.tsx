import { useI18n } from "../i18n";
import {preloadIntentProps,type FeatureIntent} from '../app/intentPreload';
import React, { useContext, useLayoutEffect, useRef, useState } from 'react';
import type {MovementType} from '../types/finance';
import type {ReorderCallback} from '../utils/catalogReorder';
import type {SaveResult} from '../utils/saveResult';
import { manualOrder, type BudgetOrder } from '../utils/budgetSort';
import {compactMessages} from '../i18n/compactMessages';

type BudgetTab = 'planning' | 'catalog';
interface ListActions {
  onReorder: ReorderCallback;
  onMovePartida: (group: string, itemCode: string, direction: 'UP' | 'DOWN') => Promise<SaveResult>;
}
interface ListState extends ListActions {
  order: BudgetOrder;
  setOrder: (order: BudgetOrder) => void;
  selected: BudgetTab;
  type: MovementType;
  setType: (type: MovementType) => void;
  expanded: Record<string,boolean>;
  setExpanded: React.Dispatch<React.SetStateAction<Record<string,boolean>>>;
  filters: Partial<Record<MovementType,string>>;
  setFilters: React.Dispatch<React.SetStateAction<Partial<Record<MovementType,string>>>>;
}
const ListContext = React.createContext<ListState | null>(null);
export function useBudgetListState() {
  const state = useContext(ListContext);
  if (!state) throw new Error('BudgetWorkspace');
  return state;
}
const tabs = [
  { id: 'catalog', label: 'budget_workspace.catalogTab', accessibleLabel: 'budget_workspace.catalogo_y_detalle_de_partidas' },
  { id: 'planning', label: 'budget_workspace.planningTab', accessibleLabel: 'planning.planificacion_financiera' },
] as const;

/** Panels stay mounted while changing tabs. Selection and scroll never change finance data. */
export function BudgetWorkspace({ planning, catalog, navigate, locked,onFeatureIntent,onSelected,selected,onReorder,onMovePartida }: ListActions & {
  selected: BudgetTab;
  onSelected: (tab:BudgetTab)=>void;
  onFeatureIntent?:FeatureIntent;
  planning: React.ReactNode;
  catalog: React.ReactNode;
  navigate: (action: () => void) => void;
  locked: boolean;
}) {
  const { t: uiText,language } = useI18n(),m=compactMessages(language);
  const [type,setType] = useState<MovementType>('GASTO');
  const [order,setOrder] = useState<BudgetOrder>(manualOrder);
  const [expanded,setExpanded] = useState<ListState['expanded']>({});
  const [filters,setFilters] = useState<ListState['filters']>({});
  const buttons = useRef<Partial<Record<BudgetTab, HTMLButtonElement | null>>>({});
  const scroll = useRef<Record<BudgetTab, number>>({ planning: 0, catalog: 0 });
  const changed = useRef(false);
  const select = (next: BudgetTab) => {
    if(next==='catalog')onFeatureIntent?.('catalog','use');
    if (next === selected || locked) return;
    navigate(() => {
      scroll.current[selected] = window.scrollY;
      changed.current = true;
      onSelected(next);
    });
  };
  useLayoutEffect(() => {
    if (!changed.current) return;
    changed.current = false;
    buttons.current[selected]?.focus({ preventScroll: true });
    window.scrollTo({ top: scroll.current[selected], behavior: 'instant' });
  }, [selected]);
  return <section className="budget-workspace space-y-4 pb-20 md:pb-6" aria-label={uiText("budget_workspace.presupuestos")}>
    <h1 className="text-xl font-bold">{uiText("budget_workspace.presupuestos")}</h1>
    <div role="tablist" aria-label={uiText("budget_workspace.secciones_de_presupuestos")} className="budget-tabs">
      {tabs.map((tab, index) => <button {...preloadIntentProps(onFeatureIntent,tab.id==='catalog'?'catalog':undefined)} key={tab.id} type="button" role="tab" id={`budget-tab-${tab.id}`}
        ref={node => { buttons.current[tab.id] = node; }}
        aria-label={uiText(tab.accessibleLabel)} aria-selected={selected === tab.id} aria-controls={`budget-panel-${tab.id}`}
        tabIndex={selected === tab.id ? 0 : -1} disabled={locked} onClick={() => select(tab.id)}
        onKeyDown={event => {
          // Manual activation: arrow keys move focus; Enter/Space invokes the guarded change.
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
            : event.key === 'ArrowRight' ? (index + 1) % tabs.length
            : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : null;
          if (next !== null) { event.preventDefault(); buttons.current[tabs[next].id]?.focus({ preventScroll: true }); }
        }}>{tab.id==='catalog'?m.budget:m.planning}</button>)}
    </div>
    <ListContext.Provider value={{selected,type,setType,order,setOrder,expanded,setExpanded,filters,setFilters,onReorder,onMovePartida}}>
      <div id="budget-panel-planning" role="tabpanel" aria-labelledby="budget-tab-planning" tabIndex={0} hidden={selected !== 'planning'}>{planning}</div>
      <div id="budget-panel-catalog" role="tabpanel" aria-labelledby="budget-tab-catalog" tabIndex={0} hidden={selected !== 'catalog'}>
        {catalog}
      </div>
    </ListContext.Provider>
  </section>;
}

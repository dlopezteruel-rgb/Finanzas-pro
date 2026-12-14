import React, { useId } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, Folders, List, RotateCcw } from 'lucide-react';
import { useI18n } from '../i18n';
import { budgetSortMessages } from '../i18n/budgetSortMessages';
import { budgetColumns, changeMode, chooseColumn, manualOrder, type BudgetOrder } from '../utils/budgetSort';
import { useBudgetListState } from './BudgetWorkspace';

export function BudgetModes({ disabled }: { disabled: boolean }) {
  const { language } = useI18n();
  const copy = budgetSortMessages(language);
  const { order, setOrder } = useBudgetListState();
  return <div className="budget-view-tools">
    <div className="budget-mode" role="group" aria-label={copy.mode}>
      <button type="button" disabled={disabled} aria-pressed={order.mode === 'groups'} onClick={() => setOrder(changeMode(order, 'groups'))}>
        <Folders size={15} aria-hidden="true"/>{copy.groups}
      </button>
      <button type="button" disabled={disabled} aria-pressed={order.mode === 'list'} onClick={() => setOrder(changeMode(order, 'list'))}>
        <List size={15} aria-hidden="true"/>{copy.list}
      </button>
    </div>
    {order.column === 'manual'
      ? <span className="budget-original-order">{copy.manual}</span>
      : <button type="button" className="budget-restore" title={copy.restore} disabled={disabled}
          onClick={() => setOrder(manualOrder)}>
          <RotateCcw size={16} aria-hidden="true"/>{copy.clearSort}
        </button>}
  </div>;
}

export function budgetColumnLabels(copy: ReturnType<typeof budgetSortMessages>, income: boolean) {
  return { name: copy.item, planned: copy.planned, spent: income ? copy.received : copy.spent,
    remaining: income ? copy.pending : copy.remaining };
}

export function BudgetSortControls({ disabled }: { disabled: boolean }) {
  const { language } = useI18n();
  const { order, setOrder, type, selected } = useBudgetListState();
  const copy = budgetSortMessages(language);
  const labels = budgetColumnLabels(copy, type === 'INGRESO');
  const statusId = useId();
  const manual = order.column === 'manual';
  const ascending = !manual && order.direction === 'asc';
  const Direction = ascending ? ArrowUp : ArrowDown;
  const direction = manual ? copy.manual : order.column === 'name'
    ? (ascending ? copy.az : copy.za) : (ascending ? copy.smallest : copy.largest);
  const current = manual ? copy.manual : labels[order.column] + ', ' + direction;
  const choose = (column: BudgetOrder['column']) => setOrder(chooseColumn(order, column));
  return <>
    <span id={statusId} className="sr-only" aria-live="polite" aria-atomic="true">{copy[order.mode]} · {current}</span>
    <div className="budget-mobile-sort">
      <label>{copy.sortBy}
        <span className="budget-sort-select">
          <select aria-label={copy.sortBy} disabled={disabled} value={order.column}
            onChange={event => choose(event.target.value as BudgetOrder['column'])}>
            <option value="manual">{copy.manual}</option>
            {budgetColumns.map(column => <option value={column} key={column}>{labels[column]}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true"/>
        </span>
      </label>
      {!manual && <button className="budget-sort-flip" type="button" disabled={disabled}
        aria-label={direction + '. ' + copy.invert} onClick={() => choose(order.column)}>
        <Direction size={16} aria-hidden="true"/>{direction}
      </button>}
    </div>
    <div className="compact-budget-columns" role="group" aria-label={copy.sortBy}>
      {budgetColumns.map(column => {
        const active = order.column === column;
        const Icon = active ? Direction : ArrowUpDown;
        return <button key={column} type="button" data-sort={column} disabled={disabled}
          aria-label={copy.sortBy + ' ' + labels[column]} aria-pressed={active}
          aria-describedby={active ? statusId : undefined} onClick={() => choose(column)}>
          <span className={selected === 'planning' && column === 'planned' ? 'planning-base-label' : undefined}>{labels[column]}</span>
          <Icon size={14} aria-hidden="true"/>
        </button>;
      })}
    </div>
  </>;
}

import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, Search, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useCatalogNames } from '../i18n/catalogNames';
import { budgetSortMessages } from '../i18n/budgetSortMessages';
import { budgetProjection, changeMode, type SavedAmounts, type BudgetEntry } from '../utils/budgetSort';
import { BudgetModes, BudgetSortControls, budgetColumnLabels } from './BudgetSortControls';
import { storageOwnedText } from '../i18n/storageMessages';
import { workspaceMessages } from '../i18n/workspaceMessages';
import type { BudgetGroup, BudgetPartida, MovementType } from '../types/finance';
import type { FinanceData } from '../utils/backup';
import { catalogReorderScope } from '../utils/catalogReorder';
import { planningKey } from '../utils/planning';
import { useAsyncForm } from '../utils/useAsyncForm';
import { useBudgetListState } from './BudgetWorkspace';
import { AddCatalogItem, CatalogFamilyActions, CatalogItemActions, CatalogToolbar } from './CatalogEditing';
import { Hint } from './ContextHelp';
import { useCatalogDrag } from './useCatalogDrag';

interface Values {
  planned: React.ReactNode;
  spent: string;
  remaining: string;
  negative?: boolean;
  extra?: React.ReactNode;
}
interface ItemValues extends Values {
  detailLabel: string;
  onDetail: () => void;
}
interface Props {
  data: FinanceData;
  amounts: SavedAmounts;
  busy?: boolean;
  hint: string;
  filterInput?: React.Ref<HTMLInputElement>;
  suggestion?: string;
  editingKey?: string | null;
  historical?: BudgetPartida[];
  itemName: (item: BudgetPartida) => string;
  groupValues: (items: BudgetPartida[], open: boolean) => Values;
  itemValues: (item: BudgetPartida, locked: boolean, archived: boolean) => ItemValues;
  hasErrors?: (type: MovementType) => boolean;
  children?: React.ReactNode;
  wrapList?: (list: React.ReactNode) => React.ReactNode;
}

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
const types = ['GASTO', 'INGRESO'] as const;

// Both editors use the stored sequence, including empty groups. Filtering never
// changes the complete group used to calculate totals or the destination codes.
export function BudgetList({ data, amounts, busy, hint, filterInput, suggestion, editingKey, historical = [],
  itemName, groupValues, itemValues, hasErrors, children, wrapList }: Props) {
  const { t, language } = useI18n();
  const copy = workspaceMessages(language), sortCopy = budgetSortMessages(language);
  const names = useCatalogNames();
  const { selected, order, setOrder, type, setType, expanded, setExpanded, filters, setFilters, onReorder, onMovePartida } = useBudgetListState();
  const planning = selected === 'planning';
  const id = useId();
  const typeLabel = (value: MovementType) => t(value === 'GASTO' ? 'planning.gastos' : 'planning.ingresos');
  const query = filters[type] ?? suggestion ?? '';
  const search = normalize(query);
  const submission = useAsyncForm();
  const manual = order.column === 'manual';
  const flat = order.mode === 'list';
  const labels = budgetColumnLabels(sortCopy, type === 'INGRESO');
  const blocked = !manual || !!search || !!busy || submission.saving;
  const drag = useCatalogDrag(catalogReorderScope(data), onReorder, blocked);
  const controlsBusy = !!drag.sourceKind || drag.saving || submission.saving;
  // A debounced save can finish while the input is still focused. Keep its old
  // position until blur, including when a subitem changes the parent amount.
  const [focusedAmounts, setFocusedAmounts] = useState<SavedAmounts | null>(null);
  const groups = data.budgetGroups.filter(g => g.type === type && !g.deleted)
    .map(g => ({ ...g, partidas: g.partidas.filter(p => !p.deleted) }));
  const outside = historical.filter(item => item.type === type);
  if (outside.length) groups.push({ type, name: t('chart.row.outsideCatalog'), code: '', partidas: outside });
  const groupName = (group: BudgetGroup) => group.code ? names.family(group) : group.name;
  const matchesGroup = (group: BudgetGroup) => normalize(group.code + ' ' + groupName(group)).includes(search);
  const matchesItem = (item: BudgetPartida) => normalize(item.code + ' ' + itemName(item)).includes(search) || editingKey === planningKey(item);
  const projection = budgetProjection(groups, focusedAmounts ?? amounts, order, language, groupName, itemName);
  const visible = projection.families.filter(({ group }) => matchesGroup(group) || group.partidas.some(matchesItem));
  const flatItems = flat ? projection.entries.filter(({ group, item }) => matchesGroup(group) || matchesItem(item)) : [];
  const hasResults = flat ? flatItems.length > 0 : visible.length > 0;
  const total = hasResults && !search ? groupValues(projection.entries.map(entry => entry.item), true) : null;
  const groupKey = (group: BudgetGroup) => type + ':' + group.code;
  const expandAll = (open: boolean) => setExpanded(prev => ({
    ...prev, ...Object.fromEntries(groups.map(group => [groupKey(group), open])),
  }));
  const filter = (value: string) => {
    setFilters(prev => ({ ...prev, [type]: value }));
    if (value && !flat) expandAll(true);
  };

  // Reveal a newly created item even when the target group was collapsed.
  const previous = useRef(data.budgetGroups);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = data.budgetGroups;
    if (before === data.budgetGroups) return;
    const known = new Set(before.flatMap(group => group.partidas.map(planningKey)));
    const newGroup = groups.find(group => group.code && !before.some(g => g.code === group.code && g.type === type));
    const owner = groups.find(group => group.code && group.partidas.some(p => !known.has(planningKey(p))));
    const item = owner?.partidas.find(p => !known.has(planningKey(p)));
    const group = owner ?? newGroup;
    if (!group) return;
    if (flat && newGroup && !item) setOrder(changeMode(order, 'groups'));
    setFilters(prev => ({ ...prev, [type]: '' }));
    setExpanded(prev => ({ ...prev, [groupKey(group)]: true }));
    const frame = requestAnimationFrame(() => {
      const row = Array.from(list.current?.querySelectorAll<HTMLElement>('[data-partida],[data-group]') ?? [])
        .find(node => item ? node.dataset.partida === planningKey(item) : node.dataset.group === group.code);
      row?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [data.budgetGroups]);

  const cells = (values: Values, family: boolean) => <>
    <div className="compact-planned" data-column={labels.planned}>{family ? <strong>{values.planned}</strong> : values.planned}</div>
    <span className="compact-spent" data-column={labels.spent} aria-label={labels.spent + ': ' + values.spent}>{values.spent}</span>
    <span className={values.negative ? 'compact-remaining compact-negative' : 'compact-remaining'} data-column={labels.remaining}>{values.remaining}</span>
  </>;

  const renderItem = ({ item, group, name }: BudgetEntry, index: number) => {
    const key = planningKey(item);
    const archived = !!group.archived || !!item.archived;
    const row = itemValues(item, archived || drag.saving || !!busy, archived);
    const move = (direction: 'UP' | 'DOWN') => submission.submit(() => onMovePartida(group.code, item.code, direction), () => {});
    const draggable = !!group.code && manual;
    const body = <div key={key} data-partida={key} className="compact-budget-row compact-partida-row"
      {...(draggable && drag.target({ kind: 'partida', type, groupCode: group.code, disabled: !!group.archived, beforeCode: item.code, label: item.name }))}>
      <div className="compact-row-name">
        {draggable && drag.handle({ kind: 'partida', type, code: item.code, label: item.name })}
        {flat && order.column !== 'name' && <span className="budget-rank" aria-hidden="true">{index + 1}</span>}
        <button type="button" aria-label={row.detailLabel} onClick={row.onDetail}>
          <span>{name}{archived && t('catalog_manager.archivada')}
            {flat && <small className="budget-parent">{groupName(group)}</small>}
          </span>
        </button>
      </div>
      {cells(row, false)}
      {group.code && <CatalogItemActions item={item}>
        {manual && <button type="button" disabled={blocked || drag.saving || index === 0} onClick={() => void move('UP')}>{t('budgets.subir_partida', { name })}</button>}
        {manual && <button type="button" disabled={blocked || drag.saving || index === group.partidas.length - 1} onClick={() => void move('DOWN')}>{t('budgets.bajar_partida', { name })}</button>}
      </CatalogItemActions>}
    </div>;
    return planning ? <div key={key} className="planning-row">{body}{row.extra}</div> : body;
  };

  const content = <>
    <div className="catalog-filter-bar">
      <div className="catalog-search" data-short-filter={sortCopy.filter}>
        <Search size={16} aria-hidden="true"/>
        <input ref={filterInput} type="search" aria-label={copy.filter} placeholder={copy.filter} value={query} disabled={busy} onChange={e => filter(e.target.value)}/>
        {query && <button type="button" aria-label={copy.clear} onClick={() => filter('')}><X size={16}/></button>}
      </div>
      {!flat && <div className="catalog-fold-controls" role="group" aria-label={t('planning_section.plegado_de', { title: typeLabel(type) })}>
        <button type="button" title={t('budgets.desplegar_todos')} aria-label={t('budgets.desplegar_todos')} onClick={() => expandAll(true)}>
          <ChevronsUpDown size={16} aria-hidden="true"/><span>{t('budgets.desplegar_todos')}</span>
        </button>
        <button type="button" title={t('budgets.contraer_todos')} aria-label={t('budgets.contraer_todos')} onClick={() => expandAll(false)}>
          <ChevronsDownUp size={16} aria-hidden="true"/><span>{t('budgets.contraer_todos')}</span>
        </button>
      </div>}
    </div>
    {submission.error && <p role="alert">{storageOwnedText(submission.error, t)}</p>}
    {submission.saving && <p role="status">{t('budgets.guardando_catalogo')}</p>}
    {!hasResults && <p role="status">{copy.noResults}</p>}
    <BudgetSortControls disabled={controlsBusy}/>
    <div className={flat ? 'budget-flat' : 'catalog-families'} ref={list}
      onFocusCapture={event => {
        if (planning && !manual && event.target instanceof HTMLInputElement) setFocusedAmounts(amounts);
      }}
      onBlurCapture={event => {
        if (event.target instanceof HTMLInputElement) setFocusedAmounts(null);
      }}>
      {flat ? flatItems.map(renderItem) : visible.map(({group, entries, name}) => {
        const key = groupKey(group), open = expanded[key] ?? true;
        const values = groupValues(group.partidas, open);
        const family = { kind: 'family', type, code: group.code, label: group.name } as const;
        const destination = { kind: 'partida', type, groupCode: group.code, disabled: !!group.archived } as const;
        const target = drag.sourceKind === 'partida' ? { ...destination, label: group.name } : family;
        return <section key={key} data-group={group.code} className={planning ? 'compact-budget-family planning-family' : 'compact-budget-family'}
          {...(group.code && manual && drag.target(target))}>
          <div className="compact-budget-row compact-family-row">
            <div className="compact-row-name">
              {group.code && manual && drag.handle(family)}
              <button type="button" aria-expanded={open} aria-label={group.code ? t('budgets.familia', { name }) : name}
                onClick={() => setExpanded(prev => ({ ...prev, [key]: !open }))}>
                {open ? <ChevronDown size={15}/> : <ChevronUp size={15}/>}<span>{name}{group.archived && t('catalog_manager.archivada')}</span>
              </button>
            </div>
            {cells(values, true)}
            {group.code && <CatalogFamilyActions group={group} allowReorder={manual && !search}/>}
          </div>
          {values.extra}
          {open && <div className={planning ? 'planning-family-content' : undefined}>
            {entries.map((entry, index) => matchesGroup(group) || matchesItem(entry.item) ? renderItem(entry, index) : null)}
            {group.code && <AddCatalogItem group={group}/>}
          </div>}
        </section>;
      })}
    </div>
    {total && <div className="compact-budget-row budget-month-total">
      <div className="compact-row-name">{sortCopy.total}</div>
      {cells(total, true)}
    </div>}
    {manual && !search && drag.sourceKind !== 'partida' && <div className="catalog-drop-end" {...drag.target({ kind: 'family', type, label: '' })}>{t('budgets.final_de_las_familias')}</div>}
    {drag.feedback}
  </>;

  return <div className="budget-list" data-mode={order.mode} data-order={order.column}>
    <div className="compact-heading">
      <div className="finance-actions" role={planning ? 'tablist' : 'group'} aria-label={t(planning ? 'planning.areas_de_planificacion' : 'catalog_manager.tipo_principal')}>
        {types.map((value, index) => <button key={value} type="button" id={id + value}
          role={planning ? 'tab' : undefined} aria-selected={planning ? type === value : undefined}
          aria-pressed={planning ? undefined : type === value} aria-controls={planning ? id : undefined}
          tabIndex={planning && type !== value ? -1 : 0} disabled={busy} onClick={() => setType(value)}
          onKeyDown={event => {
            if (!planning) return;
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : ['ArrowLeft','ArrowRight'].includes(event.key) ? 1 - index : null;
            if (next !== null) { event.preventDefault(); document.getElementById(id + types[next])?.focus(); }
          }}>{typeLabel(value)}{hasErrors?.(value) && t('planning.revisar_importes')}</button>)}
      </div>
      <BudgetModes disabled={controlsBusy}/>
      <div className="catalog-inline-actions"><Hint>{hint}</Hint><CatalogToolbar type={type}/></div>
    </div>
    {children}
    {planning ? <div role="tabpanel" id={id} aria-labelledby={id + type}>{wrapList ? wrapList(content) : content}</div> : content}
  </div>;
}

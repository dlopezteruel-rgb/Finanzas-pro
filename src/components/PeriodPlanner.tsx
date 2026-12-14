import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsDownUp,
  ChevronsUpDown, CloudUpload, CopyPlus, LockKeyhole, Search } from 'lucide-react';
import { useI18n } from '../i18n';
import { useCatalogNames } from '../i18n/catalogNames';
import { budgetSortMessages } from '../i18n/budgetSortMessages';
import { personalMessages } from '../i18n/personalMessages';
import { periodMessages } from '../i18n/periodMessages';
import { storageOwnedText } from '../i18n/storageMessages';
import type { BudgetPartida, MovementType } from '../types/finance';
import { planningKey, planCents, planningMoneyInput } from '../utils/planning';
import { periodMonths } from '../utils/periodPlanning';
import { carryLines } from '../utils/planningBasis';
import { SafeDialog } from './SafeDialog';
import { useBudgetListState } from './BudgetWorkspace';
import { cellKey, readAmount, usePeriodEdits, type PeriodStore } from './usePeriodEdits';
import '../styles/periodPlanner.css';

type Amount = number | null;
const sum = (values: Amount[]): Amount => {
  let total = 0;
  for (const value of values) {
    if (value == null || !Number.isSafeInteger(total + value)) return null;
    total += value;
  }
  return total;
};
const types: MovementType[] = ['GASTO', 'INGRESO'];
const normalized = (name:string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

export function PeriodPlanner(props: PeriodStore & {onClose: () => void}) {
  const { data, month, onClose } = props;
  const { t, language, formatCents, formatMonth } = useI18n();
  const names = useCatalogNames();
  const m = personalMessages(language), p = periodMessages(language);
  const { type, setType, selected, expanded, setExpanded } = useBudgetListState();
  const { drafts, edit, persist, saving, error, dirty, invalid, restore } = usePeriodEdits(props);
  const [first, setFirst] = useState(month);
  const [count, setCount] = useState(month > '9999-10' ? 1 : 3);
  const [rangeError, setRangeError] = useState(false);
  const [search, setSearch] = useState('');
  const [fill, setFill] = useState<BudgetPartida | null>(null);
  const [amount, setAmount] = useState('');
  const [replace, setReplace] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({left:false, right:false});
  const months = useMemo(() => periodMonths(first, count), [first, count]);
  const labels = months.map(key => formatMonth(key,true));
  const range = count > 1 ? labels[0] + ' – ' + labels[count-1] : labels[0];
  const money = (value: Amount) => value === null ? '—' : formatCents(value);
  const inputValue = (cents: number) => language === 'en' ? planningMoneyInput(cents) : planningMoneyInput(cents).replace('.', ',');
  const label = (value:MovementType) => t(value === 'GASTO' ? 'planning.gastos' : 'planning.ingresos');

  const measure = () => {
    const node = grid.current;
    if (!node) return;
    const left = node.scrollLeft > 1, right = node.scrollWidth - node.clientWidth - node.scrollLeft > 1;
    setScroll(prev => prev.left === left && prev.right === right ? prev : {left,right});
  };
  useLayoutEffect(() => {
    if (matchMedia('(max-width: 650px)').matches) {
      heading.current?.scrollIntoView({block:'start', behavior:'instant'});
    }
  }, []);
  useLayoutEffect(() => {
    const node = grid.current;
    if (!node || selected !== 'planning') return;
    node.scrollLeft = 0;
    node.scrollTop = 0;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    return () => observer.disconnect();
  }, [months, type, selected]);
  const move = (dir:number) => {
    const node = grid.current;
    if (!node) return;
    const cell = node.querySelector('thead th:nth-child(2)');
    const name = node.querySelector('thead th');
    if (!cell || !name) return;
    const width = cell.getBoundingClientRect().width;
    node.scrollBy({left:dir * width * Math.max(1, Math.floor((node.clientWidth-name.clientWidth)/width)),
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  };
  const changeRange = async (start:string, length:number) => {
    if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(start)) return;
    try { periodMonths(start,length); } catch { setRangeError(true); return; }
    if (dirty && !await persist()) return;
    setRangeError(false);
    setFirst(start);
    setCount(length);
  };

  const bases = useMemo(() => {
    const values = new Map<string, number>();
    for (const line of data.budgetPlans) if (months.includes(line.monthYear)) {
      values.set(cellKey(line.monthYear,planningKey(line)), planCents(line.plannedAmount));
    }
    const locked = new Set((data.budgetSubitems?.months ?? []).map(line => cellKey(line.monthYear,planningKey(line))));
    const savings = months.map(key => data.planningMonths?.find(line => line.monthYear === key)?.savingsCents ?? 0);
    return {values, locked, savings, carry:months.some(key => carryLines(data,key).length > 0)};
  }, [data, months]);
  const value = (id:string): Amount => {
    const draft = drafts.get(id);
    return draft ? draft.cents : bases.values.get(id) ?? 0;
  };
  const row = (item:BudgetPartida) => months.map(key => value(cellKey(key,planningKey(item))));
  // Include all saved bases in period totals, even when filtering or hiding a group.
  const keys = new Set([...bases.values.keys(), ...drafts.keys()]);
  const monthly = new Map<string,Amount>();
  for (const id of keys) {
    const bucket = id.slice(0,id.indexOf(':'));
    const previous = monthly.get(bucket);
    monthly.set(bucket, sum([previous === undefined ? 0 : previous, value(id)]));
  }
  const totals = (kind:MovementType) => months.map(key => {
    const total = monthly.get(cellKey(key,kind));
    return total === undefined ? 0 : total;
  });
  const expenses = totals('GASTO'), incomes = totals('INGRESO');
  const income = sum(incomes), expense = sum(expenses), savings = sum(bases.savings);
  const margin = income == null || expense == null || savings == null ? null : sum([income,-expense,-savings]);
  const current = type === 'GASTO' ? expenses : incomes;
  const maximum = Math.max(0, ...current.map(v => v ?? 0));
  const query = normalized(search.trim());
  const groups = data.budgetGroups.filter(g => !g.deleted && g.type === type).map(group => {
    const title = names.family(group);
    const items = group.partidas.filter(item => !item.deleted &&
      (!query || normalized([title, names.item(item), item.code].join(' ')).includes(query)));
    return {group, title, items, key:planningKey(group)};
  }).filter(g => g.items.length);
  const fold = (open:boolean) => setExpanded(prev => ({...prev,...Object.fromEntries(groups.map(g => [g.key,open]))}));
  const status = error ? 'error' : invalid ? 'invalid' : dirty || saving ? 'saving' : 'saved';
  const startFill = async (item:BudgetPartida) => {
    if (dirty && !await persist()) return;
    setAmount(inputValue(row(item).find(v => v && v > 0) ?? 0));
    setReplace(false);
    setFill(item);
  };
  const cents = readAmount(amount);
  const targets = fill ? months.filter(key => {
    const id = cellKey(key,planningKey(fill)), existing = value(id);
    return !bases.locked.has(id) && (replace || !existing) && existing !== cents;
  }) : [];
  const submitFill = () => {
    if (!fill || !targets.length || cents == null || saving) return;
    edit(fill, targets, amount);
    setFill(null);
    void persist();
  };

  return <section className="period-planner" aria-label={p.open} data-wide={count >= 10}>
    <div className="period-header" ref={heading}>
      <div className="period-heading">
        <h2><CalendarRange size={18}/>{p.open}</h2>
        <span className="planning-save-state" role="status" title={m.auto} data-save-state={status}>
          {status === 'saved' ? <Check size={14}/> : <CloudUpload size={14}/>}
          {error ? m.saveError : invalid ? m.invalid : dirty || saving ? m.saving : m.saved}
        </span>
        <button type="button" className="period-close" onClick={async()=>{if(await persist()) onClose();}}>
          <ArrowLeft size={15}/>{p.back}
        </button>
      </div>
      <div className="period-range">
        <label>{p.first}<input type="month" min="0001-01" max="9999-12" aria-label={p.first} value={first}
          onChange={e=>void changeRange(e.target.value,count)}/></label>
        <div className="period-presets">
          {([2,3,12] as const).map(n => <button key={n} type="button" aria-pressed={count === n}
            onClick={()=>void changeRange(first,n)}>{n === 2 ? p.two : n === 3 ? p.three : p.year}</button>)}
        </div>
        <select aria-label={p.count} value={count} onChange={e=>void changeRange(first,Number(e.target.value))}>
          {Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1} {i ? p.months : p.month}</option>)}
        </select>
        <strong className="period-dates">{range}</strong>
      </div>
      {rangeError && <p role="alert">{p.rangeError}</p>}
      <dl className="period-summary">
        <div><dt>{t('planning.metric.income')}</dt><dd>{money(income)}</dd></div>
        <div><dt>{t('planning.metric.expenses')}</dt><dd>{money(expense)}</dd></div>
        <div><dt>{t('planning.metric.savings')}</dt><dd>{money(savings)}</dd></div>
        <div><dt>{t('planning.metric.margin')}</dt><dd className={margin != null && margin < 0 ? 'period-negative' : ''}>{money(margin)}</dd></div>
      </dl>
      {bases.carry && <p>{p.notice}</p>}
    </div>
    <div className="period-controls">
      <div className="period-types">{types.map(kind => <button type="button" key={kind} aria-pressed={kind === type}
        onClick={async()=>{if(await persist()){setType(kind);setSearch('');}}}>{label(kind)}</button>)}</div>
      <label className="period-search"><Search size={15}/><input aria-label={m.search} type="search" value={search}
        placeholder={m.search} disabled={invalid || !!error} onChange={e=>setSearch(e.target.value)}/></label>
      <div className="period-fold">
        <button type="button" title={t('budgets.desplegar_todos')} aria-label={t('budgets.desplegar_todos')} onClick={()=>fold(true)}><ChevronsUpDown size={16}/></button>
        <button type="button" title={t('budgets.contraer_todos')} aria-label={t('budgets.contraer_todos')} disabled={invalid || !!error} onClick={()=>fold(false)}><ChevronsDownUp size={16}/></button>
      </div>
      {(scroll.left || scroll.right) && <div className="period-scroll">
        <button type="button" aria-label={p.prev} title={p.prev} disabled={!scroll.left} onClick={()=>move(-1)}><ChevronLeft size={17}/></button>
        <button type="button" aria-label={p.next} title={p.next} disabled={!scroll.right} onClick={()=>move(1)}><ChevronRight size={17}/></button>
      </div>}
    </div>
    <div className="period-hint"><CopyPlus size={14}/>{p.hint}</div>
    {(invalid || error) && <div role="alert" className="period-recovery">
      <span>{error ? storageOwnedText(error,t) : m.invalid}</span>
      {error && !invalid && <button type="button" onClick={()=>void persist()}>{m.retry}</button>}
      <button type="button" className="period-restore" disabled={saving} onClick={restore}>{m.restore}</button>
    </div>}
    <div ref={grid} className="period-grid" onScroll={measure} tabIndex={0} role="region" aria-label={label(type) + ' · ' + range}>
      <table aria-label={p.open + ' · ' + label(type)}>
        <thead>
          <tr><th scope="col">{budgetSortMessages(language).item}</th>
            {months.map((key,i) => <th scope="col" key={key} aria-label={formatMonth(key)}>{labels[i]}</th>)}
            {count > 1 && <th scope="col">{p.total}</th>}
          </tr>
          <tr className="period-totals"><th scope="row">{p.total} · {label(type)}</th>
            {current.map((v,i)=><td key={months[i]}>{money(v)}
              {!!v && maximum > 0 && <span aria-hidden="true" style={{width:100*v/maximum + '%'}}/>}
            </td>)}
            {count > 1 && <td>{money(sum(current))}</td>}
          </tr>
        </thead>
        {groups.map(({group,title,items,key}) => {
          const open = expanded[key] ?? true;
          const values = months.map(key => sum(items.map(item => value(cellKey(key,planningKey(item))))));
          return <tbody key={key}>
            <tr className="period-family">
              <th scope="rowgroup"><button type="button" aria-expanded={open} disabled={open && (invalid || !!error)}
                onClick={()=>setExpanded(prev=>({...prev,[key]:!open}))}>{open ? <ChevronDown size={15}/> : <ChevronRight size={15}/>}{title}</button></th>
              {values.map((v,i)=><td key={months[i]}>{money(v)}</td>)}
              {count > 1 && <td>{money(sum(values))}</td>}
            </tr>
            {open && items.map(item => {
              const id = planningKey(item), name = names.item(item), values = row(item);
              const archived = group.archived || item.archived;
              const canFill = !archived && months.some(key => !bases.locked.has(cellKey(key,id)));
              return <tr key={id} className="period-line" data-partida={id}>
                <th scope="row"><div><span>{name}</span>
                  {count > 1 && canFill && <button type="button" className="period-fill" aria-label={p.fill + ' · ' + name}
                    title={p.fill} onClick={()=>void startFill(item)}><CopyPlus size={16}/></button>}
                </div></th>
                {months.map((key,i)=>{
                  const identity = cellKey(key,id), draft = drafts.get(identity);
                  const reason = archived ? p.readonly : bases.locked.has(identity) ? p.locked : '';
                  return <td key={key}>
                    {reason ? <span className="period-locked" title={reason}><LockKeyhole size={12} aria-label={reason}/>{money(values[i])}</span> :
                      <input data-month={key} inputMode="decimal" aria-label={[name,formatMonth(key)].join(' · ')}
                        placeholder={inputValue(0)} value={draft?.text ?? (values[i] ? inputValue(values[i]!) : '')}
                        aria-invalid={draft?.cents === null} onFocus={e=>e.target.select()}
                        onChange={e=>edit(item,[key],e.target.value)} onBlur={()=>void persist()}
                        onKeyDown={e=>{
                          if (e.key !== 'Enter') return;
                          e.preventDefault();
                          const next = e.currentTarget.closest('td')?.nextElementSibling?.querySelector('input');
                          if (next && !invalid) next.focus(); else e.currentTarget.blur();
                        }}/>}
                  </td>;
                })}
                {count > 1 && <td className="period-rowtotal">{money(sum(values))}</td>}
              </tr>;
            })}
          </tbody>;
        })}
      </table>
      {!groups.length && <p>{p.none}</p>}
    </div>
    {fill && <SafeDialog title={p.fill} onCancel={()=>setFill(null)}>
      <form className="period-form" onSubmit={e=>{e.preventDefault();submitFill();}}>
        <div><strong>{names.item(fill)}</strong><p>{range}</p></div>
        <label>{p.amount}<input data-autofocus autoFocus inputMode="decimal" value={amount} aria-invalid={cents == null}
          onFocus={e=>e.target.select()} onChange={e=>setAmount(e.target.value)}/></label>
        {cents == null && <span role="alert">{m.invalid}</span>}
        <label><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>{p.replace}</label>
        {!replace && <p>{p.empty}</p>}
        <strong aria-live="polite">{p.affected} · {cents == null ? 0 : targets.length}</strong>
        <div className="period-actions">
          <button type="button" onClick={()=>setFill(null)}>{t('catalog_manager.cancelar')}</button>
          <button className="period-apply" type="submit" disabled={!targets.length || cents == null || saving}>{p.apply}</button>
        </div>
      </form>
    </SafeDialog>}
  </section>;
}

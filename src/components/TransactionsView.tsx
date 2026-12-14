import { sortByLabel } from '../utils/sortByLabel';
import { useCatalogNames } from '../i18n/catalogNames';
import { movementListMessages } from '../i18n/movementListMessages';
import { matchesFamily, transactionFamilies } from './transactionFamilies';
import {personalMessages} from '../i18n/personalMessages';
import {usePlatformServices} from '../platform/services';
import { useI18n, I18nText } from "../i18n";
import {MovementPagination,movementPage,MOVEMENT_PAGE_SIZE,MOVEMENT_PAGING_THRESHOLD} from './MovementPagination';
import {useCompletePrint} from './useCompletePrint';
import {visibleEconomicTotals} from './transactionTotals';
import React, { useState, useMemo } from 'react';
import {
  Search,
  Copy,
  ChevronDown,
  X,
  Trash2,
  Plus,
  Download,
  Utensils,
  Car,
  Home,
  Briefcase,
  BookOpen,
  ShoppingBag,
  Zap,
  CreditCard,
  Edit2
} from 'lucide-react';
import type { BudgetGroup, Transaction } from '../types/finance';


const emptyCatalog: BudgetGroup[] = [];

interface TransactionsViewProps {
  budgetGroups?: BudgetGroup[];
  listGuide?: React.ReactNode;
  chartsAction?: React.ReactNode;
  currentMonthYear?: string;
  focusedTransactionId?: string | null;
  transactions: Transaction[];
  onToggleProcessed: (id: string) => void;
  onViewSharedDetails?: (id: string) => void;
  onDuplicateTransaction?: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenNewTransaction: () => void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  currentMonthYear, chartsAction, listGuide, budgetGroups = emptyCatalog,
  focusedTransactionId,
  transactions,
  onToggleProcessed, onViewSharedDetails,
  onDuplicateTransaction,
  onDeleteTransaction,
  onEditTransaction,
  onOpenNewTransaction,
}) => {
  const { language,t: uiText, tn: uiCount , formatMoney: formatCurrency , formatDate } = useI18n();
  const copy = movementListMessages(language);
  const names = useCatalogNames();
  const platform=usePlatformServices(),exportPending=React.useRef(false);
  const [exportError,setExportError]=useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'GASTO' | 'INGRESO' | 'PENDING'>('ALL');
  const [selectedWallet, setSelectedWallet] = useState<string>('ALL');
  const [selectedPeriod,setSelectedPeriod]=useState<'all'|'selected'>('all');
  const [familyKey, setFamilyKey] = useState('ALL');
  const families = useMemo(() => transactionFamilies(transactions, budgetGroups, names.family, language),
    [transactions, budgetGroups, language]);
  const familyOptions = useMemo(() => {
    const labels = new Map<string, number>();
    for (const {label} of families.options) labels.set(label, (labels.get(label) ?? 0) + 1);
    return families.options
      .filter(f => filterType === 'ALL' || filterType === 'PENDING' || f.type === filterType)
      .map(f => {
        const type = uiText(f.type === 'GASTO' ? 'transactions.gastos' : 'transactions.ingresos');
        const suffix = f.key.startsWith('historical:') ? type + ' · ' + copy.history : type;
        return {key:f.key, name:labels.get(f.label)! > 1 ? f.label + ' · ' + suffix : f.label};
      });
  }, [families, filterType, language]);
  // Never leave an invisible filter when the last matching movement changes or disappears.
  const selectedFamily = familyOptions.find(f => f.key === familyKey);
  React.useEffect(() => { if (!selectedFamily && familyKey !== 'ALL') setFamilyKey('ALL'); }, [selectedFamily, familyKey]);
  const filterKey=JSON.stringify([searchTerm,filterType,selectedWallet,selectedFamily?.key,selectedPeriod,selectedPeriod==='selected'?currentMonthYear:null]);
  const [cursor,setCursor]=useState({key:filterKey,page:0,anchor:null as string|null});
  const [showAll,setShowAll]=useState(false);
  const printing=useCompletePrint();
  const focusedRowRef = React.useRef<HTMLDivElement>(null);
  const pendingFocusId = React.useRef<string | null>(null);
  React.useEffect(()=>{
    setCursor(value=>value.key===filterKey?value:{key:filterKey,page:0,anchor:null});
  },[filterKey]);

  const resetFilters = () => {
    setSearchTerm('');
    setFilterType('ALL');
    setSelectedWallet('ALL');
    setFamilyKey('ALL');
    setSelectedPeriod('all');
  };
  const filteredView = searchTerm.trim() || filterType !== 'ALL' || selectedWallet !== 'ALL' || selectedFamily || selectedPeriod !== 'all';

  React.useEffect(() => {
    pendingFocusId.current = focusedTransactionId ?? null;
    if (!focusedTransactionId) return;
    // A new linked destination must remain visible even in a retained list.
    resetFilters();
    setCursor(value=>({...value,page:0,anchor:focusedTransactionId}));
  }, [focusedTransactionId]);

  // Wallets set
  const wallets = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach(t => set.add(t.wallet));
    return sortByLabel(Array.from(set), name => name, language);
  }, [transactions, language]);

  // Counts for the quick filters respect the selected period, wallet, family and search.
  const matching = useMemo(() => {
    return transactions.filter(t => {
      if(selectedPeriod==='selected'&&currentMonthYear&&!t.date.startsWith(currentMonthYear))return false;
      if (selectedWallet !== 'ALL' && t.wallet !== selectedWallet) return false;
      const family = families.byId.get(t.id);
      if (selectedFamily && family?.key !== selectedFamily.key) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const mDesc = t.description.toLowerCase().includes(q);
        const mCode = t.code.toLowerCase().includes(q);
        const mSub = t.subcategoryName.toLowerCase().includes(q);
        const mWallet = t.wallet.toLowerCase().includes(q);
        const mAmount = t.amount.toString().includes(q);
        if (!mDesc && !mCode && !mSub && !mWallet && !mAmount && !matchesFamily(family, q)) return false;
      }
      return true;
    });
  }, [transactions, selectedWallet, selectedFamily, families, searchTerm, selectedPeriod, currentMonthYear]);
  const filtered = useMemo(() => matching.filter(t =>
    filterType === 'ALL' || (filterType === 'PENDING' ? !t.processed : t.type === filterType)
  ).sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()), [matching, filterType]);

  const paginated=filtered.length>MOVEMENT_PAGING_THRESHOLD;
  const anchorIndex=cursor.key===filterKey&&cursor.anchor?filtered.findIndex(t=>t.id===cursor.anchor):-1;
  const linkedIndex=pendingFocusId.current?filtered.findIndex(t=>t.id===pendingFocusId.current):-1;
  const requestedPage=linkedIndex>=0?Math.floor(linkedIndex/MOVEMENT_PAGE_SIZE):anchorIndex>=0?Math.floor(anchorIndex/MOVEMENT_PAGE_SIZE):cursor.key===filterKey?cursor.page:0;
  const pageView=movementPage(filtered.length,requestedPage,!paginated||showAll||printing);
  const visible=filtered.slice(pageView.start,pageView.end);
  const changePage=(page:number)=>{
    setCursor({key:filterKey,page,anchor:null});
    // Preserve the native control focus and scroll position; rows are never recycled.
  };

  // A linked entry is focused in the list, not opened in the editable movement dialog.
  React.useEffect(() => {
    if (!focusedTransactionId || pendingFocusId.current !== focusedTransactionId || !filtered.some(t => t.id === focusedTransactionId)) return;
    const row = focusedRowRef.current;
    if (row) {
      setCursor({key:filterKey,page:pageView.page,anchor:focusedTransactionId});
      pendingFocusId.current = null;
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: 'center' });
    }
  }, [focusedTransactionId, filtered, pageView.start, pageView.end]);

  const {income:totalIncomes,expenses:totalExpenses}=useMemo(()=>visibleEconomicTotals(transactions,filtered),[transactions,filtered]);

  const getCategoryIcon = (code: string, type: string) => {
    if (type === 'INGRESO') return <Briefcase className="w-4 h-4 text-emerald-400" />;
    if (code.startsWith('V.001')) return <Utensils className="w-4 h-4 text-amber-400" />;
    if (code.startsWith('V.002')) return <Car className="w-4 h-4 text-blue-400" />;
    if (code.startsWith('F.001')) return <Home className="w-4 h-4 text-rose-400" />;
    if (code.startsWith('E.002')) return <CreditCard className="w-4 h-4 text-indigo-400" />;
    if (code.startsWith('D.001')) return <BookOpen className="w-4 h-4 text-purple-400" />;
    if (code.startsWith('P.003')) return <ShoppingBag className="w-4 h-4 text-pink-400" />;
    return <Zap className="w-4 h-4 text-cyan-400" />;
  };

  const handleExportCSV = async() => {
    if(exportPending.current)return;exportPending.current=true;setExportError(false);
    const headers = ['Fecha', 'Tipo', 'Código', 'Grupo', 'Partida', 'Descripción', 'Cartera', 'Tramitado', 'Importe (€)'];
    const rows = filtered.map(t => [
      t.date,
      t.type,
      t.code,
      `"${t.categoryName}"`,
      `"${t.subcategoryName}"`,
      `"${t.description.replace(/"/g, '""')}"`,
      t.wallet,
      t.processed ? 'SÍ' : 'NO',
      t.amount.toFixed(2).replace('.', ','),
    ]);
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(e => e.join(';'))].join('\n');
    try{await platform.exportText(csvContent,`movimientos_${new Date().toISOString().split('T')[0]}.csv`,'text/csv',uiText('native.exportTitle'));}
    catch{setExportError(true);}finally{exportPending.current=false;}

  };

  const shortPeriod = currentMonthYear ? formatDate(currentMonthYear + '-15',{month:'short',year:'2-digit'}) : '';
  return (
    <div className="transactions-view" data-ledger-records={transactions.length} data-ledger-results={filtered.length} data-ledger-start={pageView.start} data-ledger-end={pageView.end}>
      {exportError&&<p role="alert">{uiText('native.exportFailed')}</p>}
      <h1 className="module-title">{uiText("transactions.movimientos")}</h1>
      <div className="movement-toolbar">
      <div className="movement-search flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
          <input
            type="text"
            aria-label={uiText("transactions.buscar_movimientos")}
            placeholder={copy.search}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-[#141926] border border-white/[0.08] focus:border-sky-500 rounded-2xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none"
          />
        </div>

      </div>
      <div className="movement-filters" role="group" aria-label={uiText("transactions.filtros_del_listado")}>
        <button
          aria-pressed={filterType === 'ALL'}
          onClick={() => setFilterType('ALL')}
          className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            filterType === 'ALL'
              ? 'bg-white text-slate-950 font-bold'
              : 'bg-white/[0.04] text-slate-400 hover:text-white border border-white/[0.06]'
          }`}
        ><I18nText id="transactions.todos" values={{ length: matching.length }} /></button>
        <button
          aria-pressed={filterType === 'GASTO'}
          onClick={() => setFilterType('GASTO')}
          className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            filterType === 'GASTO'
              ? 'bg-rose-500 text-white font-bold'
              : 'bg-white/[0.04] text-slate-400 hover:text-white border border-white/[0.06]'
          }`}
        >{uiText("transactions.gastos")}</button>
        <button
          aria-pressed={filterType === 'INGRESO'}
          onClick={() => setFilterType('INGRESO')}
          className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            filterType === 'INGRESO'
              ? 'bg-emerald-500 text-slate-950 font-bold'
              : 'bg-white/[0.04] text-slate-400 hover:text-white border border-white/[0.06]'
          }`}
        >{uiText("transactions.ingresos")}</button>
        <button
          aria-pressed={filterType === 'PENDING'}
          onClick={() => setFilterType('PENDING')}
          className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            filterType === 'PENDING'
              ? 'bg-amber-400 text-slate-950 font-bold'
              : 'bg-white/[0.04] text-slate-400 hover:text-white border border-white/[0.06]'
          }`}
        ><I18nText id="transactions.pendientes" values={{ length: matching.filter(t => !t.processed).length }} /></button>

      </div>
      <div className="movement-selectors">
        {currentMonthYear && <div className="movement-choice" data-active={selectedPeriod === 'selected'}>
          <select className="movement-period" aria-label={uiText("transactions.periodo_del_listado_b7c82b")}
            value={selectedPeriod} onChange={e=>setSelectedPeriod(e.target.value as 'all'|'selected')}>
            <option value="all">{uiText("transactions.todos_los_periodos")}</option>
            <option value="selected"><I18nText id="transactions.periodo_seleccionado" values={{ currentMonthYear }} /></option>
          </select>
          <span aria-hidden="true">{selectedPeriod === 'all' ? copy.period : shortPeriod}</span><ChevronDown size={14} aria-hidden="true"/>
        </div>}
        <div className="movement-choice" data-active={selectedWallet !== 'ALL'}>
          <select aria-label={uiText("transactions.filtrar_por_cartera")} value={selectedWallet} onChange={e=>setSelectedWallet(e.target.value)}>
            <option value="ALL">{uiText("transactions.todas_las_carteras")}</option>
            {wallets.map(w => <option key={w} value={w}>{w}</option>)}
          </select>
          <span aria-hidden="true">{selectedWallet === 'ALL' ? uiText('wallet.cartera') : selectedWallet}</span><ChevronDown size={14} aria-hidden="true"/>
        </div>
        <div className="movement-choice" data-active={!!selectedFamily}>
          <select className="movement-family-filter" aria-label={copy.family} value={selectedFamily?.key ?? 'ALL'} onChange={e=>setFamilyKey(e.target.value)}>
            <option value="ALL">{uiText('partida_selector.todas_las_familias')}</option>
            {familyOptions.map(f => <option key={f.key} value={f.key}>{f.name}</option>)}
          </select>
          <span aria-hidden="true">{selectedFamily?.name ?? uiText('catalog.names.families')}</span><ChevronDown size={14} aria-hidden="true"/>
        </div>
      </div>
      <div className="movement-actions">{chartsAction}
        <button
          onClick={handleExportCSV}
          className="p-2.5 rounded-2xl bg-[#141926] border border-white/[0.08] text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
          title={uiText("transactions.descargar_csv")}
          aria-label={uiText("transactions.descargar_csv")}
        >
          <Download className="w-4 h-4" />
        </button>

        <button
          onClick={onOpenNewTransaction}
          aria-label={uiText("transactions.nuevo_movimiento")}
          className="bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs px-3.5 py-2.5 rounded-2xl shadow transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95"
        >
          <Plus className="w-3.5 h-3.5 stroke-[3]" />
          <span className="hidden sm:inline">{uiText("transactions.nuevo")}</span>
        </button>
      </div>
      </div>

      {/* Filter Stats Mini Bar */}
      <div className="movement-stats flex items-center justify-between text-[11px] text-slate-400 px-1">
        <div className="movement-count">
          <span>{uiCount("transactionsFound",filtered.length)}</span>
          {filteredView && <button type="button" className="movement-reset" onClick={resetFilters}><X size={14}/>{copy.reset}</button>}
        </div>
        <div className="flex items-center gap-3">
          <span><I18nText id="transactions.ingr" values={{ totalIncomes: (<strong className="text-emerald-400 font-mono">+{formatCurrency(totalIncomes)}</strong>) }} /></span>
          <span><I18nText id="transactions.gast" values={{ totalExpenses: (<strong className="text-rose-400 font-mono">-{formatCurrency(totalExpenses)}</strong>) }} /></span>
        </div>
      </div>

      {paginated&&<MovementPagination compact count={filtered.length} page={pageView.page} all={showAll} onPage={changePage} onAll={setShowAll}/>}
      {listGuide}
      {/* Transactions List */}
      <div className="movement-list" role="list" aria-label={uiText("transactions.movimientos_filtrados")}>
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">{uiText("transactions.no_se_encontraron_movimientos_con_los_filtros_aplicados")}</div>
        ) : (
          visible.map((t,index) => {
            const family = families.byId.get(t.id);
            const fullDate = formatDate(t.date,{day:'2-digit',month:'2-digit',year:'numeric'});
            const processedLabel = uiText(t.processed ? 'dashboard.tramitado' : 'dashboard.pendiente');
            return (
            <div
              key={t.id}
              data-transaction-id={t.id}
              aria-posinset={pageView.start+index+1}
              aria-setsize={filtered.length}
              ref={t.id === focusedTransactionId ? focusedRowRef : undefined}
              tabIndex={t.id === focusedTransactionId ? -1 : undefined}
              aria-label={t.id === focusedTransactionId ? uiText("transactions.movimiento_seleccionado", { description: t.description, date: formatDate(t.date, {day:'2-digit',month:'2-digit',year:'numeric'}), amount: formatCurrency(t.amount) }) : undefined}
              data-focused-transaction={t.id === focusedTransactionId ? 'true' : undefined}
              role="listitem" className="movement-row"
            >
              <div className="movement-icon" aria-hidden="true">{getCategoryIcon(t.code, t.type)}</div>
              <div className="movement-info">
                <span className="movement-title" title={t.description}>
                  {t.description}{t.transfer ? uiText("transactions.traspaso_interno") : t.reimbursement ? uiText("transactions.reintegro_no_ingreso_economico") : ''}
                </span>
                <div className="movement-category">
                  {family?.label && <span className="movement-family">{family.label}</span>}
                  <span>{t.subcategoryName}</span>
                </div>
                {t.splitInfo?.isShared && <div className="movement-sharing">
                  <span><I18nText id="transactions.compartido" values={{totalOwedToMe: formatCurrency(t.splitInfo.totalOwedToMe)}} /></span>
                  {onViewSharedDetails && <button type="button" onClick={() => onViewSharedDetails(t.id)}>{uiText("transactions.ver_reparto")}</button>}
                </div>}
              </div>

              <span className="movement-amount" data-income={t.type === 'INGRESO'}>
                {t.type === 'INGRESO' ? '+' : '-'}{formatCurrency(t.amount)}
              </span>
              <div className="movement-footer">
                <div className="movement-account">
                  <time className="movement-date" dateTime={t.date} title={fullDate}>
                    <span>{fullDate}</span><span>{formatDate(t.date,selectedPeriod === 'all'
                      ? {day:'2-digit',month:'2-digit',year:'2-digit'} : {day:'2-digit',month:'2-digit'})}</span>
                  </time>
                  <span>{t.wallet}</span>
                </div>
                <button type="button" className="movement-status" aria-pressed={t.processed}
                  onClick={() => onToggleProcessed(t.id)}
                  title={t.transfer ? uiText("transactions.alternar_ambos_extremos_del_traspaso") : uiText("dashboard.alternar_estado_de_tramitacion")}>
                  <span className="movement-badge">{processedLabel}</span>
                </button>
                <div className="movement-tools">
                  <button type="button"
                    onClick={() => {setCursor({key:filterKey,page:pageView.page,anchor:t.id});onEditTransaction(t);}}
                    title={uiText("transactions.editar_movimiento")}
                    aria-label={uiText("transactions.editar_movimiento_e09265", { description: t.description })}>
                    <Edit2 size={16}/>
                  </button>
                  {onDuplicateTransaction && !t.transfer && !t.reimbursement && !t.obligationSettlement && !t.splitInfo?.isShared &&
                    <button type="button" aria-label={`${personalMessages(language).duplicate}: ${t.description}`} title={personalMessages(language).duplicate}
                      onClick={()=>onDuplicateTransaction(t)}><Copy size={16}/></button>}
                  <button type="button" onClick={() => onDeleteTransaction(t.id)}
                    title={uiText("transactions.eliminar_movimiento")} aria-label={uiText("transactions.eliminar_movimiento")}>
                    <Trash2 size={16}/>
                  </button>
                </div>
              </div>
            </div>
            );
          })
        )}
      </div>
      {paginated&&<div className="movement-pagination-footer"><MovementPagination announce={false} count={filtered.length} page={pageView.page} all={showAll} onPage={changePage} onAll={setShowAll}/></div>}
    </div>
  );
};

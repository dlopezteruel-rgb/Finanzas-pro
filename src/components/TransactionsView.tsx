import { sortByLabel } from '../utils/sortByLabel';
import {Copy} from 'lucide-react';
import {personalMessages} from '../i18n/personalMessages';
import {usePlatformServices} from '../platform/services';
import { useI18n, I18nText } from "../i18n";
import {MovementPagination,movementPage,MOVEMENT_PAGE_SIZE,MOVEMENT_PAGING_THRESHOLD} from './MovementPagination';
import {useCompletePrint} from './useCompletePrint';
import {visibleEconomicTotals} from './transactionTotals';
import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  CheckCircle,
  Clock,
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
import { Transaction } from '../types/finance';


interface TransactionsViewProps {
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
  currentMonthYear, chartsAction, listGuide,
  focusedTransactionId,
  transactions,
  onToggleProcessed, onViewSharedDetails,
  onDuplicateTransaction,
  onDeleteTransaction,
  onEditTransaction,
  onOpenNewTransaction,
}) => {
  const { language,t: uiText, tn: uiCount , formatMoney: formatCurrency , formatDate } = useI18n();
  const platform=usePlatformServices(),exportPending=React.useRef(false);
  const [exportError,setExportError]=useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'GASTO' | 'INGRESO' | 'PENDING'>('ALL');
  const [selectedWallet, setSelectedWallet] = useState<string>('ALL');
  const [selectedPeriod,setSelectedPeriod]=useState<'all'|'selected'>('all');
  const filterKey=JSON.stringify([searchTerm,filterType,selectedWallet,selectedPeriod,selectedPeriod==='selected'?currentMonthYear:null]);
  const [cursor,setCursor]=useState({key:filterKey,page:0,anchor:null as string|null});
  const [showAll,setShowAll]=useState(false);
  const printing=useCompletePrint();
  const focusedRowRef = React.useRef<HTMLDivElement>(null);
  const pendingFocusId = React.useRef<string | null>(null);
  React.useEffect(()=>{
    setCursor(value=>value.key===filterKey?value:{key:filterKey,page:0,anchor:null});
  },[filterKey]);

  React.useEffect(() => {
    pendingFocusId.current = focusedTransactionId ?? null;
    if (!focusedTransactionId) return;
    // A new linked destination must remain visible even in a retained list.
    setSearchTerm('');
    setFilterType('ALL');
    setSelectedWallet('ALL');
    setSelectedPeriod('all');
    setCursor(value=>({...value,page:0,anchor:focusedTransactionId}));
  }, [focusedTransactionId]);

  // Wallets set
  const wallets = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach(t => set.add(t.wallet));
    return sortByLabel(Array.from(set), name => name, language);
  }, [transactions, language]);

  // Filtered
  const filtered = useMemo(() => {
    return transactions.filter(t => {
      if(selectedPeriod==='selected'&&currentMonthYear&&!t.date.startsWith(currentMonthYear))return false;
      if (filterType === 'GASTO' && t.type !== 'GASTO') return false;
      if (filterType === 'INGRESO' && t.type !== 'INGRESO') return false;
      if (filterType === 'PENDING' && t.processed) return false;
      if (selectedWallet !== 'ALL' && t.wallet !== selectedWallet) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const mDesc = t.description.toLowerCase().includes(q);
        const mCode = t.code.toLowerCase().includes(q);
        const mSub = t.subcategoryName.toLowerCase().includes(q);
        const mWallet = t.wallet.toLowerCase().includes(q);
        const mAmount = t.amount.toString().includes(q);
        if (!mDesc && !mCode && !mSub && !mWallet && !mAmount) return false;
      }
      return true;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [transactions, filterType, selectedWallet, searchTerm,selectedPeriod,currentMonthYear]);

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

  return (
    <div className="transactions-view" data-ledger-records={transactions.length} data-ledger-results={filtered.length} data-ledger-start={pageView.start} data-ledger-end={pageView.end}>
      {exportError&&<p role="alert">{uiText('native.exportFailed')}</p>}
      <h1 className="module-title">{uiText("transactions.movimientos")}</h1>
      <div className="movement-toolbar">
      {/* Search & Top Action */}
      <div className="movement-search flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
          <input
            type="text"
            aria-label={uiText("transactions.buscar_movimientos")}
            placeholder={uiText("transactions.buscar_movimientos")}
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-[#141926] border border-white/[0.08] focus:border-sky-500 rounded-2xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none"
          />
        </div>

      </div>
      {currentMonthYear&&<select className="movement-period" aria-label={uiText("transactions.periodo_del_listado_b7c82b")} value={selectedPeriod} onChange={e=>setSelectedPeriod(e.target.value as 'all'|'selected')}><option value="all">{uiText("transactions.todos_los_periodos")}</option><option value="selected"><I18nText id="transactions.periodo_seleccionado" values={{ currentMonthYear }} /></option></select>}
      {/* Segmented Filter Pills (Revolut Style) */}
      <div className="movement-filters" role="group" aria-label={uiText("transactions.filtros_del_listado")}>
        <button
          aria-pressed={filterType === 'ALL'}
          onClick={() => setFilterType('ALL')}
          className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            filterType === 'ALL'
              ? 'bg-white text-slate-950 font-bold'
              : 'bg-white/[0.04] text-slate-400 hover:text-white border border-white/[0.06]'
          }`}
        ><I18nText id="transactions.todos" values={{ length: (transactions.length) }} /></button>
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
        ><I18nText id="transactions.pendientes" values={{ length: (transactions.filter(t => !t.processed).length) }} /></button>

      </div>
        {/* Filter Wallet dropdown */}
        <select
          aria-label={uiText("transactions.filtrar_por_cartera")}
          value={selectedWallet}
          onChange={e => setSelectedWallet(e.target.value)}
          className="bg-white/[0.04] text-slate-300 text-xs font-semibold px-2.5 py-1 rounded-full border border-white/[0.06] focus:outline-none cursor-pointer"
        >
          <option value="ALL" className="bg-[#141926]">{uiText("transactions.todas_las_carteras")}</option>
          {wallets.map(w => (
            <option key={w} value={w} className="bg-[#141926]">{w}</option>
          ))}
        </select>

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
        <span>{uiCount("transactionsFound",filtered.length)}</span>
        <div className="flex items-center gap-3">
          <span><I18nText id="transactions.ingr" values={{ totalIncomes: (<strong className="text-emerald-400 font-mono">+{formatCurrency(totalIncomes)}</strong>) }} /></span>
          <span><I18nText id="transactions.gast" values={{ totalExpenses: (<strong className="text-rose-400 font-mono">-{formatCurrency(totalExpenses)}</strong>) }} /></span>
        </div>
      </div>

      {paginated&&<MovementPagination compact count={filtered.length} page={pageView.page} all={showAll} onPage={changePage} onAll={setShowAll}/>}
      {listGuide}
      {/* Transactions List */}
      <div className="movement-list bg-[#141926] border border-white/[0.06] rounded-2xl shadow-sm divide-y divide-white/[0.04]" role="list" aria-label={uiText("transactions.movimientos_filtrados")}>
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">{uiText("transactions.no_se_encontraron_movimientos_con_los_filtros_aplicados")}</div>
        ) : (
          visible.map((t,index) => (
            <div
              key={t.id}
              data-transaction-id={t.id}
              aria-posinset={pageView.start+index+1}
              aria-setsize={filtered.length}
              ref={t.id === focusedTransactionId ? focusedRowRef : undefined}
              tabIndex={t.id === focusedTransactionId ? -1 : undefined}
              aria-label={t.id === focusedTransactionId ? uiText("transactions.movimiento_seleccionado", { description: t.description, date: formatDate(t.date, {day:'2-digit',month:'2-digit',year:'numeric'}), amount: formatCurrency(t.amount) }) : undefined}
              data-focused-transaction={t.id === focusedTransactionId ? 'true' : undefined}
              role="listitem" className={`movement-row px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors ${t.id === focusedTransactionId ? 'ring-2 ring-inset ring-sky-400 bg-sky-500/10' : ''}`}
            >
              {/* Category Icon & Movement Details */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0">
                  {getCategoryIcon(t.code, t.type)}
                </div>

                <div className="truncate">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-white truncate" title={t.description}>
                      {t.description}{t.transfer ? uiText("transactions.traspaso_interno") : t.reimbursement ? uiText("transactions.reintegro_no_ingreso_economico") : ''}
                    </span>
                    {t.splitInfo?.isShared && onViewSharedDetails && <button onClick={() => onViewSharedDetails(t.id)} className="text-sky-300 underline text-[10px]">{uiText("transactions.ver_reparto")}</button>}
                    {t.splitInfo?.isShared && (
                      <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20 font-semibold shrink-0"><I18nText id="transactions.compartido" values={{ totalOwedToMe: (formatCurrency(t.splitInfo.totalOwedToMe)) }} /></span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mt-0.5">
                    <span className="truncate max-w-[120px]">{t.subcategoryName}</span>
                    <span>•</span>
                    <span className="text-slate-300 font-semibold">{t.wallet}</span>
                    <span>•</span>
                    <span>{formatDate(t.date,{day:'2-digit',month:'2-digit'})}</span>
                  </div>
                </div>
              </div>

              <time className="movement-date" dateTime={t.date}>{formatDate(t.date,{day:'2-digit',month:'2-digit',year:'numeric'})}</time>
              {/* Amount, Processed Toggle, and Delete */}
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="text-right space-y-1">
                  <span className={`text-xs sm:text-sm font-bold font-mono block ${
                    t.type === 'INGRESO' ? 'text-emerald-400' : 'text-white'
                  }`}>
                    {t.type === 'INGRESO' ? '+' : '-'}{formatCurrency(t.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleProcessed(t.id)}
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full transition-all cursor-pointer ${
                      t.processed
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    }`}
                    title={t.transfer ? uiText("transactions.alternar_ambos_extremos_del_traspaso") : uiText("dashboard.alternar_estado_de_tramitacion")}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${t.processed ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                    <span>{t.processed ? uiText("transactions.si") : uiText("transactions.no")}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {setCursor({key:filterKey,page:pageView.page,anchor:t.id});onEditTransaction(t);}}
                  className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/[0.08] transition-colors cursor-pointer"
                  title={uiText("transactions.editar_movimiento")}
                  aria-label={uiText("transactions.editar_movimiento_e09265", { description: t.description })}
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>

                {onDuplicateTransaction&&!t.transfer&&!t.reimbursement&&!t.obligationSettlement&&!t.splitInfo?.isShared&&<button type="button" className="compact-icon" aria-label={`${personalMessages(language).duplicate}: ${t.description}`} title={personalMessages(language).duplicate} onClick={()=>onDuplicateTransaction(t)}><Copy size={15}/></button>}
                <button
                  type="button"
                  onClick={() => onDeleteTransaction(t.id)}
                  className="text-slate-400 hover:text-rose-400 p-1.5 rounded-lg hover:bg-rose-500/10 transition-colors cursor-pointer"
                  title={uiText("transactions.eliminar_movimiento")}
                  aria-label={uiText("transactions.eliminar_movimiento")}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      {paginated&&<div className="movement-pagination-footer"><MovementPagination announce={false} count={filtered.length} page={pageView.page} all={showAll} onPage={changePage} onAll={setShowAll}/></div>}
    </div>
  );
};

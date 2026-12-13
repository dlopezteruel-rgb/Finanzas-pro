import {personalMessages} from './i18n/personalMessages';
import { useGuide, type GuideStep } from './beta/useGuide';
import type { ExploreTarget } from './beta/ExploreTools';
import {usePlatformServices,usePlatformBack} from './platform/services';
import {CatalogNamesProvider} from './i18n/catalogNames';
import {systemCatalogNames} from './utils/catalogNames';
import {legacyTransferNotice,legacySharedNotice} from './i18n/countMessages';
import {pluralCategory} from './i18n/messages';
import {storageOwnedText} from './i18n/storageMessages';
import {madridDate} from './utils/financialCalendar';
import {applyCatalogReorder} from './utils/catalogReorder';
import {classificationCatalog} from './utils/budgetCatalog';
import { editSubitem, monthlySubitems, type SubitemEdit } from './utils/budgetSubitems';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { toggleObligationSettlement } from './utils/personalObligations';
import { currentMonth, realDate } from './utils/financialCalendar';
import { occurrencePreviews } from './utils/recurringMovements';
import { SharedExpenseDetail } from './components/SharedExpenseDetail';
import { ConfirmDeleteDialog } from './components/ConfirmDeleteDialog';
import { deleteEntity, deletionReport, type DeletionTarget } from './utils/deletion';
import type { SaveResult } from './utils/saveResult';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { adjustDebt, deleteSettlement, isLegacyShared, isStructuredShared, migrateSharedExpenses, saveSettlement, sharedMigrationReport, sharedViewTransactions, sharedWalletName } from './utils/sharedExpenses';
import { saveTransactionWithForecast } from './utils/monthlyIncome';
import {
  Transaction,
  DebtSettlement,
  SettlementInput,
  TransferInput,
  BudgetPlan,
  BudgetPartida,
  Loan,
  Wallet,
  MovementType,
  MonthlyBudgetRow,
  Contact,
} from './types/finance';
import { calculateMonthlySummary, calculateWalletBalances } from './utils/finance';
import { budgetRowsForDisplay, exceedsSpendingLimit } from './utils/budgetAlerts';
import {
  INITIAL_TRANSACTIONS,
  INITIAL_BUDGET_PLANS,
  INITIAL_LOANS,
  INITIAL_WALLETS,
  INITIAL_CONTACTS,
} from './utils/seedData';
import { BUDGET_GROUPS } from './constants/categories';
import {ContextHelp} from './components/ContextHelp';
import {CompactCharts} from './components/CompactCharts';
import { Header } from './components/Header';
import { Brand } from './components/Brand';
import { paths } from './app/paths';
import { useI18n, I18nText } from './i18n';
import { Navigation, NavTab } from './components/Navigation';
import { DashboardView } from './components/DashboardView';
import { TransactionsView } from './components/TransactionsView';
import { ChartSlot } from './components/charts/ChartSlot';
import type { EconomicFilter } from './utils/chartData';
import { BudgetWorkspace } from './components/BudgetWorkspace';
import { effectiveBudgetPlans, planningBudgetRows, planningCatalog } from './utils/planningBasis';
import { applyAutomationPreview } from './utils/planningAutomation';
import { savePlanning, planningScope, planCents } from './utils/planning';
import { TransactionModal } from './components/TransactionModal';
import { PartidaDetailModal } from './components/PartidaDetailModal';
import { ConfirmClearModal, ClearDataOptions } from './components/ConfirmClearModal';
import { SettleDebtModal, DebtItemToSettle } from './components/SettleDebtModal';
import { CreateContactModal } from './components/CreateContactModal';
import { Backup, FinanceData, makeBackup, MAX_BACKUP_BYTES, parseBackup } from './utils/backup';
import { useFinanceData } from './utils/useFinanceData';
import { RestorationModal } from './components/RestorationModal';
import { SafeDialog } from './components/SafeDialog';
import {ProfileSync} from './components/ProfileSync';
import { confirmOnceAsync } from './utils/confirmation';
import { deleteTransfer, isLegacyTransfer, legacyTransferReport, migrateLegacyTransfers, saveTransfer, transferWalletName } from './utils/transfers';
import { changePartidaGroup, duplicatePartida, reorderPartida } from './utils/budgetChanges';
import { chooseDefaultWallet } from './utils/defaultWallet';
import { TransferModal } from './components/TransferModal';
import { liquidBalanceCents } from './utils/treasury';
import { obligationOverview } from './utils/personalObligations';
import { RecurringMovementsView } from './components/RecurringMovementsView';

import {deferredFeature} from './components/DeferredFeature';
import {useIntentPreload} from './app/useIntentPreload';
import {useVisualTheme} from './app/useVisualTheme';

const PlanningView = deferredFeature(() => import('./components/PlanningView').then(module => ({default: module.PlanningView})), 'planning.planificacion_financiera');
const CatalogManager = deferredFeature(() => import('./components/CatalogManager').then(module => ({default: module.CatalogManager})), 'catalog_manager.gestion_del_catalogo');
const BudgetsView = deferredFeature(() => import('./components/BudgetsView').then(module => ({default: module.BudgetsView})), 'budget_workspace.catalogo_y_detalle_de_partidas');
const LoansView = deferredFeature(() => import('./components/LoansView').then(module => ({default: module.LoansView})), 'nav.debts');
const ContactsView = deferredFeature(() => import('./components/ContactsView').then(module => ({default: module.ContactsView})), 'nav.contacts');
const AssistantChatView = deferredFeature(() => import('./components/AssistantChatView').then(module => ({default: module.AssistantChatView})), 'nav.assistant');
const TreasuryView = deferredFeature(() => import('./components/TreasuryView').then(module => ({default: module.TreasuryView})), 'app.proximos_30_dias');
const DebtsWorkspace = deferredFeature(() => import('./components/DebtsWorkspace').then(module => ({default: module.DebtsWorkspace})), 'nav.debts');
const WalletsView = deferredFeature(() => import('./components/WalletsView').then(module => ({default: module.WalletsView})), 'nav.accounts');

const preloadResources={
 planning:PlanningView,
 catalog:{preload:()=>Promise.all([CatalogManager.preload(),BudgetsView.preload()]).then(()=>undefined),isLoaded:()=>CatalogManager.isLoaded()&&BudgetsView.isLoaded()},
 assistant:AssistantChatView,
};

const DEMO_DATA: FinanceData = {
  theme: 'dark', budgetGroups: BUDGET_GROUPS, catalogNames:systemCatalogNames(), transactions: INITIAL_TRANSACTIONS,
  budgetPlans: INITIAL_BUDGET_PLANS, loans: INITIAL_LOANS, wallets: INITIAL_WALLETS,
  contacts: INITIAL_CONTACTS,
};


type LocalBeta = {
  firstStepsMessages: typeof import('./beta/firstStepsMessages').firstStepsMessages;
  FirstSteps: typeof import('./beta/FirstSteps').FirstSteps;
  GuideHelp: typeof import('./beta/FirstSteps').GuideHelp;
  empty: FinanceData;
  Welcome: typeof import('./beta/Welcome').Welcome;
  Notice: typeof import('./beta/BetaNotice').BetaNotice;
  setupMessages: typeof import('./beta/Welcome').setupMessages;
};

export default function App({ beta }: { beta?: LocalBeta } = {}) {
  const platform=usePlatformServices(),exportPending=useRef(false);
  const defaults = beta?.empty ?? DEMO_DATA;
  const guide = useGuide(!!beta);
  const [budgetGuideFocus,setBudgetGuideFocus] = useState<{focus:()=>void}|null>(null);
  const [restart,setRestart] = useState(false);
  const [starting,setStarting] = useState(false);
  const startingRef = useRef(false);
  const { t: uiText , formatMoney: formatCurrency , formatCents,formatNumber,formatDate,language } = useI18n();
  const { t,pendingLanguage } = useI18n();
  const { data, needsSetup, update, mutate, restore, conflict, capabilityError, loadError, saveError,loading,loadingPhase,persistenceKind,persistencePhase,persistenceRevision,readRecoveryCopies,exportJSON,exportForensic,reconcile } = useFinanceData(defaults);
  const writing = starting || persistencePhase === 'saving' || persistencePhase === 'checking';
  const downloadJSON=async(content:string,filename:string)=>{
    if(exportPending.current)return;exportPending.current=true;
    try{await platform.exportText(content,filename,'application/json',uiText('native.exportTitle'));}
    catch{setDataError(uiText('native.exportFailed'));}finally{exportPending.current=false;}
  };
  const { theme: storedTheme, budgetGroups, transactions: storedTransactions, budgetPlans, loans, wallets, contacts } = data;
  const effectivePlans=useMemo(()=>effectiveBudgetPlans(data),[data]);
  const transactions = useMemo(() => sharedViewTransactions(storedTransactions).map(t => ({ ...t, wallet: (t.recurrence || t.obligationSettlement) ? wallets.find(w=>w.id===(t.recurrence?.walletId??t.obligationSettlement?.walletId))!.name : t.transfer ? transferWalletName(t, wallets) : sharedWalletName(t, { wallets }) })), [storedTransactions, wallets]);
  const sharedMigration = useMemo(() => sharedMigrationReport(data), [data]);
  const [settlementToEdit, setSettlementToEdit] = useState<DebtSettlement | undefined>(undefined);
  const [deleteSettlementInitially, setDeleteSettlementInitially] = useState(false);
  const legacyTransfers = useMemo(() => legacyTransferReport(storedTransactions, wallets), [storedTransactions, wallets]);
  const [transferToEdit, setTransferToEdit] = useState<Transaction | null>(null);
  const [deleteTransferInitially, setDeleteTransferInitially] = useState(false);
  const {theme,toggleTheme:handleToggleTheme,preferenceError:themePreferenceError}=useVisualTheme(storedTheme);
  const setTransactions = (value: React.SetStateAction<Transaction[]>) => update('transactions', value);
  const setBudgetPlans = (value: React.SetStateAction<BudgetPlan[]>) => update('budgetPlans', value);
  const setLoans = (value: React.SetStateAction<Loan[]>) => update('loans', value);
  const setWallets = (value: React.SetStateAction<Wallet[]>) => update('wallets', value);
  const setContacts = (value: React.SetStateAction<Contact[]>) => update('contacts', value);
  const [restoration, setRestoration] = useState<{ backup: Backup; label: string; step?: GuideStep } | null>(null);
  const [dataError, setDataError] = useState('');
  const [dataNotice, setDataNotice] = useState('');
  const [showRecovery, setShowRecovery] = useState(false);
  const [copies,setCopies]=useState<{key:string;content:string}[]>([]),[copiesLoading,setCopiesLoading]=useState(false),[copiesError,setCopiesError]=useState('');
  const [storageRecovery,setStorageRecovery]=useState(false);
  useEffect(()=>{if(persistenceKind==='web'&&['recoveryRequired','reloadRequired'].includes(persistencePhase))setStorageRecovery(true);else if(persistencePhase==='ready')setStorageRecovery(false);},[persistenceKind,persistencePhase,persistenceRevision]);
  useEffect(()=>{if(!showRecovery)return;let active=true;setCopiesLoading(true);setCopiesError('');readRecoveryCopies().then(value=>{if(active)setCopies(value);}).catch(error=>{if(active)setCopiesError(error instanceof Error?error.message:'WEB_UNAVAILABLE');}).finally(()=>{if(active)setCopiesLoading(false);});return()=>{active=false;};},[showRecovery]);
  const restorationGuard = useRef<ReturnType<typeof confirmOnceAsync<Backup>> | null>(null);
  const importRequest = useRef(0);
  const clearPending = useRef(false);
  const [restoring, setRestoring] = useState(false);

  useLayoutEffect(() => {
    const root=document.documentElement;
    // Apply every theme colour atomically; inherited transition-all must not animate
    // foreground/background through contrast-invalid intermediate combinations.
    root.setAttribute('data-theme-changing','');
    root.setAttribute('data-theme',theme);
    let settled:number|undefined;
    const frame=requestAnimationFrame(()=>{settled=requestAnimationFrame(()=>root.removeAttribute('data-theme-changing'));});
    return()=>{cancelAnimationFrame(frame);if(settled!==undefined)cancelAnimationFrame(settled);};
  }, [theme]);

  // Current Month/Year period
  const [currentMonthYear, setCurrentMonthYear] = useState<string>(()=>currentMonth());
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sidebarCollapsed,setSidebarCollapsed]=useState(()=>{try{return localStorage.getItem('finanzas.ui.sidebar-collapsed')==='true';}catch{return false;}});
  const toggleSidebar=()=>setSidebarCollapsed(value=>{const next=!value;try{localStorage.setItem('finanzas.ui.sidebar-collapsed',String(next));}catch{/* Presentation still works without storage. */}return next;});
  const [budgetTab,setBudgetTab]=useState<'planning'|'catalog'>('catalog');
  const [homeTab,setHomeTab]=useState<'overview'|'treasury'>('overview');
  const [movementTab,setMovementTab]=useState<'ledger'|'recurring'>('ledger');
  const [focusedTransactionId,setFocusedTransactionId]=useState<string|null>(null);
  const [focusedOccurrenceId,setFocusedOccurrenceId]=useState<string|null>(null);
  const [chartNavigation, setChartNavigation] = useState<EconomicFilter | undefined>();
  const planningState = useRef({ dirty: false, saving: false });
  const [planningNavigationFailure,setPlanningNavigationFailure]=useState(false);
  const planningNavigationSave=useRef<(()=>Promise<boolean>)|null>(null);
  const registerPlanningSave=useCallback((save:(()=>Promise<boolean>)|null)=>{planningNavigationSave.current=save},[]);
  const [planningBusy, setPlanningBusy] = useState(false);
  const [planningReset, setPlanningReset] = useState(0);
  const [pendingPlanningNavigation, setPendingPlanningNavigation] = useState<(() => void) | null>(null);
  const featureIntent=useIntentPreload(preloadResources,()=>planningState.current.dirty||planningState.current.saving||restoring||!!restoration||!!pendingPlanningNavigation||pendingLanguage!==null);
  const onPlanningDirty = useCallback((dirty: boolean, saving: boolean) => { planningState.current = { dirty, saving }; setPlanningBusy(saving); }, []);
  const guardPlanning = (action: () => void) => {
    if (planningState.current.dirty || planningState.current.saving) {
      void planningNavigationSave.current?.().then(saved=>{
        if(saved){planningState.current={dirty:false,saving:false};action();}
        else{setPlanningNavigationFailure(true);setPendingPlanningNavigation(()=>action);}
      });
    } else action();
  };
  usePlatformBack(()=>{
    const overlay=document.querySelector<HTMLElement>('[aria-modal="true"]');
    if(overlay?.matches('.more-dialog')){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return 'handled';}
    const pendingForm=Array.from(document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('form input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]),form textarea,.home-quick input')).some(field=>field.getClientRects().length>0&&!field.closest('.planning')&&field.value.trim());
    if(overlay||document.querySelector('[aria-busy="true"]')||pendingForm){platform.notify('native.backBlocked');return 'handled';}
    if(activeTab!=='dashboard'){guardPlanning(()=>setActiveTab('dashboard'));return 'handled';}
    return 'root';
  });
  // Leaving /app is a document navigation; retain the existing draft protection.
  useEffect(() => {
    const beforeLeave = (event: BeforeUnloadEvent) => {
      if (planningState.current.dirty || planningState.current.saving || writing) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', beforeLeave);
    return () => window.removeEventListener('beforeunload', beforeLeave);
  }, [writing]);
  const changeMonth = (month: string) => { if (month !== currentMonthYear) guardPlanning(() => { setFocusedTransactionId(null); setFocusedOccurrenceId(null); setCurrentMonthYear(month); }); };
  const changeTab = (tab: NavTab) => { if (tab !== activeTab) guardPlanning(() => { planningState.current = { dirty: false, saving: false }; setFocusedTransactionId(null); setFocusedOccurrenceId(null); if(tab==='budgets')setBudgetTab('catalog'); setActiveTab(tab); }); };
  // Navigate to the exact registered movement without invoking its editor.
  // The same planning guard owns the complete navigation, so a pending draft cannot be lost.
  const openLinkedTransaction = (id: string) => {
    const transaction = transactions.find(t => t.id === id);
    if (!transaction) { setDataNotice('El movimiento vinculado ya no está disponible. Revisa el historial antes de continuar.'); return; }
    if (!realDate(transaction.date)) { setDataNotice('El movimiento vinculado no tiene una fecha admitida por el calendario.'); return; }
    guardPlanning(() => {
      planningState.current = { dirty: false, saving: false };
      setCurrentMonthYear(transaction.date.slice(0, 7));
      setChartNavigation(undefined);
      setMovementTab('ledger');
      setFocusedOccurrenceId(null);
      setFocusedTransactionId(id);
      setActiveTab('transactions');
    });
  };
  const openLinkedOccurrence = (id: string) => {
    const date = data.intelligentFinance?.occurrences.find(o => o.id === id)?.dueDate ?? id.slice(-10);
    if (!realDate(date)) { setDataNotice('La ocurrencia no tiene un mes válido.'); return; }
    const month = date.slice(0, 7);
    if (!occurrencePreviews(data, month).some(o => o.id === id)) { setDataNotice('La ocurrencia vinculada ya no está disponible. Revisa la regla antes de continuar.'); return; }
    guardPlanning(() => {
      planningState.current = { dirty: false, saving: false };
      setCurrentMonthYear(month);
      setMovementTab('recurring');
      setFocusedTransactionId(null);
      setFocusedOccurrenceId(id);
      setActiveTab('transactions');
    });
  };


  // Modals state
  const [sharedDetailId, setSharedDetailId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeletionTarget | null>(null);
  const [initialMovementType, setInitialMovementType] = useState<MovementType>('GASTO');
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const movementToday = useMemo(() => madridDate(), [isTxModalOpen]);
  const [transactionToEdit, setTransactionToEdit] = useState<Transaction | null>(null);
  const [initialPartidaCodeForModal, setInitialPartidaCodeForModal] = useState<string | undefined>(undefined);
  const [initialSubitemIdForModal,setInitialSubitemIdForModal]=useState<string|undefined>();
  const [initialContactIdForModal, setInitialContactIdForModal] = useState<string | undefined>(undefined);

  // Partida Detail Modal state
  const [isPartidaDetailOpen, setIsPartidaDetailOpen] = useState(false);
  const [selectedPartidaForDetail, setSelectedPartidaForDetail] = useState<BudgetPartida | null>(null);

  // Clear All Modal state
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);

  // Contacts & Settle Modals state
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [contactToEdit, setContactToEdit] = useState<Contact | null>(null);
  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
  const [debtToSettle, setDebtToSettle] = useState<DebtItemToSettle | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Derived available periods
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach(t => {
      const my = t.date.slice(0, 7);
      if (my) set.add(my);
    });
    budgetPlans.forEach(p => set.add(p.monthYear));
    data.planningMonths?.forEach(m => set.add(m.monthYear));
    return Array.from(set).sort().reverse();
  }, [transactions, budgetPlans, data.planningMonths]);

  // Derived all partidas from groups
  const classificationPartidas=useMemo(()=>classificationCatalog(budgetGroups),[budgetGroups]);
  const allPartidas = useMemo(() => {
    return budgetGroups.flatMap(g => g.partidas);
  }, [budgetGroups]);

  // Calculations:
  // - RESTO = PREVISTO - EJECUTADO
  // - Balance Mensual Real = INGRESOS REALES - GASTOS EJECUTADOS
  // - Balance Mensual Previsto = INGRESOS PREVISTOS - GASTOS PREVISTOS
  const summary = useMemo(() => {
    return calculateMonthlySummary(currentMonthYear, transactions, effectivePlans, planningCatalog(data,allPartidas));
  }, [data,currentMonthYear,transactions,effectivePlans,allPartidas]);

  const budgetRows = useMemo(() => {
    return budgetRowsForDisplay(planningBudgetRows(data,currentMonthYear,allPartidas));
  }, [data,currentMonthYear,allPartidas]);

  const walletBalances = useMemo(() => {
    return calculateWalletBalances(wallets, transactions);
  }, [wallets, transactions]);

  const totalLiquidBalance = useMemo(() => {
    return liquidBalanceCents(data)/100;
  }, [data, walletBalances]);

  // Count pending transactions (processed: false)
  const pendingTransactionsCount = useMemo(() => {
    return transactions.filter(t => !t.processed).length;
  }, [transactions]);

  // Count pending shared debts
  const pendingDebtsCount = useMemo(() => {
    let count = 0;
    transactions.forEach(t => {
      if (t.splitInfo && t.splitInfo.participants) {
        t.splitInfo.participants.forEach(p => {
          if (!p.isPaid) count++;
        });
      }
    });
    return count;
  }, [transactions]);

  // Count exceeded budgets in the current period
  const exceededBudgetsCount = useMemo(() => {
    return budgetRows.filter(exceedsSpendingLimit).length;
  }, [budgetRows]);

  // Find the selected budget row for the detail modal
  const selectedBudgetRow = useMemo(() => {
    if (!selectedPartidaForDetail) return null;
    return budgetRows.find(
      r => r.code === selectedPartidaForDetail.code && r.type === selectedPartidaForDetail.type
    ) || null;
  }, [selectedPartidaForDetail, budgetRows]);

  // 3. Transactions Handlers
  const handleSaveTransaction = async (txData: Omit<Transaction, 'id'>, existingId?: string, payday?: number) => {
    const result = await mutate(current => saveTransactionWithForecast(current, txData, existingId, payday));
    if (result.ok && !existingId && guide.step === 'entry') guide.move('review');
    return result;
  };

  const handleToggleProcessed = (id: string) => {
    const tx = storedTransactions.find(t => t.id === id);
    if(tx?.obligationSettlement)return mutate(current=>toggleObligationSettlement(current,id));
    if (tx?.reimbursement) {
      const expense = storedTransactions.find(t => t.id === tx.reimbursement!.expenseId)!;
      const s = expense.splitInfo!.settlements!.find(s => s.id === tx.reimbursement!.settlementId)!;
      return mutate(current => saveSettlement(current, { ...s, expenseId: expense.id, processed: !s.processed }, s.id));
    }
    return setTransactions(prev => {
      const target = prev.find(t => t.id === id);
      return prev.map(t => (t.id === id || (target?.transfer && t.transfer?.id === target.transfer.id)) ? { ...t, processed: !target!.processed } : t);
    });
  };

  const [transactionTemplate,setTransactionTemplate]=useState<Omit<Transaction,'id'>|null>(null);
  const duplicateTransaction=(tx:Transaction)=>{setTransactionToEdit(null);setTransactionTemplate({type:tx.type,code:tx.code,categoryName:tx.categoryName,subcategoryName:tx.subcategoryName,description:tx.description,amount:tx.amount,date:tx.date,wallet:tx.wallet,processed:false,notes:tx.notes,subitemId:tx.subitemId});setIsTxModalOpen(true);};

  const handleDeleteTransaction = (id: string) => {
    const tx = transactions.find(t => t.id === id);
    if (tx?.reimbursement) { handleEditSettlement(tx.reimbursement.expenseId, tx.reimbursement.settlementId, true); return; }
    if (tx?.transfer) { setTransferToEdit(tx); setDeleteTransferInitially(true); return; }
    setDeleteTarget({ kind: 'transaction', id });
  };

  const handleOpenEditTransaction = (tx: Transaction) => {
    setTransactionTemplate(null);
    if(tx.obligationSettlement){setDataNotice('El principal y su historial están protegidos. Revisa esta liquidación desde Deudas; puedes tramitarla desde Movimientos.');return;}
    if (tx.reimbursement) { handleEditSettlement(tx.reimbursement.expenseId, tx.reimbursement.settlementId); return; }
    if (isLegacyShared(tx)) { setDataError('Revisa la migración del gasto compartido histórico antes de editarlo.'); return; }
    const raw = storedTransactions.find(t => t.id === tx.id);
    if (raw && isStructuredShared(raw)) tx = { ...raw, wallet: sharedWalletName(raw, { wallets }) };
    if (tx.transfer) { setTransferToEdit(tx); setDeleteTransferInitially(false); return; }
    if (isLegacyTransfer(tx)) { setDataError('Este traspaso histórico requiere revisión y vinculación antes de editar sus extremos.'); return; }
    setInitialSubitemIdForModal(undefined);
    setTransactionToEdit(tx);
    setInitialPartidaCodeForModal(tx.code);
    setInitialContactIdForModal(undefined);
    setIsTxModalOpen(true);
  };

  const handleOpenNewTransaction = (partidaCode?: string, movementType: MovementType = 'GASTO', subitemId?:string) => {
    setInitialSubitemIdForModal(subitemId);
    setInitialMovementType(movementType);
    setTransactionToEdit(null);
    setInitialPartidaCodeForModal(partidaCode);
    setInitialContactIdForModal(undefined);
    setIsTxModalOpen(true);
  };

  const handleOpenNewSharedTransaction = (preselectedContactId?: string) => {
    setInitialSubitemIdForModal(undefined);
    setInitialMovementType('GASTO');
    setTransactionToEdit(null);
    setInitialPartidaCodeForModal(undefined);
    setInitialContactIdForModal(preselectedContactId);
    setIsTxModalOpen(true);
  };

  // 4. Budget Plans & Partidas Actions
  const handleUpdateBudgetPlan = (code: string, type: MovementType, newAmount: number) => {
    if(monthlySubitems(data,currentMonthYear,{code,type}))return Promise.resolve({ok:false,error:'Esta base se calcula desde sus subítems. Edita el desglose en Planificación.'} as SaveResult);
    try { planCents(newAmount); } catch (error) { return Promise.resolve({ ok: false, error: (error as Error).message } as SaveResult); }
    return setBudgetPlans(prev => {
      const filtered = prev.filter(
        p => !(p.monthYear === currentMonthYear && p.code === code && p.type === type)
      );
      if (newAmount === 0) return filtered;
      return [
        ...filtered,
        {
          monthYear: currentMonthYear,
          code,
          type,
          plannedAmount: newAmount,
        },
      ];
    });
  };

  const handleMovePartida = (groupCode: string, partidaIndex: number, direction: 'UP' | 'DOWN') => {
    return mutate(current => {const group=current.budgetGroups.find(g=>g.code===groupCode),item=group?.partidas.filter(p=>!p.deleted)[partidaIndex];if(!item)throw new Error('La partida ya no existe.');return reorderPartida(current,groupCode,group!.partidas.indexOf(item),direction);});
  };

  const handleDuplicatePartida = (partida: BudgetPartida) => {
    return mutate(current => duplicatePartida(current, partida));
  };

  const handleChangePartidaGroup = (
    partida: BudgetPartida,
    targetGroupCode: string
  ) => {
    return mutate(current => changePartidaGroup(current, partida, targetGroupCode));
  };

  // Inspect detail of a partida
  const handleSelectPartidaToView = (partida: BudgetPartida, _row?: MonthlyBudgetRow) => {
    guardPlanning(() => { setSelectedPartidaForDetail(partida); setIsPartidaDetailOpen(true); });
  };

  const handleAddMovementToPartida = (partidaCode: string, type: MovementType, subitemId?:string) => {
    handleOpenNewTransaction(partidaCode, type, subitemId);
  };

  // 5. Contacts & Shared Expenses Handlers
  const handleOpenCreateContact = (contact?: Contact | null) => {
    setContactToEdit(contact || null);
    setIsContactModalOpen(true);
  };

  const handleSaveContact = (contact: Contact) => {
    return setContacts(prev => {
      const exists = prev.some(c => c.id === contact.id);
      if (exists) {
        return prev.map(c => (c.id === contact.id ? contact : c));
      }
      return [contact, ...prev];
    });
  };

  const handleDeleteContact = (id: string) => {
    setDeleteTarget({ kind: 'contact', id });
  };

  const handleOpenSettleDebt = (debtItem: DebtItemToSettle) => {
    setSettlementToEdit(undefined); setDeleteSettlementInitially(false);
    setDebtToSettle(debtItem);
    setIsSettleModalOpen(true);
  };

  const handleConfirmSettleDebt = (input: SettlementInput, id?: string) => mutate(current => saveSettlement(current, input, id));
  const handleRemoveSettlement = (expenseId: string, id: string) => mutate(current => deleteSettlement(current, expenseId, id));
  const handleEditSettlement = (expenseId: string, id: string, deleting = false) => {
    const expense = transactions.find(t => t.id === expenseId), s = expense?.splitInfo?.settlements?.find(s => s.id === id);
    const contact = contacts.find(c => c.id === s?.contactId), participant = expense?.splitInfo?.participants.find(p => p.contactId === s?.contactId);
    if (!expense || !s || !contact || !participant) { setDataError('La liquidación ya no existe.'); return; }
    setSettlementToEdit(s); setDeleteSettlementInitially(deleting);
    setDebtToSettle({ transactionId: expense.id, transactionDescription: expense.description, transactionCode: expense.code, transactionCategory: expense.categoryName, transactionSubcategory: expense.subcategoryName, participant, contact });
    setIsSettleModalOpen(true);
  };

  // 6. Loans & Wallets Actions
  const handleAddLoan = (newLoan: Loan) => {
    return setLoans(prev => [...prev, newLoan]);
  };

  const handlePayLoanInstallment = (loan: Loan) => {
    const partida=classificationPartidas.find(p=>p.type==='GASTO'&&p.code===loan.code);
    if(!partida){const error='La partida habitual del préstamo está ausente o archivada. Edita el préstamo y selecciona una partida activa antes de registrar la cuota.';setDataError(error);return Promise.resolve({ok:false as const,error});}
    const newTx: Transaction = {
      id: `tx-loan-${crypto.randomUUID()}`,
      date: madridDate(),
      amount: loan.monthlyPayment,
      type: 'GASTO',
      code: partida.code,
      categoryName: partida.groupName,
      subcategoryName: partida.name,
      description: `Cuota mensual: ${loan.name}`,
      wallet: loan.wallet,
      processed: true, // Tramitado: SÍ
      loanId: loan.id,
      notes: `Pago registrado de préstamo ${loan.entity}`,
    };
    return setTransactions(prev => [newTx, ...prev]);
  };

  const handleUpdateLoan = (updatedLoan: Loan) => {
    return setLoans(prev => prev.map(l => (l.id === updatedLoan.id ? updatedLoan : l)));
  };

  const handleDeleteLoan = (loanId: string) => {
    return mutate(current => deleteEntity(current, { kind: 'loan', id: loanId }));
  };

  const handleAddWallet = (newWallet: Wallet) => {
    return setWallets(prev => [...prev, newWallet]);
  };

  const handleUpdateWallet = (updatedWallet: Wallet) => {
    return setWallets(prev => prev.map(w => (w.id === updatedWallet.id ? updatedWallet : w)));
  };

  const handleDeleteWallet = (walletId: string) => {
    return mutate(current => deleteEntity(current, { kind: 'wallet', id: walletId }));
  };

  const handleExecuteTransfer = (input: TransferInput, id?: string) => {
    return setTransactions(prev => saveTransfer(prev, wallets, input, id));
  };

  const handleDeleteTransfer = (id: string) => setTransactions(prev => deleteTransfer(prev, id));

  const handleUpdateDebtAmount = (transactionId: string, contactId: string, newAmount: number) => {
    return mutate(current => adjustDebt(current, transactionId, contactId, newAmount));
  };

  // 7. Clear Selected Data & Reset Actions
  const handleOpenClearModal = () => {
    setIsClearModalOpen(true);
  };

  const handleConfirmClearSelected = async (options: ClearDataOptions, scope: string): Promise<SaveResult> => {
    if (clearPending.current) return { ok: false, error: 'Hay un borrado pendiente de confirmación.' };
    clearPending.current = true;
    setDataError(''); setDataNotice('');
    try {
      const result = await mutate({ clear: options, scope });
      if (!result.ok) { const error = `No se ha aplicado el borrado. ${result.error}`; setDataError(error); return { ok: false, error }; }
      setDataNotice('Datos seleccionados borrados. El estado anterior está en «Copias de recuperación».');
      return { ok: true };
    } catch {
      const error = 'No se ha aplicado el borrado. No se pudo guardar una copia recuperable o los datos cambiaron en otra pestaña.';
      setDataError(error); return { ok: false, error };
    } finally { clearPending.current = false; }
  };

  const prepareRestoration = (backup: Backup, label: string, step?: GuideStep) => {
    restorationGuard.current?.cancel();
    restorationGuard.current = confirmOnceAsync((next: Backup) => restore(next));
    setDataError('');
    guardPlanning(() => setRestoration({ backup, label, step }));
  };
  const handleResetDemo = () => prepareRestoration(makeBackup({ ...defaults, theme }), 'Restablecer datos de demostración');

  const handleExportJSON = async() => {try{downloadJSON(await exportJSON(), `finanzas_pro_backup_${new Date().toISOString().slice(0, 10)}.json`);}catch(error){setDataError(error instanceof Error?error.message:'WEB_UNAVAILABLE');}};
  const handleImportJSON = async () => {
    if(!platform.canImport){setDataError(uiText('native.importBlocked'));return;}
    if(!platform.pickBackup){fileInputRef.current?.click();return;}
    const request=++importRequest.current;setDataError('');setDataNotice('');
    try{const selected=await platform.pickBackup();if(selected&&request===importRequest.current)prepareRestoration(selected.backup,`Importar «${selected.name}»`);}
    catch(error){if(request===importRequest.current)setDataError(`${error instanceof Error?error.message:'No se pudo leer el archivo.'} No se ha modificado ningún dato.`);}
  };
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if(!platform.canImport){setDataError(uiText('native.importBlocked'));return;}
    const request = ++importRequest.current;
    setDataError(''); setDataNotice('');
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('El archivo supera el límite de 10 MB.');
      const backup = parseBackup(await file.text());
      if (request === importRequest.current) prepareRestoration(backup, `Importar «${file.name}»`);
    } catch (error) {
      if (request === importRequest.current) setDataError(`${error instanceof Error ? error.message : 'No se pudo leer el archivo.'} No se ha modificado ningún dato.`);
    }
  };
  const cancelRestoration = () => {
    restorationGuard.current?.cancel();
    setRestoration(null);
  };
  const confirmRestoration = async () => {
    if (!restoration || restoring) return;
    setRestoring(true);
    try {
      if (await restorationGuard.current?.confirm(restoration.backup)) {
        setRestoration(null);
        guide.begin(restoration.step ?? null);
        if (beta && (restart || needsSetup)) {
          setRestart(false);
          setHomeTab('overview');
          setActiveTab('dashboard');
          setCurrentMonthYear(currentMonth());
        }
        if (!needsSetup) setDataNotice('Datos sustituidos. La copia anterior está disponible en «Copias de recuperación».');
      }
    } catch(error) {
      if(error instanceof Error&&error.message.startsWith('WEB_')&&error.message!=='WEB_NOT_COMMITTED')setDataError(error.message);else setDataError('No se pudo guardar la copia de recuperación o los datos nuevos. No se ha aplicado la sustitución. Comprueba el espacio disponible y si los datos cambiaron en otra pestaña.');
    } finally { setRestoring(false); }
  };

  const handleExportForensic=async()=>{if(!exportForensic)return;try{const raw=await exportForensic(),report=JSON.parse(raw);downloadJSON(raw,'finanzas_pro_datos_locales_para_recuperar.json');if(report.kind==='finanzas-web-forensic'&&!report.complete)setDataNotice('WEB_FORENSIC_PARTIAL');}catch(error){setDataError(error instanceof Error?error.message:'WEB_UNAVAILABLE');}};

  if(loading)return <main className="app-splash" role="status" aria-live="polite"><Brand/><h1>{t(`webStore.${loadingPhase}`)}</h1><p>{t('webStore.loadingSafe')}</p></main>;

  if (loadError) return <main className="app-recovery">
    <Brand /><h1>{t('recovery.title')}</h1>
    <p role="alert">{storageOwnedText(loadError,uiText)}</p>
    {dataError && <p role="alert">{storageOwnedText(dataError,uiText)}</p>}{dataNotice&&<p role="status">{storageOwnedText(dataNotice,uiText)}</p>}
    <p>{uiText("app.conserva_una_copia_de_los_datos_locales_antes_de")}</p>
    {exportForensic&&<button className="button-primary" onClick={()=>void handleExportForensic()}>{uiText("app.descargar_datos_locales_sin_modificar")}</button>}
    <a href={paths.home}>{t('recovery.back')}</a>
  </main>;

  const backupInput = platform.canImport && <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".json" className="hidden" />;
  const restoreDialog = restoration && <RestorationModal backup={restoration.backup} label={restoration.label} onCancel={cancelRestoration} onConfirm={confirmRestoration} busy={restoring} error={dataError} onDismissError={() => setDataError('')} />;

  if (beta && (needsSetup || restart || starting)) {
    const blocked = conflict || (!writing && persistencePhase !== 'ready');
    const start = async (choice: FinanceData) => {
      if (startingRef.current || restoration || blocked || writing) return;
      ++importRequest.current;
      setDataError('');
      const step = choice.transactions.length ? 'review' : 'entry';
      if (!needsSetup) {
        prepareRestoration(makeBackup(choice), beta.setupMessages[language].restart,step);
        return;
      }
      // Only a confirmed financial snapshot completes onboarding, including an empty account.
      startingRef.current = true;
      setStarting(true);
      try {
        const result = await mutate(() => choice);
        if (result.ok) guide.begin(step);
      }
      finally { startingRef.current = false; setStarting(false); }
    };
    const issue = dataError || capabilityError || saveError;
    return <>
      {backupInput}
      <beta.Welcome onStart={start} onImport={handleImportJSON} busy={writing || restoring}
        onCancel={restart ? () => { ++importRequest.current; setRestart(false); setDataError(''); } : undefined}
        error={issue ? storageOwnedText(issue,uiText) : ''} blocked={blocked} />
      {blocked && <div className="beta-retry">
        {persistencePhase==='recoveryRequired' && <button className="button-primary" onClick={()=>void reconcile()}>{t('webStore.reconcile')}</button>}
        <button className="button-secondary" onClick={()=>window.location.reload()}>{uiText("app.recargar_datos_actualizados")}</button>
        {exportForensic && <button className="button-secondary" onClick={()=>void handleExportForensic()}>{uiText("app.descargar_datos_locales_sin_modificar")}</button>}
      </div>}
      {restoreDialog}
    </>;
  }
  const restartBeta = () => { setDataError(''); setDataNotice(''); setRestart(true); };
  const currentStep = guide.step==='review' && !transactions.length ? 'entry' : guide.step;
  const home = activeTab==='dashboard' && homeTab==='overview';
  const ledger = activeTab==='transactions' && movementTab==='ledger';
  const catalog = activeTab==='budgets' && budgetTab==='catalog';
  const quietHome = home && currentStep==='entry' && wallets.length===1 && !transactions.length &&
    !budgetPlans.length && !loans.length && !contacts.length && !obligationOverview(data).length;
  const firstStepsVisible = home || (ledger && currentStep==='review') || (catalog && currentStep==='budget');
  // The guide uses the same planning guard as ordinary navigation. No simulated
  // clicks or re-mounts of editors, including for links into a specific subtab.
  const explore = (target:ExploreTarget, next?: GuideStep) => {
    guide.setHelp(null);
    guardPlanning(() => {
      if (next==='budget') {
        const expense=transactions.find(tx=>tx.type==='GASTO' && tx.date.startsWith(currentMonthYear) &&
          classificationPartidas.some(p=>p.type===tx.type && p.code===tx.code));
        guide.move(next,expense?.code);
      } else if (next) guide.move(next);
      else if (target==='dashboard' && quietHome) guide.move(null);
      setFocusedTransactionId(null);
      setFocusedOccurrenceId(null);
      setChartNavigation(undefined);
      if (target==='treasury' || target==='dashboard') {
        setHomeTab(target==='treasury'?'treasury':'overview');
        setActiveTab('dashboard');
      } else if (target==='recurring' || target==='transactions') {
        setMovementTab(target==='recurring'?'recurring':'ledger');
        setActiveTab('transactions');
      } else if (target==='planning' || target==='budgets') {
        setBudgetTab(target==='planning'?'planning':'catalog');
        setActiveTab('budgets');
      } else setActiveTab(target);
      requestAnimationFrame(()=>{
        document.getElementById('app-content')?.focus({preventScroll:true});
        window.scrollTo({top:0,behavior:'instant'});
      });
    });
  };
  const showLedger = () => {
    guide.setHelp(null);
    const latest=transactions.find(t=>t.date.startsWith(currentMonthYear)) ?? transactions[0];
    if (latest) {
      guide.move('review');
      openLinkedTransaction(latest.id);
    } else explore('dashboard','entry');
  };
  const firstSteps = beta && currentStep && firstStepsVisible && <beta.FirstSteps
    step={currentStep} simple={quietHome} screen={activeTab}
    balance={totalLiquidBalance} account={wallets[0]?.name} hasMovements={!!transactions.length}
    hasLimit={summary.gastosPrevistos>0}
    suggested={!!guide.suggestedCode} onLocate={budgetGuideFocus?.focus}
    onEntry={type=>handleOpenNewTransaction(undefined,type)}
    onAccount={()=>explore('wallets')} onReview={showLedger} onBudget={()=>explore('budgets','budget')}
    onFinish={showTools=>{guide.move(null); if(showTools) guide.setHelp('tools');}}/>;
  return (
    <CatalogNamesProvider value={data}><div data-sidebar-collapsed={sidebarCollapsed} className="finance-app min-h-screen bg-[#0c0f17] text-slate-100 flex flex-col font-sans selection:bg-sky-500/30 selection:text-sky-200">
      <a className="skip-link" href="#app-content">{uiText("app.ir_al_contenido")}</a>
      {backupInput}
      {beta && <beta.Notice screen={activeTab} planning={budgetTab==='planning'} onBackup={handleExportJSON}/>}
      <Header
        help={<ContextHelp screen={activeTab} planning={budgetTab==='planning'} open={!!guide.help} setOpen={open=>guide.setHelp(open?'context':null)}
          toolsTitle={guide.help==='tools'?beta?.firstStepsMessages[language].tools:undefined}>
          {beta && <beta.GuideHelp step={currentStep} onExplore={explore}
            onStart={guide.help==='tools'?undefined:()=>currentStep==='budget'?explore('budgets','budget'):currentStep==='review'?showLedger():explore('dashboard','entry')}/>}
        </ContextHelp>}
        profileSync={!beta&&!platform.prototype&&<ProfileSync compact snapshot={exportJSON} onRestore={prepareRestoration}/>}
        currentMonthYear={currentMonthYear}
        onChangeMonthYear={changeMonth}
        availableMonths={[...new Set([...availableMonths, currentMonthYear])].sort().reverse()}
        totalLiquidBalance={totalLiquidBalance}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenNewTransaction={() => handleOpenNewTransaction()}
        onExportJSON={handleExportJSON}
        onImportJSON={handleImportJSON}
        onOpenRecovery={() => setShowRecovery(true)}
        resetLabel={beta?.setupMessages[language].restart}
        onResetDemo={() => guardPlanning(beta ? restartBeta : handleResetDemo)}
        onClearAllData={() => guardPlanning(handleOpenClearModal)}
      />

      {themePreferenceError&&<p role="status" className="planning-card">{uiText('theme.storageError')}</p>}
      {/* Revolut Navigation Bar */}
      <Navigation
        collapsed={sidebarCollapsed} onToggleCollapsed={toggleSidebar}
        onFeatureIntent={featureIntent}
        activeTab={activeTab}
        onSelectTab={changeTab}
        pendingTransactionsCount={pendingTransactionsCount}
        exceededBudgetsCount={exceededBudgetsCount}
        pendingDebtsCount={pendingDebtsCount}
      />

      {capabilityError && <div role="alert" className="app-banner p-4 text-sm text-amber-300 bg-[#141926] border border-amber-500/40 rounded-xl">
        <strong>{uiText("app.guardado_no_disponible")}</strong> {storageOwnedText(capabilityError,uiText)}{uiText("app.puedes_consultar_y_exportar_tus_datos_los_formularios_conservaran")}{exportForensic&&<button className="button-secondary" onClick={()=>void handleExportForensic()}>{uiText("app.descargar_datos_locales_sin_modificar")}</button>}</div>}
      {(legacyTransfers.pairs.length > 0 || legacyTransfers.unresolved.length > 0) && <div role="status" className="app-banner p-4 text-sm text-amber-300 bg-[#141926] rounded-xl">
        <p>{legacyTransferNotice(legacyTransfers.pairs.length,legacyTransfers.unresolved.length,language,uiText,formatNumber)}</p>
        {legacyTransfers.missingWalletPairs.length > 0 && <p>{uiText(pluralCategory(legacyTransfers.missingWalletPairs.length,language)==='one'?'storage.warning.missingWalletPairs.one':'storage.warning.missingWalletPairs',{count:formatNumber(legacyTransfers.missingWalletPairs.length)})}</p>}
        {legacyTransfers.migratablePairs.length > 0 && <button className="mt-2 underline" onClick={() => prepareRestoration(makeBackup(migrateLegacyTransfers(data)), 'Vincular traspasos históricos (migración a 2.6)')}>{uiText("app.revisar_vinculacion_de_traspasos_historicos")}</button>}
      </div>}
      {(sharedMigration.candidates.length > 0 || sharedMigration.issues.length > 0) && <div role="status" className="app-banner p-4 text-sm text-amber-300 bg-[#141926] rounded-xl">
        <p>{legacySharedNotice(sharedMigration.candidates.length,sharedMigration.issues.length,language,uiText,formatNumber)}</p>
        {sharedMigration.issues.map(issue => <p key={issue}>{storageOwnedText(issue,uiText)}</p>)}
        {sharedMigration.candidates.length > 0 && <button className="underline" onClick={() => prepareRestoration(makeBackup(migrateSharedExpenses(data)), 'Migrar gastos compartidos a 2.7')}>{uiText("app.revisar_migracion_de_gastos_compartidos")}</button>}
      </div>}
      {(dataError || saveError || dataNotice) && <div className="app-banner app-notice bg-[#141926] border border-sky-500/40 rounded-2xl p-4 text-sm shadow-xl" role={dataError || saveError ? 'alert' : 'status'}>
        <p>{storageOwnedText(dataError || saveError || dataNotice,uiText)}</p>
        {conflict && <button className="block mt-2 text-sky-400" onClick={() => window.location.reload()}>{uiText("app.recargar_datos_actualizados")}</button>}
        <button className="mt-2 text-sky-400" onClick={() => { setDataError(''); setDataNotice(''); }}>{uiText("app.cerrar_aviso")}</button>
      </div>}
      {/* Main Content Viewport */}
      <main id="app-content" tabIndex={-1} data-module={activeTab} className="app-main flex-1">
        {beta && guide.examples && home && <aside className="steps-sample">
          <span>{beta.firstStepsMessages[language].sample}</span>
          <button type="button" onClick={()=>guardPlanning(restartBeta)}>{beta.firstStepsMessages[language].personal}</button>
        </aside>}
        {!ledger && firstSteps}
        {activeTab === 'dashboard' && !quietHome && (<>
          <div className="finance-actions" role="group" aria-label={uiText("app.secciones_de_inicio")}><button aria-pressed={homeTab==='overview'} onClick={()=>setHomeTab('overview')}>{uiText("app.resumen_financiero")}</button><button aria-pressed={homeTab==='treasury'} onClick={()=>setHomeTab('treasury')}>{uiText("app.proximos_30_dias")}</button></div>
          {homeTab==='treasury'?<TreasuryView data={data} navigate={(source,id)=>{if(source==='planning')changeTab('budgets');else if(source==='personal'||source==='loan')changeTab('loans');else if(source==='recurring')openLinkedOccurrence(id);else openLinkedTransaction(id);}}/>:<>
          {(!beta || obligationOverview(data).length>0) && <p className="home-obligations"><I18nText id="app.cobros_pendientes_obligaciones_pendientes_separados_del_saldo_bancario" values={{ receivables: (formatCents(obligationOverview(data).filter(o=>o.direction==='receivable').reduce((n,o)=>n+o.remainingCents,0))), payables: (formatCents(obligationOverview(data).filter(o=>o.direction==='payable').reduce((n,o)=>n+o.remainingCents,0))) }} /></p>}
          <DashboardView
            classificationPartidas={classificationPartidas}
            subitems={data.budgetSubitems?.items}
            defaultWalletId={data.defaultWalletId}
            charts={<><CompactCharts data={data} month={currentMonthYear} navigate={filter=>{setChartNavigation(filter);changeTab('transactions')}}/><ChartSlot data={data} month={currentMonthYear} kind="home" navigate={filter=>{setChartNavigation(filter);changeTab('transactions')}}/></>}
            summary={summary}
            budgetRows={budgetRows}
            transactions={transactions}
            loans={loans}
            wallets={wallets}
            walletBalances={walletBalances}
            onAddTransaction={(tx) => handleSaveTransaction(tx)}
            onToggleProcessed={handleToggleProcessed}
            onNavigateToTab={changeTab}
            onOpenNewTransaction={() => handleOpenNewTransaction()}
          />
          </>}
        </>)}

        {activeTab === 'transactions' && (<>
          <div className="finance-actions" role="group" aria-label={uiText("app.secciones_de_movimientos")}><button aria-pressed={movementTab==='ledger'} onClick={()=>{setFocusedTransactionId(null);setFocusedOccurrenceId(null);setMovementTab('ledger');}}>{uiText("app.movimientos_registrados")}</button><button aria-pressed={movementTab==='recurring'} onClick={()=>{setFocusedTransactionId(null);setFocusedOccurrenceId(null);setMovementTab('recurring');}}>{uiText("app.movimientos_periodicos")}</button></div>
          {movementTab==='recurring'?<RecurringMovementsView key={currentMonthYear} data={data} month={currentMonthYear} focusedOccurrenceId={focusedOccurrenceId} mutate={mutate} onEdit={handleOpenEditTransaction}/>:<>
          <TransactionsView
            listGuide={firstSteps}
            chartsAction={<ChartSlot data={data} month={currentMonthYear} kind="movements" initialFilter={chartNavigation}/>}
            currentMonthYear={currentMonthYear}
            transactions={transactions}
            focusedTransactionId={focusedTransactionId}
            onToggleProcessed={handleToggleProcessed}
            onViewSharedDetails={setSharedDetailId}
            onDeleteTransaction={handleDeleteTransaction}
            onEditTransaction={handleOpenEditTransaction}
            onDuplicateTransaction={duplicateTransaction}
            onOpenNewTransaction={() => handleOpenNewTransaction()}
          />
          </>}
        </>)}

        {activeTab === 'budgets' && <CatalogManager data={data} blocked={planningBusy} onEdit={async edit=>{if((planningState.current.dirty||planningState.current.saving)&&!await planningNavigationSave.current?.())return {ok:false,error:personalMessages(language).saveError};return mutate({catalog:edit});}}><BudgetWorkspace selected={budgetTab} onSelected={setBudgetTab} onFeatureIntent={featureIntent} navigate={guardPlanning} locked={planningBusy} planning={
          <PlanningView key={`${currentMonthYear}:${planningReset}`} data={data} month={currentMonthYear} onMonth={changeMonth} onDirty={onPlanningDirty} onRegisterNavigationSave={registerPlanningSave}
            onSave={async(edits,savings,scope,subitems)=>{
              let committedScope=scope;
              const result=await mutate(current=>{const next=savePlanning(current,currentMonthYear,edits,savings,scope,false,false,subitems);committedScope=planningScope(next,currentMonthYear);return next;});
              return result.ok?{...result,scope:committedScope}:result;
            }}
            onDetail={handleSelectPartidaToView} onAutomation={preview=>mutate(current=>applyAutomationPreview(current,preview))} />
        } catalog={<>
          <BudgetsView
            guideFocus={beta && currentStep==='budget'?setBudgetGuideFocus:undefined}
            suggestedExpense={currentStep==='budget'?guide.suggestedCode:undefined}
            data={data} onReorder={request=>planningState.current.dirty||planningState.current.saving?Promise.resolve({ok:false,error:"Guarda o descarta primero el borrador de planificación."}):mutate(current=>applyCatalogReorder(current,request))}
            currentMonthYear={currentMonthYear}
            summary={summary}
            budgetRows={budgetRows}
            budgetGroups={budgetGroups}
            onUpdateBudgetPlan={(...args) => planningState.current.dirty || planningState.current.saving ? Promise.resolve({ ok: false, error: "Guarda o descarta primero el borrador de planificación." }) : handleUpdateBudgetPlan(...args)}
            onMovePartida={(...args) => planningState.current.dirty || planningState.current.saving ? Promise.resolve({ ok: false, error: "Guarda o descarta primero el borrador de planificación." }) : handleMovePartida(...args)}
            onDuplicatePartida={partida => planningState.current.dirty || planningState.current.saving ? Promise.resolve({ ok: false, error: "Guarda o descarta primero el borrador de planificación." }) : handleDuplicatePartida(partida)}
            onChangePartidaGroup={(...args) => planningState.current.dirty || planningState.current.saving ? Promise.resolve({ ok: false, error: "Guarda o descarta primero el borrador de planificación." }) : handleChangePartidaGroup(...args)}
            onSelectPartidaToView={handleSelectPartidaToView}
          />
        </>} /></CatalogManager>}

        {activeTab === 'contacts' && (
          <ContactsView
            contacts={contacts}
            transactions={transactions}
            wallets={wallets}
            onOpenCreateContact={handleOpenCreateContact}
            onDeleteContact={handleDeleteContact}
            onOpenSettleDebt={handleOpenSettleDebt}
            onOpenNewSharedTransaction={handleOpenNewSharedTransaction}
            onEditTransaction={handleOpenEditTransaction}
            onUpdateDebtAmount={handleUpdateDebtAmount}
            onEditSettlement={handleEditSettlement}
          />
        )}

        {activeTab === 'loans' && (<DebtsWorkspace data={data} mutate={mutate} onContacts={()=>changeTab('contacts')} onMovement={openLinkedTransaction} loans={
          <LoansView
            deletionData={data}
            loans={loans}
            transactions={transactions}
            wallets={wallets}
            onAddLoan={handleAddLoan}
            onUpdateLoan={handleUpdateLoan}
            onDeleteLoan={handleDeleteLoan}
            onPayInstallment={handlePayLoanInstallment}
          />
        }/>)}

        {activeTab === 'wallets' && (<>
          <ChartSlot data={data} month={currentMonthYear} kind="wallets"/>
          <WalletsView
            deletionData={data}
            wallets={wallets}
            walletBalances={walletBalances}
            transactions={transactions}
            onAddWallet={handleAddWallet}
            onUpdateWallet={handleUpdateWallet}
            onDeleteWallet={handleDeleteWallet}
            onExecuteTransfer={handleExecuteTransfer}
            onChangeDefaultWallet={id => mutate(current => chooseDefaultWallet(current, id))}
          />
        </>)}

        {activeTab === 'assistant' && (
          <AssistantChatView
            financeData={data}
            summary={summary}
            budgetRows={budgetRows}
            transactions={transactions}
            loans={loans}
            wallets={wallets}
            availablePartidas={classificationPartidas}
            onAddTransaction={(tx) => handleSaveTransaction(tx)}
          />
        )}
      </main>

      {pendingPlanningNavigation && <SafeDialog title={uiText("app.cambios_de_planificacion_sin_guardar")} onCancel={() => {if(!planningBusy)setPendingPlanningNavigation(null)}}>
        {planningNavigationFailure&&<p role="alert">{saveError?storageOwnedText(saveError,uiText):uiText("app.corrige_los_importes_antes_de_guardar_puedes_seguir_editando")}</p>}
        <p>{uiText("app.hay_importes_u_objetivo_sin_guardar_puedes_volver_al")}</p>
        <div className="flex flex-wrap gap-2"><button disabled={planningBusy} onClick={() => setPendingPlanningNavigation(null)}>{uiText("app.seguir_editando")}</button><button disabled={planningBusy} onClick={async()=>{const action=pendingPlanningNavigation;if(await planningNavigationSave.current?.()){setPendingPlanningNavigation(null);planningState.current={dirty:false,saving:false};action();}else setPlanningNavigationFailure(true);}}>{uiText("app.guardar_y_continuar")}</button><button disabled={planningBusy} onClick={() => {
          const action = pendingPlanningNavigation; setPendingPlanningNavigation(null); planningState.current = { dirty: false, saving: false }; setPlanningReset(n => n + 1); action();
        }}>{uiText("app.descartar_y_continuar")}</button></div>
      </SafeDialog>}
      {restoreDialog}
      {showRecovery && <SafeDialog title={uiText("app.copias_de_recuperacion")} onCancel={() => setShowRecovery(false)}>
          <p className="text-sm text-slate-300">{uiText("app.descarga_una_copia_y_utiliza_importar_json_para_revisarla")}</p>
          {copiesLoading&&<p role="status">{t('webStore.loading')}</p>}{copiesError&&<p role="alert">{storageOwnedText(copiesError,uiText)}</p>}
          {!copiesLoading&&!copiesError&&copies.length === 0 && <p>{uiText("app.no_hay_copias_anteriores")}</p>}
          {copies.map(copy => <button key={copy.key} className="block text-sky-400 text-sm" onClick={() => downloadJSON(copy.content, `${copy.key}.json`)}><I18nText id="app.descargar" values={{ timestamp: formatDate(copy.key.slice('finanzas_pro_recovery_'.length, -37),{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'}) }} /></button>)}
          <button onClick={() => setShowRecovery(false)} className="bg-white/10 rounded-xl px-4 py-2">{uiText("app.cerrar")}</button>
      </SafeDialog>}

      <TransferModal isOpen={!!transferToEdit} transferToEdit={transferToEdit} initiallyDelete={deleteTransferInitially}
        onClose={() => setTransferToEdit(null)} defaultWalletId={data.defaultWalletId} wallets={wallets} walletBalances={walletBalances}
        onExecuteTransfer={handleExecuteTransfer} onDeleteTransfer={handleDeleteTransfer} />
      {sharedDetailId && <SharedExpenseDetail data={data} id={sharedDetailId} onClose={() => setSharedDetailId(null)} />}
      {deleteTarget && <ConfirmDeleteDialog source={{data,target:deleteTarget}} report={deletionReport(data, deleteTarget)} onCancel={() => setDeleteTarget(null)} onConfirm={() => mutate(current => deleteEntity(current, deleteTarget))} confirmLabel={deleteTarget.kind === 'transaction' ? uiText("app.confirmar_eliminacion_del_movimiento") : undefined} />}
      {/* New / Edit Transaction Modal */}
      <TransactionModal
        guided={currentStep==='entry'}
        transactionTemplate={transactionTemplate}
        isOpen={isTxModalOpen}
        onClose={() => {
          setIsTxModalOpen(false); setTransactionTemplate(null);
          setTransactionToEdit(null);
          setInitialPartidaCodeForModal(undefined);
          setInitialContactIdForModal(undefined);
        }}
        onSave={handleSaveTransaction}
        recurringRules={data.intelligentFinance?.recurringRules}
        wallets={wallets}
        contacts={contacts}
        onQuickCreateContact={handleSaveContact}
        defaultWalletId={data.defaultWalletId}
        defaultDate={movementToday.startsWith(currentMonthYear) ? movementToday : `${currentMonthYear}-15`}
        transactionToEdit={transactionToEdit}
        subitems={data.budgetSubitems?.items}
        initialSubitemId={initialSubitemIdForModal}
        initialPartidaCode={initialPartidaCodeForModal}
        initialContactId={initialContactIdForModal}
        availablePartidas={allPartidas}
        budgetGroups={budgetGroups}
        transactions={storedTransactions}
        initialMovementType={initialMovementType}
      />

      {/* Partida Specific Detail Modal */}
      <PartidaDetailModal
        onReorder={request=>mutate(current=>applyCatalogReorder(current,request))}
        isOpen={isPartidaDetailOpen}
        onClose={() => {
          setIsPartidaDetailOpen(false);
          setSelectedPartidaForDetail(null);
        }}
        data={data}
        onEditSubitem={(edit:SubitemEdit)=>mutate(current=>editSubitem(current,edit))}
        partida={selectedPartidaForDetail}
        budgetRow={selectedBudgetRow}
        transactions={transactions}
        monthYear={currentMonthYear}
        onEditTransaction={handleOpenEditTransaction}
        onDeleteTransaction={handleDeleteTransaction}
        onToggleProcessed={handleToggleProcessed}
        onAddMovementToPartida={handleAddMovementToPartida}
        onUpdatePrevisto={handleUpdateBudgetPlan}
        onViewSharedDetails={setSharedDetailId}
        error={dataError || saveError}
      />

      {/* Confirmation Modal to Clear Selected Data & Reset */}
      <ConfirmClearModal
        data={data}
        isOpen={isClearModalOpen}
        onClose={() => setIsClearModalOpen(false)}
        onConfirm={handleConfirmClearSelected}
      />

      {/* Settle Debt Modal */}
      <SettleDebtModal
        isOpen={isSettleModalOpen}
        onClose={() => {
          setIsSettleModalOpen(false);
          setDebtToSettle(null);
        }}
        debtItem={debtToSettle}
        defaultWalletId={data.defaultWalletId}
        wallets={wallets}
        settlementToEdit={settlementToEdit}
        initiallyDelete={deleteSettlementInitially}
        onDeleteSettlement={handleRemoveSettlement}
        onConfirmSettle={handleConfirmSettleDebt}
      />

      {/* Create / Edit Contact Modal */}
      <CreateContactModal
        isOpen={isContactModalOpen}
        onClose={() => {
          setIsContactModalOpen(false);
          setContactToEdit(null);
        }}
        onSaveContact={handleSaveContact}
        contactToEdit={contactToEdit}
      />
    {persistenceKind==='web'&&['saving','checking','recoveryRequired','reloadRequired'].includes(persistencePhase)&&<aside className="app-banner p-4" role={persistencePhase==='saving'||persistencePhase==='checking'?'status':'alert'} aria-live="polite"><p>{t(`webStore.${persistencePhase}`)}</p>{['recoveryRequired','reloadRequired'].includes(persistencePhase)&&<button className="button-secondary" onClick={()=>setStorageRecovery(true)}>{t('webStore.review')}</button>}</aside>}
      {persistenceKind==='web'&&storageRecovery&&<SafeDialog title={t('webStore.review')} onCancel={()=>setStorageRecovery(false)}><p role="alert">{t(`webStore.${persistencePhase}`)}</p>{dataError&&<p role="alert">{storageOwnedText(dataError,uiText)}</p>}{dataNotice&&<p role="status">{storageOwnedText(dataNotice,uiText)}</p>}<div className="flex flex-wrap gap-3">{persistencePhase==='recoveryRequired'?<button className="button-primary" onClick={()=>void reconcile()}>{t('webStore.reconcile')}</button>:persistencePhase==='reloadRequired'?<button autoFocus className="button-primary" onClick={()=>window.location.reload()}>{uiText("app.recargar_datos_actualizados")}</button>:null}{exportForensic&&<button className="button-secondary" onClick={()=>void handleExportForensic()}>{uiText("app.descargar_datos_locales_sin_modificar")}</button>}<button className="button-secondary" onClick={()=>setStorageRecovery(false)}>{uiText("app.cerrar")}</button></div></SafeDialog>}
      </div></CatalogNamesProvider>
  );
}

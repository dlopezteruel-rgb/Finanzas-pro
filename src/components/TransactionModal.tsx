import {storageOwnedText} from '../i18n/storageMessages';
import { useI18n, I18nText } from "../i18n";
import { SubitemSelector } from './SubitemSelector';
import React, { useLayoutEffect, useMemo, useState } from 'react';
import type { BudgetGroup, BudgetSubitem, BudgetPartida, Contact, MovementType, RecurringMovementRule, SharedDistribution, SharedExpenseInfo, Transaction, Wallet } from '../types/finance';
import type { SaveResult } from '../utils/saveResult';
import { useAsyncForm } from '../utils/useAsyncForm';
import {classificationCatalog} from '../utils/budgetCatalog';
import { cents } from '../utils/sharedExpenses';
import { amountCents, weightedCents } from '../utils/sharedDistribution';
import { parseTransferAmount } from '../utils/transfers';
import { normalizeSearch } from '../utils/partidaSearch';
import { monthlyIncomeMessages } from '../i18n/monthlyIncomeMessages';
import { guidedMovement } from '../i18n/guidedMovement';
import { GuidedCategories, GuidedOptions } from './GuidedMovement';
import { canForecastIncome, existingMonthlyIncome, firstMonthlyIncome } from '../utils/monthlyIncome';
import { sortByLabel } from '../utils/sortByLabel';

import { Overlay } from './Overlay';
import { PartidaSelector } from './PartidaSelector';
import { initialWalletName } from '../utils/defaultWallet';
import { Check, X } from 'lucide-react';

interface TransactionModalProps {
  guided?: boolean;
  isOpen: boolean; onClose: () => void;
  onSave: (t: Omit<Transaction, 'id'>, id?: string, payday?: number) => Promise<SaveResult>;
  recurringRules?: RecurringMovementRule[];
  wallets: Wallet[]; contacts?: Contact[]; onQuickCreateContact?: (contact: Contact) => Promise<SaveResult>;
  defaultDate?: string; transactionToEdit?: Transaction | null;
  defaultWalletId?: string | null;
  transactionTemplate?: Omit<Transaction,'id'> | null;
  subitems?: BudgetSubitem[]; initialSubitemId?: string;
  initialPartidaCode?: string; initialContactId?: string; initialMovementType?: MovementType;
  availablePartidas?: BudgetPartida[]; budgetGroups?: BudgetGroup[]; transactions?: Transaction[];
}
export const TransactionModal: React.FC<TransactionModalProps> = ({ guided = false, isOpen, onClose, onSave, recurringRules, wallets, contacts = [], onQuickCreateContact,
  defaultDate, defaultWalletId, transactionTemplate, subitems=[], initialSubitemId, transactionToEdit, initialPartidaCode, initialContactId, initialMovementType = 'GASTO', availablePartidas = [], budgetGroups, transactions = [] }) => {
  const { t: uiText, formatCents, formatNumber, formatDate, language } = useI18n();
  const copy = monthlyIncomeMessages[language];
  const [forecast, setForecast] = useState<{ day?: number } | null>(null);
  const submission = useAsyncForm();
  const [subitemId,setSubitemId]=useState('');
  const [type, setType] = useState<MovementType>('GASTO'), [code, setCode] = useState(''), [amount, setAmount] = useState(0);
  const [description, setDescription] = useState(''), [wallet, setWallet] = useState(''), [date, setDate] = useState(''), [processed, setProcessed] = useState(true), [notes, setNotes] = useState('');
  const [isShared, setIsShared] = useState(false), [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [method, setMethod] = useState<SharedDistribution['method']>('equal');
  const [ownWeight, setOwnWeight] = useState('1'), [weights, setWeights] = useState<Record<string, string>>({});
  const [ownAmount, setOwnAmount] = useState('0'), [amounts, setAmounts] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState(false), [contactQuery, setContactQuery] = useState('');
  const [showQuickContactInput, setShowQuickContactInput] = useState(false), [newContactName, setNewContactName] = useState('');
  const groups = useMemo(() => budgetGroups ?? Array.from(availablePartidas.reduce((map, p) => {
    const key = `${p.type}:${p.groupCode}`, group = map.get(key) ?? { code: p.groupCode, name: p.groupName, type: p.type, partidas: [] };
    group.partidas.push(p); map.set(key, group); return map;
  }, new Map<string, BudgetGroup>()).values()), [budgetGroups, availablePartidas]);
  const activePartidas=useMemo(()=>classificationCatalog(groups),[groups]);
  useLayoutEffect(() => {
    if (!isOpen) return;
    submission.clearError();
    setForecast(null);
    const tx = transactionToEdit ?? transactionTemplate, split = tx?.splitInfo, distribution = split?.distribution;
    const nextType = tx?.type ?? initialMovementType;
    setType(nextType); setCode(tx?.code ?? (initialPartidaCode ? activePartidas.find(p=>p.type===nextType&&p.code===initialPartidaCode)?.code??'' : ''));
    setSubitemId(tx?.subitemId ?? initialSubitemId ?? '');
    setAmount(tx?.amount ?? 0); setDescription(tx?.description ?? ''); setWallet(initialWalletName(wallets, defaultWalletId, tx?.wallet));
    setDate(tx?.date ?? defaultDate ?? new Date().toISOString().slice(0, 10)); setProcessed(tx?.processed ?? true); setNotes(tx?.notes ?? '');
    setIsShared(nextType === 'GASTO' && (split?.isShared ?? !!initialContactId)); setSelectedContactIds(split?.participants.map(p => p.contactId) ?? (initialContactId ? [initialContactId] : []));
    // Older 2.7 allocations do not identify a method: preserve their actual amounts.
    setMethod(distribution?.method ?? (split?.isShared ? 'amounts' : 'equal'));
    setOwnWeight(distribution?.method === 'weighted' ? String(distribution.ownWeight) : '1');
    setWeights(distribution?.method === 'weighted' ? Object.fromEntries(distribution.contactWeights.map(w => [w.contactId, String(w.weight)])) : {});
    setOwnAmount(String(split?.myShare ?? 0)); setAmounts(Object.fromEntries(split?.participants.map(p => [p.contactId, String(p.amount)]) ?? []));
    setTouched(false); setContactQuery(''); setShowQuickContactInput(false); setNewContactName('');
  }, [isOpen, transactionToEdit?.id, transactionTemplate, initialPartidaCode, initialContactId, initialMovementType, initialSubitemId, defaultDate]);

  const activeIncome = isOpen && canForecastIncome({ ...transactionToEdit, type }) &&
    activePartidas.some(p => p.type === type && p.code === code);
  const currentRule = useMemo(() => activeIncome
    ? existingMonthlyIncome(recurringRules, code, wallets.find(w => w.name === wallet)?.id, date)
    : undefined, [activeIncome, recurringRules, code, wallets, wallet, date]);
  const payday = activeIncome && !currentRule && forecast ? forecast.day ?? (Number(date.slice(8)) || 1) : undefined;
  const firstDate = payday === undefined ? null : firstMonthlyIncome(date, payday);
  const conceptExample = type === 'INGRESO' ? copy.example : copy.expenseExample;
  const selected = selectedContactIds.map(id => contacts.find(c => c.id === id));
  let shares: number[] = [], splitError = '';
  if (isShared) try {
    if (!selected.length) throw new Error('Selecciona al menos otro contacto para compartir el gasto.');
    if (selected.some(c => !c)) throw new Error('Uno de los contactos seleccionados ya no existe.');
    const total = cents(amount);
    shares = method === 'equal' ? weightedCents(total, Array(selected.length + 1).fill(1))
      : method === 'weighted' ? weightedCents(total, [ownWeight, ...selectedContactIds.map(id => weights[id] ?? '1')].map(s => s.trim() ? Number(s.replace(',', '.')) : NaN))
      : amountCents(total, [ownAmount, ...selectedContactIds.slice(0, -1).map(id => amounts[id] ?? '0')].map(s => cents(parseTransferAmount(s))));
  } catch (error) { splitError = error instanceof Error ? error.message : 'Reparto inválido.'; }
  const clear = () => submission.clearError();
  const rememberAmounts = () => {
    if (!shares.length) return;
    setOwnAmount(String(shares[0] / 100));
    setAmounts(previous => ({ ...previous, ...Object.fromEntries(selectedContactIds.map((id, i) => [id, String(shares[i + 1] / 100)])) }));
  };
  const selectContacts = (ids: string[]) => { if (method === 'amounts') rememberAmounts(); setSelectedContactIds([...new Set(ids)]); clear(); };
  const changeMethod = (next: SharedDistribution['method']) => { if (next === 'amounts') rememberAmounts(); setMethod(next); setTouched(true); clear(); };
  const createContact = () => {
    if (!newContactName.trim() || !onQuickCreateContact) return;
    const contact: Contact = { id: crypto.randomUUID(), name: newContactName.trim(), createdAt: new Date().toISOString().slice(0, 10), avatarColor: 'from-sky-500 to-indigo-600' };
    void submission.submit(() => onQuickCreateContact(contact), () => { selectContacts([...selectedContactIds, contact.id]); setNewContactName(''); setShowQuickContactInput(false); });
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const fail = (error: string) => submission.submit(() => Promise.resolve({ ok: false, error }), () => {});
    if (!wallets.some(w => w.name === wallet)) { void fail('Selecciona una cartera de origen válida.'); return; }
    const matched = activePartidas.find(p => p.code === code && p.type === type);
    const unchangedCategory = transactionToEdit && transactionToEdit.code === code && transactionToEdit.type === type;
    if (!matched && !unchangedCategory) { void fail('Selecciona una partida válida del catálogo.'); return; }
    if (isShared && splitError) { void fail(splitError); return; }
    if (payday !== undefined && !firstDate) { void fail(copy.unavailable); return; }
    let splitInfo: SharedExpenseInfo | undefined;
    if (isShared) {
      const original = transactionToEdit?.splitInfo;
      const preserve = original?.accountingVersion === '2.7' && transactionToEdit!.amount === amount && !touched && JSON.stringify(selectedContactIds) === JSON.stringify(original.participants.map(p => p.contactId));
      const distribution: SharedDistribution = method === 'weighted'
        ? { method, ownWeight: Number(ownWeight.replace(',', '.')), contactWeights: selectedContactIds.map(id => ({ contactId: id, weight: Number((weights[id] ?? '1').replace(',', '.')) })) } : { method };
      splitInfo = preserve ? original : {
        isShared: true, accountingVersion: '2.7', walletId: wallets.find(w => w.name === wallet)?.id ?? '', distribution,
        settlements: original?.settlements ?? [], totalParticipants: 1 + selectedContactIds.length,
        myShare: shares[0] / 100, totalOwedToMe: shares.slice(1).reduce((a, b) => a + b, 0) / 100,
        participants: selected.map((c, i) => ({ contactId: c!.id, contactName: c!.name, amount: shares[i + 1] / 100, isPaid: false })),
      };
    }
    void submission.submit(() => onSave({ type, code, subitemId:subitemId || undefined, amount, categoryName: unchangedCategory ? transactionToEdit!.categoryName : matched!.groupName,
      subcategoryName: unchangedCategory ? transactionToEdit!.subcategoryName : matched!.name, description: description.trim() || matched?.name || transactionToEdit!.description,
      wallet, date, processed, notes, splitInfo }, transactionToEdit?.id, payday), onClose);
  };
  if (!isOpen) return null;
  const close = () => submission.close(onClose);
  const simple = guided && !transactionTemplate && !transactionToEdit && !initialPartidaCode && !initialContactId && !initialSubitemId;
  const guide = guidedMovement[language];
  const chooseCategory = (next: string) => {
    if (next !== code) { setSubitemId(''); setForecast(null); }
    setCode(next);
    clear();
  };
  const status = processed ? (type === 'INGRESO' ? copy.received : copy.paid) : uiText('movement_proposal.pendiente');
  const subitemField = <SubitemSelector items={subitems} type={type} code={code} value={subitemId} onChange={setSubitemId}/>;
  const notesField = <label className="block">{uiText("create_contact.notas_opcional")}<input value={notes} onChange={e => setNotes(e.target.value)} placeholder={uiText("transaction.detalles_adicionales")} className="block w-full bg-[#0c0f17] rounded-xl border border-white/10 p-2" /></label>;
  const options = <>
        {type === 'GASTO' && <label className="flex gap-2"><input type="checkbox" checked={isShared} onChange={e => { setIsShared(e.target.checked); clear(); }} />{uiText("transaction.gasto_compartido")}</label>}
        {isShared && <section className="space-y-3 rounded-xl border border-sky-500/20 p-3" aria-label={uiText("transaction.reparto_del_gasto")}>
          <p className="text-slate-300"><I18nText id="transaction.participantes_tu_y_los_contactos_seleccionados" values={{ content: (<strong>{selectedContactIds.length + 1}</strong>) }} /></p>
          <label className="block">{uiText("transaction.modalidad_de_reparto")}<select aria-label={uiText("transaction.modalidad_de_reparto")} value={method} onChange={e => changeMethod(e.target.value as SharedDistribution['method'])} className="block w-full bg-[#0c0f17] rounded-xl p-2"><option value="equal">{uiText("transaction.reparto_equitativo")}</option><option value="weighted">{uiText("transaction.reparto_proporcional")}</option><option value="amounts">{uiText("transaction.reparto_por_importes")}</option></select></label>
          {transactionToEdit?.splitInfo && !transactionToEdit.splitInfo.distribution && <p className="text-slate-400">{uiText("transaction.la_copia_anterior_no_guardaba_modalidad_se_conservan_sus")}</p>}
          <input aria-label={uiText("transaction.buscar_contactos")} type="search" placeholder={uiText("transaction.buscar_contactos_787aa8")} value={contactQuery} onChange={e => setContactQuery(e.target.value)} className="w-full bg-[#0c0f17] rounded-lg p-2" />
          <div className="flex flex-wrap gap-2">{sortByLabel(contacts.filter(c => normalizeSearch(c.name).includes(normalizeSearch(contactQuery))), c => c.name, language).map(c => <button type="button" key={c.id} aria-pressed={selectedContactIds.includes(c.id)} onClick={() => selectContacts(selectedContactIds.includes(c.id) ? selectedContactIds.filter(id => id !== c.id) : [...selectedContactIds, c.id])} className={`rounded-lg border px-2.5 py-1.5 ${selectedContactIds.includes(c.id) ? 'border-sky-500/40 bg-sky-500/20 text-sky-300' : 'border-white/10'}`}>{c.name}</button>)}</div>
          <button type="button" className="text-sky-300" onClick={() => setShowQuickContactInput(v => !v)}>{showQuickContactInput ? uiText("transaction.cancelar_nuevo_contacto") : uiText("transaction.nuevo_contacto")}</button>
          {showQuickContactInput && <div className="flex gap-2"><input value={newContactName} onChange={e => setNewContactName(e.target.value)} placeholder={uiText("transaction.nombre_del_nuevo_contacto")} className="min-w-0 flex-1 bg-[#0c0f17] rounded-lg p-2" /><button type="button" disabled={!newContactName.trim()} onClick={createContact} className="text-sky-300">{uiText("transaction.anadir")}</button></div>}
          <div className="space-y-2" role="group" aria-label={uiText("transaction.desglose_del_reparto")}>{[{ id: null, name: 'Tú' }, ...selected.map((c, i) => ({ id: selectedContactIds[i], name: c?.name ?? uiText("transaction.contacto_no_disponible") }))].map((person, i) => <div key={person.id === null ? 'self' : `contact:${person.id}`}  className="flex flex-wrap justify-between items-center gap-2 rounded-lg bg-[#0c0f17] p-2">
            <span>{person.id===null?uiText('label.self'):person.name}</span>
            {method === 'weighted' && <label>{uiText("transaction.peso_de", { name: person.id===null?uiText('label.self'):person.name })}<input aria-label={uiText("transaction.peso_de", { name: person.id===null?uiText('label.self'):person.name })} type="number" min="0" max="1000000" step="0.000001" value={person.id === null ? ownWeight : weights[person.id] ?? '1'} onChange={e => { person.id === null ? setOwnWeight(e.target.value) : setWeights(w => ({ ...w, [person.id!]: e.target.value })); setTouched(true); clear(); }} className="ml-2 w-20 rounded p-1 bg-[#141926] border border-white/10" /></label>}
            {method === 'amounts' && i < selectedContactIds.length && <label>{uiText("transaction.importe_de", { name: person.id===null?uiText('label.self'):person.name })}<input aria-label={uiText("transaction.importe_de", { name: person.id===null?uiText('label.self'):person.name })} inputMode="decimal" value={person.id === null ? ownAmount : amounts[person.id] ?? '0'} onChange={e => { person.id === null ? setOwnAmount(e.target.value) : setAmounts(a => ({ ...a, [person.id!]: e.target.value })); setTouched(true); clear(); }} className="ml-2 w-24 rounded p-1 bg-[#141926] border border-white/10" /></label>}
            <output aria-label={uiText("transaction.parte_de", { name: person.id===null?uiText('label.self'):person.name })} className="font-mono font-bold">{shares.length ? formatCents(shares[i]) : uiText("transaction.sin_asignar")}{method === 'amounts' && i > 0 && i === selectedContactIds.length ? uiText("transaction.resto_automatico") : ''}</output>
          </div>)}</div>
          {!!shares.length && <div className="space-y-1" aria-live="polite"><p><I18nText id="transaction.tu_gasto" values={{ formatCurrency: (<strong>{formatCents(shares[0])}</strong>) }} /></p><p><I18nText id="transaction.total_que_deben_los_demas" values={{ formatCurrency: (<strong>{formatCents(shares.slice(1).reduce((a, b) => a + b, 0))}</strong>) }} /></p><p><I18nText id="transaction.total_repartido" values={{ formatCurrency: (<strong>{formatCents(shares.reduce((a, b) => a + b, 0))}</strong>) }} /></p></div>}
        </section>}
        <div className="grid grid-cols-2 gap-3"><label>{uiText("transaction.cartera_u_origen")}<select aria-label={uiText("transaction.cartera_u_origen")} required value={wallet} onChange={e => { setWallet(e.target.value); clear(); }} className="block w-full bg-[#0c0f17] rounded-xl p-2"><option value="" disabled>{uiText("transfer.selecciona_una_cartera")}</option>{wallet && !wallets.some(w => w.name === wallet) && <option value={wallet} disabled>{uiText("transaction.no_disponible", { wallet: wallet })}</option>}{sortByLabel(wallets, w => w.name, language).map(w => <option key={w.id} value={w.name}>{w.name}</option>)}</select></label>
          <label>{uiText("movement_proposal.estado")}<select aria-label={uiText("movement_proposal.estado")} value={processed ? 'true' : 'false'} onChange={e => setProcessed(e.target.value === 'true')} className="block w-full bg-[#0c0f17] rounded-xl p-2"><option value="true">{type === 'INGRESO' ? copy.received : copy.paid}</option><option value="false">{uiText("movement_proposal.pendiente")}</option></select></label></div>
  </>;
  return <Overlay title={uiText("transaction.movimiento")} onClose={close}>
    <div data-guided-movement={simple || undefined} role="dialog" aria-modal="true" aria-label={uiText("transaction.movimiento")} className="bg-[#141926] border border-white/10 rounded-2xl max-w-lg w-full p-5 shadow-2xl text-xs space-y-3 max-h-[92dvh] overflow-y-auto">
      <div className="flex items-center justify-between"><h3 className="text-sm font-bold">{transactionToEdit ? uiText("transaction.editar_movimiento") : uiText("transaction.nuevo_movimiento")}</h3><button aria-label={uiText("create_contact.cerrar_modal")} onClick={close} disabled={submission.saving}><X className="w-4 h-4" /></button></div>
      <form onSubmit={submit} aria-busy={submission.saving}><fieldset disabled={submission.saving} className="min-w-0 space-y-3">
        {(submission.error || splitError) && <p role="alert" className="text-amber-300">{storageOwnedText(submission.error || splitError,uiText)}</p>}
        {submission.saving && <p role="status">{uiText("transfer.guardando")}</p>}
        <div className="grid grid-cols-2 gap-2">{(['GASTO', 'INGRESO'] as const).map(t => <button type="button" key={t} aria-pressed={type === t} className={`rounded-xl p-2 font-bold ${type === t ? 'bg-sky-500/20 text-sky-300' : 'bg-white/5'}`} onClick={() => { if (type !== t) { setType(t); setSubitemId(''); setCode(''); setForecast(null); if (t === 'INGRESO') setIsShared(false); } clear(); }}>{t === 'GASTO' ? uiText("movement_proposal.gasto") : uiText("movement_proposal.ingreso")}</button>)}</div>
        <label className="block">{uiText("transaction.importe_total")}<input aria-label={uiText("transaction.importe_total")} type="number" inputMode={simple ? 'decimal' : undefined} step="0.01" min="0.01" required value={amount || ''} placeholder={formatNumber(0,{minimumFractionDigits:2,maximumFractionDigits:2})} onChange={e => { setAmount(parseFloat(e.target.value) || 0); clear(); }} className="block w-full bg-[#0c0f17] rounded-xl border border-white/10 p-3 text-base font-bold" /></label>
        <div>
          <p className="mb-1 text-slate-400">{uiText("movement_proposal.categoria")}</p>
          <PartidaSelector groups={groups} transactions={transactions} type={type} value={code} onChange={chooseCategory}
            emptyLabel={simple ? guide.all : undefined}
            shortcuts={simple && <GuidedCategories type={type} value={code} active={activePartidas} onChange={chooseCategory}/>} />
        </div>
        {!simple && subitemField}
        <label className="block">{uiText("transaction.concepto")}{simple && <span className="guided-optional"> · {guide.optional}</span>}<input aria-label={uiText("transaction.concepto")} value={description} onChange={e => setDescription(e.target.value)} placeholder={conceptExample} className="block w-full bg-[#0c0f17] rounded-xl border border-white/10 p-2.5" /></label>
        {!simple && options}
        <label className="block">{uiText("transfer.fecha")}<input aria-label={uiText("transfer.fecha")} type="date" required value={date} onChange={e => { setDate(e.target.value); clear(); }} className="block w-full bg-[#0c0f17] rounded-xl border border-white/10 p-2" /></label>
        {activeIncome && (currentRule ? <p className="text-sm text-slate-300">{copy.existing}</p> :
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 px-3 text-sm">
            <label className="flex items-center gap-2 min-h-11 cursor-pointer">
              <input type="checkbox" className="size-4 shrink-0" checked={!!forecast}
                onChange={e => { setForecast(e.target.checked ? {} : null); clear(); }} />
              {copy.enable}
            </label>
            {payday !== undefined && <div className="space-y-2 pb-3">
              <label className="flex items-center justify-between gap-2">
                {copy.day}
                <select aria-label={copy.day} className="min-w-20 rounded-lg bg-[#0c0f17] p-2" value={payday}
                  onChange={e => { setForecast({ day: Number(e.target.value) }); clear(); }}>
                  {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{formatNumber(i + 1)}</option>)}
                </select>
              </label>
              {firstDate ? <p role="status" className="text-xs leading-relaxed">
                {copy.first} <time dateTime={firstDate} className="font-bold">{formatDate(firstDate, { day: '2-digit', month: 'long', year: 'numeric' })}</time>.{' '}
                {payday > 28 && <>{copy.shortMonth}{' '}</>}{copy.confirm}
              </p> : <p role="alert">{copy.unavailable}</p>}
            </div>}
          </div>)}
        {simple
          ? <GuidedOptions wallet={wallets.some(w => w.name === wallet) ? wallet : undefined}
              status={status} shared={isShared} error={!!(submission.error || splitError)}>
              {subitemField}
              {options}
              {notesField}
            </GuidedOptions>
          : notesField}
        <div className="flex justify-end gap-2"><button type="button" onClick={close} className="rounded-xl p-3 text-slate-300">{uiText('common.cancel')}</button><button type="submit" disabled={(payday !== undefined && !firstDate) || !code || !wallets.some(w => w.name === wallet) || (isShared && !!splitError)} className="rounded-xl bg-white text-slate-950 font-bold p-3 disabled:opacity-40"><Check className="w-3 h-3 inline" /> {transactionToEdit ? uiText("loan.guardar_cambios") : uiText("transaction.guardar_movimiento")}</button></div>
      </fieldset></form>
    </div>
  </Overlay>;
};

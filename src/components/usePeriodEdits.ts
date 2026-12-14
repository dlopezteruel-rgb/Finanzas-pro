import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BudgetPartida } from '../types/finance';
import type { FinanceData } from '../utils/backup';
import { type SaveResult, saveErrorMessage } from '../utils/saveResult';
import { planningKey, planningScope, parsePlanningMoney } from '../utils/planning';
import { applyPeriodEdits, type PeriodEdit } from '../utils/periodPlanning';

export interface PeriodStore {
  data: FinanceData;
  month: string;
  commitPeriod: (update: (current: FinanceData) => FinanceData) => Promise<SaveResult>;
  onDirty: (dirty: boolean, saving: boolean) => void;
  onRegisterNavigationSave?: (save: (() => Promise<boolean>) | null) => void;
}

type Draft = Omit<PeriodEdit, 'amountCents'> & {text: string; cents: number | null};
export const cellKey = (month: string, key: string) => month + '/' + key;
export function readAmount(text: string) {
  try { return parsePlanningMoney(text); } catch { return null; }
}

export function usePeriodEdits({ data, commitPeriod, onDirty, onRegisterNavigationSave }: PeriodStore) {
  const live = useRef(new Map<string, Draft>());
  const [drafts, setDrafts] = useState(live.current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<Promise<boolean> | null>(null);
  const invalid = Array.from(drafts.values()).some(cell => cell.cents == null);
  const dirty = drafts.size > 0;
  const replace = (next: Map<string, Draft>) => {
    live.current = next;
    setDrafts(next);
  };
  const edit = (item: BudgetPartida, months: string[], text: string) => {
    const next = new Map(live.current);
    const cents = readAmount(text);
    for (const month of months) {
      const id = cellKey(month, planningKey(item));
      const scope = next.get(id)?.scope ?? planningScope(data, month);
      next.set(id, {month, type:item.type, code:item.code, text, cents, scope});
    }
    setError('');
    replace(next);
  };
  const persist = useCallback((): Promise<boolean> => {
    if (active.current) return active.current;
    if (!live.current.size) return Promise.resolve(true);
    const run = async () => {
      setError('');
      try {
        while (live.current.size) {
          const batch = live.current;
          const edits: PeriodEdit[] = [];
          for (const {month, type, code, scope, cents} of batch.values()) {
            if (cents == null) return false;
            edits.push({month, type, code, scope, amountCents:cents});
          }
          setSaving(true);
          let saved: FinanceData | undefined;
          const result = await commitPeriod(current => {
            saved = applyPeriodEdits(current, edits);
            return saved;
          });
          if (result.ok === false) { setError(result.error); return false; }
          // Retain keystrokes made during the write. Only advance scopes that
          // this batch actually saved, never those of unrelated months.
          const remaining = new Map(live.current);
          const written = new Set(edits.map(e => e.month));
          for (const [id, cell] of remaining) {
            if (cell === batch.get(id)) remaining.delete(id);
            else if (saved && written.has(cell.month)) {
              remaining.set(id, {...cell, scope:planningScope(saved, cell.month)});
            }
          }
          replace(remaining);
        }
        return true;
      } catch (reason) {
        setError(saveErrorMessage(reason));
        return false;
      } finally { setSaving(false); }
    };
    active.current = run().finally(() => { active.current = null; });
    return active.current;
  }, [commitPeriod]);

  useLayoutEffect(() => { onDirty(dirty, saving); }, [onDirty, dirty, saving]);
  useLayoutEffect(() => {
    onRegisterNavigationSave?.(persist);
    return () => onRegisterNavigationSave?.(null);
  }, [persist, onRegisterNavigationSave]);
  useEffect(() => {
    if (!dirty && !saving) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty, saving]);
  useEffect(() => {
    if (!dirty || saving || invalid || error) return;
    const timer = setTimeout(() => void persist(), 700);
    return () => clearTimeout(timer);
  }, [persist, drafts, dirty, invalid, saving, error]);

  const restore = () => { if (!active.current) { replace(new Map()); setError(''); } };
  return { drafts, edit, dirty, invalid, saving, persist, error, restore };
}

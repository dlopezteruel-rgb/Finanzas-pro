import React, { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BadgeEuro, Bus, ChevronDown, ShoppingCart, Store, Utensils, Wallet } from 'lucide-react';
import { useI18n } from '../i18n';
import { useCatalogNames } from '../i18n/catalogNames';
import { guidedMovement } from '../i18n/guidedMovement';
import { sortByLabel } from '../utils/sortByLabel';
import type { BudgetPartida, MovementType } from '../types/finance';

const shortcuts = {
  GASTO: [
    { code: 'V.001.001', key: 'market', Icon: ShoppingCart },
    { code: 'V.001.002', key: 'dining', Icon: Utensils },
    { code: 'V.002.002', key: 'transit', Icon: Bus },
  ],
  INGRESO: [
    { code: 'L.001.001', key: 'salary', Icon: Wallet },
    { code: 'L.001.004', key: 'bonus', Icon: BadgeEuro },
    { code: 'X.001.001', key: 'sale', Icon: Store },
  ],
} as const;

export function GuidedCategories({ active, type, value, onChange }: {
  active: BudgetPartida[]; type: MovementType; value: string; onChange: (code: string) => void;
}) {
  const { language, t } = useI18n();
  const names = useCatalogNames();
  const copy = guidedMovement[language];
  const choices = shortcuts[type].filter(option =>
    active.some(p => p.type === type && p.code === option.code && names.isOriginalItem(p)));
  if (!choices.length) return null;
  return <div className="guided-categories" role="group" aria-label={t('movement_proposal.categoria')}>
    {sortByLabel(choices, option => copy[option.key], language).map(({ code, key, Icon }) =>
      <button key={code} type="button" aria-pressed={value === code} onClick={() => onChange(code)}>
        <Icon size={18} aria-hidden="true"/><span>{copy[key]}</span>
      </button>)}
  </div>;
}

/** Leave fields mounted so expanding and collapsing never discards edits. */
export function GuidedOptions({ wallet, status, shared, error, children }: {
  wallet?: string; status: string; shared: boolean; error: boolean; children: ReactNode;
}) {
  const { language, t } = useI18n();
  const copy = guidedMovement[language];
  const id = useId();
  // The modal resolves its default account in a layout effect. An initial empty
  // render must not permanently expand the options when there is a default.
  const [requested, setRequested] = useState(false);
  const expanded = requested || !wallet;
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (error) setRequested(true);
  }, [error]);
  function toggle() {
    if (expanded) {
      const invalid = panel.current?.querySelector<HTMLInputElement | HTMLSelectElement>('input:invalid, select:invalid');
      if (invalid) { invalid.reportValidity(); return; }
    }
    setRequested(!expanded);
  }
  return <div className="guided-options">
    <button type="button" aria-expanded={expanded} aria-controls={id} disabled={!wallet} onClick={toggle}>
      <span>{copy.more}<ChevronDown size={16} aria-hidden="true"/></span>
      <span>{wallet ? <>{copy.account} · <strong>{wallet}</strong> · {status}</> : copy.missing}
        {shared && <> · {t('transaction.gasto_compartido')}</>}
      </span>
    </button>
    <div id={id} ref={panel} hidden={!expanded} className="space-y-3"
      onChangeCapture={() => setRequested(true)} onInvalidCapture={() => setRequested(true)}>
      {children}
    </div>
  </div>;
}

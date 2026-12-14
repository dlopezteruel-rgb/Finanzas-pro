import React from 'react';
import { useI18n, I18nText } from '../i18n';

interface Totals {
  open: boolean;
  planned: number | null;
  executed: number;
  count: number;
  invalidCount: number;
  warning?: string;
  carried?: number;
}

export function PlanningNotices({open, planned, invalidCount, warning, carried = 0}: Totals) {
  const { t: uiText, tn: uiCount, formatCents: formatPlanningCents } = useI18n();
  if (planned !== null && !invalidCount && !carried && !warning) return null;
  return <div className="planning-notices">
      {invalidCount > 0 && <p role="alert">{uiCount(open ? "invalidAmountsVisible" : "invalidAmountsHidden",invalidCount)}</p>}
      {planned === null && invalidCount === 0 && <p role="alert">{uiText("planning_section.total_fuera_del_rango_seguro_revisa_los_importes_antes")}</p>}
      {carried>0&&<p><I18nText id="planning_section.incluye_de_arrastres_presupuestarios" values={{ carried: (formatPlanningCents(carried)) }} /></p>}
      {warning && <p className="planning-warning">{warning}</p>}
  </div>;
}

export function PlanningSection({title, children, ...stats}: Totals & {
  title: string;
  children: React.ReactNode;
}) {
  const { t: uiText, tn: uiCount, formatCents: formatPlanningCents } = useI18n();
  const {count, planned, executed} = stats;
  return <section className="planning-card planning-list" aria-label={title}>
    <div className="planning-section-totals">
      <p><I18nText id="planning_section.previsto" values={{ items: uiCount("budgetItems",count), planned: (<strong>{planned === null ? uiText("planning_section.pendiente_de_corregir") : formatPlanningCents(planned)}</strong>) }} /></p>
      <p><I18nText id="planning_section.ejecutado_diferencia" values={{ executed: (<strong>{formatPlanningCents(executed)}</strong>), content: (<strong>{planned ? formatPlanningCents(planned - executed) : '—'}</strong>) }} /></p>
    </div>
    <PlanningNotices {...stats}/>
    <div className="planning-block-content">{children}</div>
  </section>;
}

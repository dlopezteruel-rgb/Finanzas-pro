import React from 'react';
import { useI18n } from '../i18n';
import { paths } from '../app/paths';
export function Brand({ description = false }: { description?: boolean }) {
  const { t } = useI18n();
  return <span className="brand">
    <span className="brand-mark" aria-hidden="true">f.</span>
    <span className="brand-wordmark">FinanZas{description && <span className="brand-description">{t('brand.description')}</span>}</span>
  </span>;
}

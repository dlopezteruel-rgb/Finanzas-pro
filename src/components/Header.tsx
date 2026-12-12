import { useI18n } from '../i18n';
import { LanguageSelector } from './LanguageSelector';
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { Brand } from './Brand';
import { PeriodSelector } from './PeriodSelector';
import { Calendar, Download, Upload, RotateCcw, MoreHorizontal, ChevronDown, Check, Sparkles, Trash2, Sun, Moon } from 'lucide-react';


interface HeaderProps {
  help: React.ReactNode;
  profileSync?: React.ReactNode;
  currentMonthYear: string;
  onChangeMonthYear: (my: string) => void;
  availableMonths: string[];
  totalLiquidBalance: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenNewTransaction: () => void;
  onExportJSON?: () => void;
  onImportJSON?: () => void;
  onOpenRecovery?: () => void;
  onResetDemo: () => void;
 resetLabel?: string;
  onClearAllData: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  help,
  profileSync,
  currentMonthYear,
  onChangeMonthYear,
  availableMonths,
  totalLiquidBalance,
  theme,
  onToggleTheme,
  onOpenNewTransaction,
  onExportJSON,
  onImportJSON,
  onOpenRecovery,
  onResetDemo,
  resetLabel,
  onClearAllData,
}) => {
  const { t } = useI18n();
  const header = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = header.current;
    const app = element?.closest<HTMLElement>('.finance-app');
    if (!element || !app) return;
    // Native status banners and translated text can move the sticky header.
    const update = () => app.style.setProperty('--header-bottom', `${Math.max(0, element.getBoundingClientRect().bottom)}px`);
    const observer = new ResizeObserver(update);
    observer.observe(element);
    observer.observe(document.body);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      app.style.removeProperty('--header-bottom');
    };
  }, []);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuPanel = useRef<HTMLDivElement>(null);
  const [showMenu, setShowMenu] = useState(false);
  useEffect(() => {
    if (!showMenu) return;
    menuPanel.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setShowMenu(false); menuButton.current?.focus(); } };
    document.addEventListener('keydown', close, true);
    return () => document.removeEventListener('keydown', close, true);
  }, [showMenu]);


  return (
    <header ref={header} className="app-header sticky top-0 z-40 border-b">
      <div className="app-shell app-header-inner">
        <span className="header-brand"><Brand description /></span>
        <div className="header-period"><PeriodSelector month={currentMonthYear} periods={availableMonths} onChange={onChangeMonthYear}/></div>
        <div className="header-actions">
          {profileSync}
          {help}
          {/* Theme Toggle Button (Claro / Oscuro) */}
          <button
            onClick={onToggleTheme}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white flex items-center justify-center border border-white/[0.08] transition-all cursor-pointer"
            aria-label={t('theme.switch', { mode: t(theme === 'dark' ? 'theme.light' : 'theme.dark') })}
            title={t('theme.title', { mode: t(theme === 'dark' ? 'theme.light' : 'theme.dark') })}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-300 hover:rotate-45 transition-transform" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-400" />
            )}
          </button>

          {/* Quick Menu Popover Button */}
          <div className="relative">
            <button
              onClick={() => setShowMenu(!showMenu)}
              className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white flex items-center justify-center border border-white/[0.08] transition-colors cursor-pointer"
              ref={menuButton} aria-label={t('options.title')} aria-expanded={showMenu} aria-controls="options-panel"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {/* Dropdown Menu */}
            {showMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowMenu(false)}
                />
                <div id="options-panel" ref={menuPanel} role="region" aria-label={t('options.title')} className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto bg-[#161c2b] border border-white/10 rounded-2xl p-1.5 shadow-2xl z-50 text-xs animate-fadeIn">
                  {onExportJSON && <button
                    onClick={() => {
                      onExportJSON();
                      setShowMenu(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-slate-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    <span>{t('options.export')}</span>
                  </button>}

                  {onImportJSON && <button
                    onClick={() => {
                      onImportJSON();
                      setShowMenu(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-slate-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{t('options.import')}</span>
                  </button>}

                  {onOpenRecovery && <button onClick={() => { onOpenRecovery(); setShowMenu(false); }} className="w-full text-left px-3 py-2 rounded-xl text-slate-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer">
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    <span>{t('options.recovery')}</span>
                  </button>}
                  {(onExportJSON || onImportJSON || onOpenRecovery) && <div className="my-1 border-t border-white/[0.06]" />}

                  <button
                    onClick={() => {
                      onResetDemo();
                      setShowMenu(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-amber-400 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{resetLabel ?? t('options.demo')}</span>
                  </button>

                  <button
                    onClick={() => {
                      onClearAllData();
                      setShowMenu(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('options.clear')}</span>
                  </button>
                  <LanguageSelector />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};

import { useState } from 'react';

export type GuideStep = 'entry' | 'review' | 'budget';
const preference = 'finanzas.ui.beta.first-steps.v1';
const exampleFlag = 'finanzas.ui.beta.started-with-examples';

// This preference is independent of the financial store, backups and account IDs.
function readStep(): GuideStep | null {
  try {
    const value = localStorage.getItem(preference);
    if (value === 'entry' || value === 'review' || value === 'budget') return value;
  } catch { /* Optional preference. */ }
  return null;
}

export function useGuide(enabled: boolean) {
  const [step, setStep] = useState<GuideStep | null>(() => enabled ? readStep() : null);
  const [examples, setExamples] = useState(() => {
    try { return enabled && localStorage.getItem(exampleFlag)==='yes'; }
    catch { return false; }
  });
  const [help, setHelp] = useState<'context'|'tools'|null>(null);
  const [suggestedCode, setSuggestedCode] = useState<string>();
  const move = (next: GuideStep | null, code?: string) => {
    if (!enabled) return;
    setStep(next);
    setSuggestedCode(code);
    try {
      if (next) localStorage.setItem(preference,next);
      else localStorage.removeItem(preference);
    } catch { /* The guide still works for the current visit. */ }
  };
  // Only after setup or an explicitly confirmed replacement, never on a preview.
  const begin = (next: GuideStep | null) => {
    if (!enabled) return;
    move(next);
    setExamples(next==='review');
    try {
      if (next==='review') localStorage.setItem(exampleFlag,'yes');
      else localStorage.removeItem(exampleFlag);
    } catch { /* Optional preference. */ }
  };
  return {step, move, help, setHelp, suggestedCode, examples, begin};
}

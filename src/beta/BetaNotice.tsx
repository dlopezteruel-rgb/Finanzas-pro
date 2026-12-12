import { useEffect, useState } from 'react';
import { Copy, Download, MessageSquareText, Share2, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { compactMessages } from '../i18n/compactMessages';
import type { NavTab } from '../components/Navigation';
import { Overlay } from '../components/Overlay';
import './feedback.css';

const messages = {
  es: {
    local: 'Solo local', reminder: 'Recuerda guardar una copia semanal. El JSON contiene tus datos sin cifrar.',
    label: 'Beta', notice: 'Datos en este navegador', backup: 'Descargar copia de seguridad', short: 'Copia',
    feedback: 'Comentarios', screen: 'Pantalla', category: 'Tipo de comentario',
    categories: ['Sugerencia', 'Error', 'Dificultad de uso', 'Me resulta útil'],
    prompt: '¿Qué intentabas hacer y cómo te fue?',
    hint: 'Omite datos personales y financieros. Comparte el comentario con quien te invitó.',
    copy: 'Copiar comentario', copied: 'Comentario copiado', manual: 'Selecciona y copia el texto.',
    share: 'Compartir', unavailable: 'Puedes copiar el comentario y enviarlo por tu cuenta.',
  },
  en: {
    local: 'Local only', reminder: 'Remember to save a weekly backup. The JSON file contains your unencrypted data.',
    label: 'Beta', notice: 'Data in this browser', backup: 'Download backup', short: 'Backup',
    feedback: 'Feedback', screen: 'Screen', category: 'Feedback type',
    categories: ['Suggestion', 'Bug', 'Hard to use', 'Helpful feature'],
    prompt: 'What did you try to do and how did it go?',
    hint: 'Leave out personal and financial details. Share your feedback with the person who invited you.',
    copy: 'Copy feedback', copied: 'Feedback copied', manual: 'Select and copy the text.',
    share: 'Share', unavailable: 'You can copy your feedback and send it yourself.',
  },
  fr: {
    local: 'En local', reminder: 'Pensez à enregistrer une copie chaque semaine. Le fichier JSON contient vos données non chiffrées.',
    label: 'Bêta', notice: 'Données dans ce navigateur', backup: 'Télécharger la sauvegarde', short: 'Sauvegarde',
    feedback: 'Avis', screen: 'Écran', category: 'Type d’avis',
    categories: ['Suggestion', 'Erreur', 'Difficile à utiliser', 'Fonction utile'],
    prompt: 'Que vouliez-vous faire et comment cela s’est-il passé ?',
    hint: 'Omettez les données personnelles et financières. Partagez votre avis avec la personne qui vous a invité.',
    copy: 'Copier mon avis', copied: 'Avis copié', manual: 'Sélectionnez et copiez le texte.',
    share: 'Partager', unavailable: 'Vous pouvez copier votre avis et l’envoyer vous-même.',
  },
  it: {
    local: 'In locale', reminder: 'Salva una copia ogni settimana. Il file JSON contiene i tuoi dati non cifrati.',
    label: 'Beta', notice: 'Dati in questo browser', backup: 'Scarica copia di sicurezza', short: 'Copia',
    feedback: 'Commenti', screen: 'Schermata', category: 'Tipo di commento',
    categories: ['Suggerimento', 'Errore', 'Difficile da usare', 'Funzione utile'],
    prompt: 'Cosa cercavi di fare e come è andata?',
    hint: 'Ometti i dati personali e finanziari. Condividi il commento con chi ti ha invitato.',
    copy: 'Copia commento', copied: 'Commento copiato', manual: 'Seleziona e copia il testo.',
    share: 'Condividi', unavailable: 'Puoi copiare il commento e inviarlo personalmente.',
  },
  pt: {
    local: 'Só local', reminder: 'Guarde uma cópia semanal. O ficheiro JSON contém os seus dados não encriptados.',
    label: 'Beta', notice: 'Dados neste navegador', backup: 'Descarregar cópia de segurança', short: 'Cópia',
    feedback: 'Comentários', screen: 'Ecrã', category: 'Tipo de comentário',
    categories: ['Sugestão', 'Erro', 'Dificuldade de uso', 'Funcionalidade útil'],
    prompt: 'O que tentou fazer e como correu?',
    hint: 'Omita os dados pessoais e financeiros. Partilhe o comentário com quem o convidou.',
    copy: 'Copiar comentário', copied: 'Comentário copiado', manual: 'Selecione e copie o texto.',
    share: 'Partilhar', unavailable: 'Pode copiar o comentário e enviá-lo diretamente.',
  },
};

// A local reminder only. A download request cannot prove the user kept the file.
const nextReminder = 'finanzas.ui.beta.next-reminder';
function postponeReminder() {
  try { localStorage.setItem(nextReminder, String(Date.now() + 7 * 86400000)); }
  catch { /* Optional display preference. */ }
}

interface BetaNoticeProps {
  onBackup: () => void;
  screen: NavTab;
  planning: boolean;
}

export function BetaNotice({ onBackup, screen, planning }: BetaNoticeProps) {
  const { language, t } = useI18n();
  const text = messages[language];
  const compact = compactMessages(language);
  const sections = {
    dashboard: t('nav.home'), transactions: t('nav.movements'),
    budgets: compact.budget, planning: compact.planning, wallets: t('nav.accounts'),
    contacts: t('nav.contacts'), loans: t('nav.debts'), assistant: t('nav.assistant'),
  };
  const current = screen === 'budgets' && planning ? 'planning' : screen;
  const [section, setSection] = useState<keyof typeof sections>(current);
  const [category, setCategory] = useState(0);
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [remind, setRemind] = useState(false);
  useEffect(() => {
    function checkReminder() {
      try {
        const due = Number(localStorage.getItem(nextReminder));
        if (!due) postponeReminder();
        setRemind(due > 0 && due <= Date.now());
      } catch { /* A reminder must never block access to the data. */ }
    }
    checkReminder();
    window.addEventListener('focus', checkReminder);
    return () => window.removeEventListener('focus', checkReminder);
  }, []);
  function dismissReminder() {
    postponeReminder();
    setRemind(false);
  }
  const [status, setStatus] = useState<'copied' | 'manual' | 'unavailable' | null>(null);
  // Only the two public labels and the tester's own words leave the dialog.
  const message = ['FinanZas ' + text.label, sections[section], text.categories[category]].join(' · ') + '\n' + comment.trim();
  function showFeedback() {
    if (!comment.trim()) setSection(current);
    setOpen(true);
  }
  function close() {
    setOpen(false);
    setStatus(null);
  }
  async function copyComment() {
    try {
      await navigator.clipboard.writeText(message);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }
  async function shareComment() {
    setStatus(null);
    try {
      await navigator.share({ text: message });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setStatus('unavailable');
    }
  }
  return (
    <>
    <aside className="beta-notice">
      <strong>{text.label}</strong>
      <span><span className="beta-backup-long">{text.notice}</span><span className="beta-backup-short">{text.local}</span></span>
      <button type="button" aria-label={text.backup} title={text.backup} onClick={onBackup}>
        <Download size={16} /><span className="beta-backup-long">{text.backup}</span>
        <span className="beta-backup-short">{text.short}</span>
      </button>
      <button type="button" aria-label={text.feedback} title={text.feedback} aria-haspopup="dialog" onClick={showFeedback}>
        <MessageSquareText size={16} /><span>{text.feedback}</span>
      </button>
      {open && (
        <Overlay title={text.feedback} onClose={close}>
          <section className="beta-feedback" role="dialog" aria-modal="true">
            <div className="compact-heading">
              <h2>{text.feedback}</h2>
              <button type="button" className="compact-icon" onClick={close} aria-label={compact.close}><X size={18} /></button>
            </div>
            <div className="beta-target">
              <label>{text.screen}
                <select value={section} onChange={event => {
                  setSection(event.target.value as keyof typeof sections);
                  setStatus(null);
                }}>
                  {Object.entries(sections).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              <label>{text.category}
                <select value={category} onChange={event => {
                  setCategory(Number(event.target.value));
                  setStatus(null);
                }}>
                  {text.categories.map((name, id) => <option key={name} value={id}>{name}</option>)}
                </select>
              </label>
            </div>
            <label htmlFor="beta-comment">{text.prompt}</label>
            <textarea id="beta-comment" aria-describedby="beta-hint" rows={4} maxLength={1500} value={comment}
              onChange={event => { setComment(event.target.value); setStatus(null); }} />
            <p id="beta-hint">{text.hint}</p>
            <div className="beta-feedback-actions">
              <button type="button" className="button-primary" disabled={!comment.trim()} onClick={copyComment}>
                <Copy size={16} />{text.copy}
              </button>
              {typeof navigator.share === 'function' && (
                <button type="button" className="button-secondary" disabled={!comment.trim()} onClick={shareComment}>
                  <Share2 size={16} />{text.share}
                </button>
              )}
            </div>
            <span role="status">{status && text[status]}</span>
            {status === 'manual' && <textarea readOnly aria-label={text.manual} value={message}
              rows={3} onFocus={event => event.target.select()} />}
          </section>
        </Overlay>
      )}
    </aside>
    {remind && <aside className="beta-reminder">
      <span>{text.reminder}</span>
      <button type="button" onClick={dismissReminder} aria-label={compact.close}><X size={17}/></button>
    </aside>}
    </>
  );
}

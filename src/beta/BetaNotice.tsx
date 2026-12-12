import { useRef, useState } from 'react';
import { Download, MessageSquareText, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { Overlay } from '../components/Overlay';

const messages = {
  es: {
    label: 'Beta', notice: 'Solo datos ficticios. Al recargar se reinicia.',
    download: 'Descargar beta', feedback: 'Comentarios', close: 'Cerrar',
    prompt: '¿Qué intentabas hacer y qué mejorarías?',
    hint: 'Copia el comentario y envíaselo a quien te invitó. Omite datos personales.',
    copy: 'Copiar comentario', copied: 'Copiado', manual: 'Selecciona y copia el texto.',
  },
  en: {
    label: 'Beta', notice: 'Sample data only. Refresh to reset.',
    download: 'Download beta', feedback: 'Feedback', close: 'Close',
    prompt: 'What did you try to do and what would you improve?',
    hint: 'Copy your feedback and send it to the person who invited you. Leave out personal data.',
    copy: 'Copy feedback', copied: 'Copied', manual: 'Select and copy the text.',
  },
  fr: {
    label: 'Bêta', notice: 'Données fictives. Actualisez pour réinitialiser.',
    download: 'Télécharger la bêta', feedback: 'Avis', close: 'Fermer',
    prompt: 'Que vouliez-vous faire et que peut-on améliorer ?',
    hint: 'Copiez votre avis et envoyez-le à la personne qui vous a invité. Omettez les données personnelles.',
    copy: 'Copier mon avis', copied: 'Copié', manual: 'Sélectionnez et copiez le texte.',
  },
  it: {
    label: 'Beta', notice: 'Dati fittizi. Ricarica per ricominciare.',
    download: 'Scarica la beta', feedback: 'Commenti', close: 'Chiudi',
    prompt: 'Cosa cercavi di fare e cosa miglioreresti?',
    hint: 'Copia il commento e invialo a chi ti ha invitato. Ometti i dati personali.',
    copy: 'Copia commento', copied: 'Copiato', manual: 'Seleziona e copia il testo.',
  },
  pt: {
    label: 'Beta', notice: 'Dados fictícios. Recarregue para recomeçar.',
    download: 'Descarregar beta', feedback: 'Comentários', close: 'Fechar',
    prompt: 'O que tentou fazer e o que melhoraria?',
    hint: 'Copie o comentário e envie-o a quem o convidou. Omita dados pessoais.',
    copy: 'Copiar comentário', copied: 'Copiado', manual: 'Selecione e copie o texto.',
  },
};

export function BetaNotice() {
  const { language } = useI18n();
  const text = messages[language];
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [copyResult, setCopyResult] = useState<'copied' | 'manual' | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const close = () => {
    setOpen(false);
    setCopyResult(null);
  };
  async function copyComment() {
    try {
      await navigator.clipboard.writeText(comment.trim());
      setCopyResult('copied');
    } catch {
      input.current?.focus();
      input.current?.select();
      setCopyResult('manual');
    }
  }
  return (
    <aside className="beta-notice">
      <strong>{text.label}</strong>
      <span>{text.notice}</span>
      {(location.protocol === 'https:' || location.protocol === 'http:') && (
        <a href="./" download="FinanZas-Beta.html" aria-label={text.download} title={text.download}>
          <Download size={16} /><span>{text.download}</span>
        </a>
      )}
      <button type="button" aria-label={text.feedback} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <MessageSquareText size={16} /><span>{text.feedback}</span>
      </button>
      {open && (
        <Overlay title={text.feedback} onClose={close}>
          <section className="beta-feedback" role="dialog" aria-modal="true">
            <div className="compact-heading">
              <h2>{text.feedback}</h2>
              <button type="button" className="compact-icon" onClick={close} aria-label={text.close}><X size={18} /></button>
            </div>
            <label htmlFor="beta-comment">{text.prompt}</label>
            <textarea id="beta-comment" ref={input} data-autofocus rows={5} maxLength={1500} value={comment}
              onChange={event => { setComment(event.target.value); setCopyResult(null); }} />
            <p>{text.hint}</p>
            <div className="compact-heading">
              <button className="button-primary" disabled={!comment.trim()} onClick={copyComment}>{text.copy}</button>
              <span role="status">{copyResult && text[copyResult]}</span>
            </div>
          </section>
        </Overlay>
      )}
    </aside>
  );
}

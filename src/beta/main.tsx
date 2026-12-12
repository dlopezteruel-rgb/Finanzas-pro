import { createRoot } from 'react-dom/client';
import App from '../App';
import { I18nProvider } from '../i18n';
import { webFinanceBinding } from '../platform/financeBinding';
import { browserExportText, PlatformProvider, type PlatformServices } from '../platform/services';
import { Welcome, emptyData, setupMessages } from './Welcome';
import { BetaNotice } from './BetaNotice';
import '../styles/tokens.css';
import '../index.css';
import '../responsive.css';
import '../styles/experience.css';
import '../styles/compact.css';
import './beta.css';

const services: PlatformServices = {
  prototype: false,
  finance: webFinanceBinding,
  canImport: true,
  assistantEndpoint: null,
  exportText: browserExportText,
  registerBack: () => () => {},
  notify: () => {},
};

const root = document.getElementById('root')!;
if (location.protocol === 'file:' || !globalThis.crypto?.randomUUID || !globalThis.structuredClone) {
  root.textContent = 'Para probar FinanZas abre el enlace en un navegador actualizado con HTTPS.';
} else {
  createRoot(root).render(
    <PlatformProvider value={services}>
      <I18nProvider>
        <App beta={{ empty: emptyData(), Welcome, Notice: BetaNotice, setupMessages }} />
      </I18nProvider>
    </PlatformProvider>,
  );
}

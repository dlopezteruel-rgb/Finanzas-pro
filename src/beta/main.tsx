import { createRoot } from 'react-dom/client';
import App from '../App';
import { I18nProvider } from '../i18n';
import { memoryFinanceStorage } from '../platform/financeBinding';
import { browserExportText, PlatformProvider, type PlatformServices } from '../platform/services';
import { betaSample } from './sample';
import { BetaNotice } from './BetaNotice';
import '../styles/tokens.css';
import '../index.css';
import '../responsive.css';
import '../styles/experience.css';
import '../styles/compact.css';
import './beta.css';

// Each document owns its store. The queue only serializes writes inside this tab.
const storage = memoryFinanceStorage();
let pending = Promise.resolve();
const services: PlatformServices = {
  prototype: true,
  finance: {
    permanence: 'disposable-session',
    getStorage: () => storage,
    exclusive(write) {
      const task = pending.then(write);
      pending = task.then(() => undefined, () => undefined);
      return task;
    },
    supportError: () => '',
    subscribe: () => () => {},
  },
  canImport: false,
  assistantEndpoint: null,
  exportText: browserExportText,
  registerBack: () => () => {},
  notify: () => {},
};

const root = document.getElementById('root')!;
if (!globalThis.crypto?.randomUUID || !globalThis.structuredClone) {
  root.textContent = 'Para probar FinanZas abre el enlace en un navegador actualizado con HTTPS.';
} else {
  const sample = betaSample();
  createRoot(root).render(
    <PlatformProvider value={services}>
      <I18nProvider requested="es">
        <App preview={{ sample, notice: <BetaNotice /> }} />
      </I18nProvider>
    </PlatformProvider>,
  );
}

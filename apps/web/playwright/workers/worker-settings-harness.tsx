// Isolated browser fixture for the real settings panel and worker studio.
import i18n from 'i18next';
import { createRoot } from 'react-dom/client';
import { initReactI18next } from 'react-i18next';

import en from '../../src/@types/translations/en.json';
import fa from '../../src/@types/translations/fa.json';
import { WorkerSettingsPanel } from '../../src/components/app/settings/WorkerSettingsPanel';
import '../../src/styles/global.css';

const params = new URLSearchParams(location.search);
const language = params.get('lang') === 'fa' ? 'fa' : 'en';
document.documentElement.lang = language;
document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr';
document.documentElement.setAttribute('data-dark-mode', String(params.get('mode') === 'dark'));

void i18n.use(initReactI18next).init({
  lng:language, fallbackLng:'en', initImmediate:false,
  resources:{ en:{ translation:en }, fa:{ translation:fa } }, interpolation:{ escapeValue:false },
});
createRoot(document.getElementById('root')!).render(
  <div style={{ display:'flex', height:'100dvh', width:'100%', overflow:'hidden' }}
    className='border border-border-primary bg-surface-primary'>
    <WorkerSettingsPanel workspaceId='test-workspace' onManageAIAccount={() => { document.body.dataset.manageAi = 'true'; }} />
  </div>
);

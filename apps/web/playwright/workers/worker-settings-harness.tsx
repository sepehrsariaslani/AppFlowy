// Isolated browser fixture for the real settings panel and worker studio.
import { createInstance } from 'i18next';
import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';

import en from '../../src/@types/translations/en.json';
import fa from '../../src/@types/translations/fa.json';
import { WorkerSettingsPanel } from '../../src/components/app/settings/WorkerSettingsPanel';
import { AuthInternalContext } from '../../src/components/app/contexts/AuthInternalContext';
import { AFConfigContext } from '../../src/components/main/app.hooks';
import { i18nInstance } from '../../src/i18n/config';
import '../../src/styles/global.css';

const params = new URLSearchParams(location.search);
const language = params.get('lang') === 'fa' ? 'fa' : 'en';

document.documentElement.setAttribute('data-dark-mode', String(params.get('mode') === 'dark'));

const testI18n = createInstance();

void testI18n.use(initReactI18next).init({
  lng:language, fallbackLng:'en', initImmediate:false,
  resources:{ en:{ translation:en }, fa:{ translation:fa } }, interpolation:{ escapeValue:false },
});

const SettingsDialog = lazy(() => import('../../src/components/app/settings/Settings')
  .then(module => ({ default:module.SettingsDialog })));
const languageReady = i18nInstance.isInitialized ? Promise.resolve() : new Promise<void>(resolve => {
  i18nInstance.on('initialized', () => resolve());
});

void languageReady.then(() => i18nInstance.changeLanguage(language)).then(() => {
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr';

  createRoot(document.getElementById('root')!).render(<I18nextProvider i18n={testI18n}>
  {(
  params.get('shell') === '1' ? <AFConfigContext.Provider value={{
    isAuthenticated:true,updateCurrentUser:async () => undefined,
    openLoginModal:() => { document.body.dataset.loginRequested='true'; },
  }}><AuthInternalContext.Provider value={{
    currentWorkspaceId:'test-workspace',isAuthenticated:true,onChangeWorkspace:async () => undefined,
  }}><MemoryRouter><Suspense fallback={null}>
    <SettingsDialog open onClose={() => { document.body.dataset.settingsClosed='true'; }} />
  </Suspense></MemoryRouter></AuthInternalContext.Provider></AFConfigContext.Provider> :
  <div style={{ display:'flex', height:'100dvh', width:'100%', overflow:'hidden' }}
    className='border border-border-primary bg-surface-primary'>
    <WorkerSettingsPanel workspaceId='test-workspace' onManageAIAccount={() => { document.body.dataset.manageAi = 'true'; }} />
  </div>
  )}
</I18nextProvider>);
});

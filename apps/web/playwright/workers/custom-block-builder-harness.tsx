import { createInstance } from 'i18next';
import { createRoot } from 'react-dom/client';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import en from '../../src/@types/translations/en.json';
import fa from '../../src/@types/translations/fa.json';
import { WorkerPicker } from '../../src/components/workers/WorkerPicker';
import { CustomBlockBuilder } from '../../src/components/workers/CustomBlockBuilder';
import '../../src/styles/global.css';

const params = new URLSearchParams(location.search);
const language = params.get('lang') === 'fa' ? 'fa' : 'en';

document.documentElement.lang = language;
document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr';
document.documentElement.dataset.darkMode = String(params.get('mode') === 'dark');

const i18n = createInstance();

void i18n.use(initReactI18next).init({lng:language, fallbackLng:'en', initImmediate:false,
  resources:{en:{translation:en},fa:{translation:fa}}, interpolation:{escapeValue:false}}).then(() => {
  createRoot(document.getElementById('root')!).render(<I18nextProvider i18n={i18n}>
    <main className='h-screen bg-background-primary text-text-primary'>
      {params.get('kind') === 'view' ? <CustomBlockBuilder
        target={{workspaceId:'test-workspace',pageId:'test-page',blockId:'view:test-db',kind:'customView',
          targetId:'test-db',placement:'view',onCreated:id => { document.body.dataset.installed = id; }}}
        onClose={() => { document.body.dataset.closed = 'true'; }} onDirtyChange={() => {}} /> :
      <WorkerPicker open presentation='panel' workspaceId='test-workspace' kind='customBlock' targetType='page' targetId='test-page'
        onClose={() => { document.body.dataset.closed = 'true'; }}
        onCreated={id => { document.body.dataset.installed = id; }} />}
    </main>
  </I18nextProvider>);
});

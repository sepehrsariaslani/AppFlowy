import { createInstance } from 'i18next';
import { createRoot } from 'react-dom/client';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { BrowserRouter } from 'react-router-dom';

import en from '../../src/@types/translations/en.json';
import fa from '../../src/@types/translations/fa.json';
import { AuthInternalContext } from '../../src/components/app/contexts/AuthInternalContext';
import { CustomBlockBuilder } from '../../src/components/workers/CustomBlockBuilder';
import { CustomPageBuilder } from '../../src/components/workers/CustomPageBuilder';
import { CustomPageBuilderContext } from '../../src/components/workers/CustomPageBuilderContext';
import '../../src/styles/global.css';

const params = new URLSearchParams(location.search);
const language = params.get('lang') === 'fa' ? 'fa' : 'en';

document.documentElement.lang = language;
document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr';
document.documentElement.dataset.darkMode = String(params.get('mode') === 'dark');

const i18n = createInstance();
const common = {
  workspaceId:'test-workspace', pageId:'test-page',
  onCreated:(id:string) => { document.body.dataset.installed = id; },
};
const target = params.get('kind') === 'view'
  ? {...common,kind:'customView' as const,blockId:'view:test-db',targetId:'test-db',placement:'view' as const}
  : {...common,kind:'customBlock' as const,blockId:'test-block'};

void i18n.use(initReactI18next).init({lng:language, fallbackLng:'en', initImmediate:false,
  resources:{en:{translation:en},fa:{translation:fa}}, interpolation:{escapeValue:false}}).then(() => {
  createRoot(document.getElementById('root')!).render(<I18nextProvider i18n={i18n}>
    <BrowserRouter><AuthInternalContext.Provider value={{currentWorkspaceId:'test-workspace',
      isAuthenticated:true,onChangeWorkspace:async () => {}}}>
      <main className='h-screen bg-background-primary text-text-primary'>
        {params.get('kind') === 'page' ? <CustomPageBuilderContext.Provider value={{
          open:() => {},close:() => {},markInstalled:() => {},
          setPreview:preview => { if (preview) document.body.dataset.preview = preview.id; },
        }}><CustomPageBuilder target={common} onClose={() => { document.body.dataset.closed = 'true'; }} />
        </CustomPageBuilderContext.Provider> : <CustomBlockBuilder target={target}
          chatId={params.get('existing') ? 'existing-chat' : undefined}
          onClose={() => { document.body.dataset.closed = 'true'; }} onDirtyChange={() => {}} />}
      </main>
    </AuthInternalContext.Provider></BrowserRouter>
  </I18nextProvider>);
});

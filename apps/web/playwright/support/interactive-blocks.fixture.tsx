import EventEmitter from 'events';

import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import * as Y from 'yjs';

import { initAPIService } from '@/application/services/js-services/http/core';
import { yDocToSlateContent } from '@/application/slate-yjs/utils/convert';
import { initializeDocumentStructure } from '@/application/slate-yjs/utils/yjs';
import { View, ViewLayout, YDoc } from '@/application/types';
import { Editor } from '@/components/editor';
import { AFConfigContext } from '@/components/main/app.hooks';
import AppTheme from '@/components/main/AppTheme';
import { i18nInstance } from '@/i18n/config';
import fa from '@/@types/translations/fa.json';
import '@/styles/global.css';

initAPIService({ baseURL: location.origin, gotrueURL: location.origin, wsURL: '' });
const doc = new Y.Doc() as YDoc;
const key = 'interactive-blocks-fixture';
const saved = localStorage.getItem(key);
if (saved) Y.applyUpdate(doc, new Uint8Array(JSON.parse(saved)));
else initializeDocumentStructure(doc, true);
const events = new EventEmitter();

function Fixture() {
  const [ready, setReady] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [snapshot, setSnapshot] = useState('');
  useEffect(() => {
    const update = () => {
      localStorage.setItem(key, JSON.stringify([...Y.encodeStateAsUpdate(doc)]));
      setSnapshot(JSON.stringify(yDocToSlateContent(doc)?.children ?? []));
    };
    doc.on('update', update); update();
    return () => { doc.off('update', update); };
  }, []);
  return <MemoryRouter><AFConfigContext.Provider value={{
    isAuthenticated: false, openLoginModal: () => undefined, updateCurrentUser: async () => undefined,
  }}>
    <main className='h-screen overflow-y-auto bg-surface-primary p-10 text-text-primary' dir='rtl'>
      <label><input type='checkbox' checked={readOnly} onChange={event => setReadOnly(event.target.checked)} /> فقط خواندنی</label>
      <Editor doc={doc} workspaceId='00000000-0000-4000-8000-000000000001'
        viewId='00000000-0000-4000-8000-000000000002' readOnly={readOnly} eventEmitter={events}
        addPage={async () => ({ view_id: 'fixture-page' })}
        loadViewMeta={async view_id => ({ view_id, name: 'صفحه', layout: ViewLayout.Document } as View)}
        openPageModal={() => undefined} onEditorConnected={() => setReady(true)} />
      <output hidden data-testid='interactive-snapshot' data-ready={ready}>{snapshot}</output>
    </main>
  </AFConfigContext.Provider></MemoryRouter>;
}

document.documentElement.dir = 'rtl';
document.documentElement.lang = 'fa';
i18nInstance.addResourceBundle('fa', 'translation', fa, true, true);
void i18nInstance.changeLanguage('fa').then(() => createRoot(document.getElementById('root')!).render(<AppTheme><Fixture /></AppTheme>));

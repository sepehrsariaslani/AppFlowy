import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';

import { useAppViewId } from '@/components/app/app.hooks';

import { CustomBlockBuilderContext, type CustomBuilderTarget } from './CustomBlockBuilderContext';

const CustomBlockBuilder = lazy(() => import('./CustomBlockBuilder').then(module => ({ default: module.CustomBlockBuilder })));

export function CustomBlockBuilderProvider({ children, openModalViewId }: { children: ReactNode; openModalViewId?: string }) {
  const viewId = useAppViewId();
  const { t } = useTranslation();
  const dirty = useRef(false);
  const [activeChat,setActiveChat] = useState<string>();
  const [session, setSession] = useState<{ target: CustomBuilderTarget; viewId?: string; modalId?: string; chatId?: string }>();
  const mayDiscard = useCallback(() => !dirty.current || window.confirm(t('workerPlatform.blockBuilderCloseNotice')), [t]);
  const clear = useCallback(() => { dirty.current = false; setSession(undefined); }, []);
  const close = useCallback((force = false) => {
    if (!force && !mayDiscard()) return false;
    clear();
    return true;
  }, [clear,mayDiscard]);
  const open = useCallback((target: CustomBuilderTarget) => {
    if (session?.target.workspaceId === target.workspaceId && session.target.blockId === target.blockId &&
        session.target.pageId === target.pageId) return;
    if (!mayDiscard()) return;
    dirty.current = false;
    setSession({ target, viewId, modalId:openModalViewId,chatId:activeChat });
  }, [session,viewId,openModalViewId,mayDiscard,activeChat]);
  const setDirty = useCallback((value: boolean) => { dirty.current = value; }, []);

  useEffect(() => {
    if (session && (session.viewId !== viewId || session.modalId !== openModalViewId)) clear();
  }, [session, openModalViewId, viewId, clear]);

  const value = useMemo(() => ({ target:session?.target, open, close,setActiveChat }), [session, open, close]);

  const builder = session && <Suspense fallback={null}>
    <CustomBlockBuilder key={session.target.workspaceId + ':' + session.target.pageId + ':' + session.target.blockId}
      target={session.target} chatId={session.chatId} elevated={Boolean(session.modalId)} onClose={clear} onDirtyChange={setDirty} />
  </Suspense>;
  // A page dialog hides its DOM siblings from assistive technology. Keep the
  // chat panel inside that dialog while editing a page in the dialog.
  const modalHost = session?.modalId ? document.getElementById('appflowy-page-dialog') : null;

  return <CustomBlockBuilderContext.Provider value={value}>
    {children}
    {session?.modalId ? (modalHost && builder ? createPortal(builder, modalHost) : null) : builder}
  </CustomBlockBuilderContext.Provider>;
}

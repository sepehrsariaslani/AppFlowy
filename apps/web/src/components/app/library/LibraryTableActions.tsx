import { Plus, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { getTokenParsed } from '@/application/session/token';
import { ViewLayout } from '@/application/types';
import { isSpaceView } from '@/application/view-utils';
import { useAppOperations, useAppOutline, useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { useViewActionPermissions } from '@/components/app/view-actions/useViewActionPermissions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import { NativeDatabaseLibraryContext } from './NativeDatabaseLibraryContext';
import { syncNativeLibrary, trashNativeLibraryDatabases } from './native-database-library';

export function LibraryTableActions({ native = false, viewId, children, onCreated }: { native?: boolean; viewId?: string; children?: ReactNode; onCreated?: () => void }) {
  const { t } = useTranslation();
  const translateRef = useRef(t);

  translateRef.current = t;
  const workspace = useCurrentWorkspaceId();
  const outline = useAppOutline();
  const { addPage } = useAppOperations();
  const [open, setOpen] = useState(false);
  const [spaceId, setSpaceId] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const active = useRef(true);
  const scope = JSON.stringify([workspace, getTokenParsed()?.user.id]);
  const scopeRef = useRef(scope);

  scopeRef.current = scope;
  const pending = useRef(false);

  useEffect(() => {
    active.current = true;
    setOpen(false);
    setBusy(false);
    setRefreshing(false);
    setName('');
    setSpaceId('');
    return () => { active.current = false; };
  }, [scope]);

  const spaces = (outline ?? []).filter(isSpaceView);
  const space = spaces.find((view) => view.view_id === spaceId);
  const permission = useViewActionPermissions(space, open);
  const canCreate = Boolean(space && !space.is_locked && permission.hasLoadedViewActionPermissions &&
    !permission.isLoadingViewActionPermissions && permission.canCreateViewActions);

  useEffect(() => {
    if (!native || !workspace) return;
    let active = true;

    setRefreshing(true);
    void syncNativeLibrary(workspace).then((id) => {
      if (!id && active) throw new Error('Library unavailable');
    }).catch(() => {
      if (active) toast.error(translateRef.current('databaseLibrary.indexRefreshFailed'));
    }).finally(() => {
      if (active) setRefreshing(false);
    });
    return () => { active = false; };
  }, [native, workspace, scope]);

  const createTable = async () => {
    if (!workspace || !addPage || !space || !canCreate || !name.trim() || pending.current) return;
    const user = getTokenParsed()?.user.id;

    if (!user) return;
    pending.current = true;
    setBusy(true);
    try {
      await addPage(space.view_id, {
        layout: ViewLayout.Grid, name: name.trim(), prev_view_id: space.children?.at(-1)?.view_id,
      });
      if (!active.current || scopeRef.current !== scope || getTokenParsed()?.user.id !== user) return;
      setOpen(false);
      setName('');
      setSpaceId('');
      onCreated?.();
      if (native) {
        try {
          await syncNativeLibrary(workspace);
        } catch {
          if (active.current && scopeRef.current === scope) toast.error(t('databaseLibrary.indexRefreshFailed'));
        }
      }
    } catch {
      if (active.current && scopeRef.current === scope) toast.error(t('databaseLibrary.createTableFailed'));
    } finally {
      pending.current = false;
      if (active.current && scopeRef.current === scope) setBusy(false);
    }
  };

  const refresh = async () => {
    if (!workspace || refreshing) return;
    setRefreshing(true);
    try {
      const id = await syncNativeLibrary(workspace);

      if (!id && active.current) toast.error(t('databaseLibrary.indexRefreshFailed'));
    } catch {
      if (active.current && scopeRef.current === scope) toast.error(t('databaseLibrary.indexRefreshFailed'));
    } finally {
      if (active.current) setRefreshing(false);
    }
  };

  const openNewDatabase = () => {
    setSpaceId('');
    setName('');
    setOpen(true);
  };

  const trashDatabases = async (rowIds: string[]) => {
    if (!native || !workspace) throw new Error('Library unavailable');
    const result = await trashNativeLibraryDatabases(workspace, rowIds);

    if (result.failedRowIds.length) toast.error(t('databaseLibrary.deleteSomeFailed'));
    return result.trashedRowIds;
  };

  return <NativeDatabaseLibraryContext.Provider value={native && viewId ? {
    viewId, createDatabase: openNewDatabase, trashDatabases,
  } : null}>
    <div className='flex min-w-0 flex-1 flex-col'>
      <div className='flex flex-wrap items-center gap-2 px-6 pt-4'>
      {native && workspace && <>
        <Button type='button' variant='ghost' size='sm' disabled={refreshing} onClick={() => void refresh()}>
          <RefreshCw aria-hidden className='size-4' />{t('databaseLibrary.refresh')}
        </Button>
        {refreshing && <span role='status' className='text-sm text-text-secondary'>{t('databaseLibrary.indexing')}</span>}
      </>}
      <Button type='button' variant={native ? 'outline' : 'default'} size='sm' disabled={!workspace || !addPage}
        onClick={openNewDatabase}>
        <Plus aria-hidden className='size-4' />{t('databaseLibrary.newTable')}
      </Button>
      </div>
      {children}
    </div>
    <Dialog open={open} onOpenChange={(value) => { if (!pending.current) setOpen(value); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t('databaseLibrary.newTable')}</DialogTitle></DialogHeader>
        <form className='flex flex-col gap-4' onSubmit={(event) => { event.preventDefault(); void createTable(); }}>
          <label className='flex flex-col gap-1 text-sm text-text-primary'>
            {t('databaseLibrary.name')}
            <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
          </label>
          <label className='flex flex-col gap-1 text-sm text-text-primary'>
            {t('databaseLibrary.space')}
            <select className='rounded-300 border border-border-primary bg-surface-primary p-2 text-text-primary'
              value={spaceId} onChange={(event) => setSpaceId(event.target.value)} required>
              <option value=''>{t('databaseLibrary.chooseSpace')}</option>
              {spaces.map((item) => <option key={item.view_id} value={item.view_id}>{item.name}</option>)}
            </select>
          </label>
          {space && permission.hasLoadedViewActionPermissions && !permission.isLoadingViewActionPermissions && !canCreate &&
            <p role='alert' className='text-sm text-text-error'>{t('databaseLibrary.noCreateAccess')}</p>}
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='ghost' disabled={busy} onClick={() => setOpen(false)}>{t('button.cancel')}</Button>
            <Button type='submit' disabled={!canCreate || !name.trim() || busy || !addPage} loading={busy}>{t('databaseLibrary.newTable')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </NativeDatabaseLibraryContext.Provider>;
}

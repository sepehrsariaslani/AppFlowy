import { Dialog } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { v4 as uuidv4 } from 'uuid';

import { AccessService, PageService, ViewService } from '@/application/services/domains';
import { getView } from '@/application/services/js-services/http/view-api';
import { getTokenParsed } from '@/application/session/token';
import { Types, type View } from '@/application/types';
import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { isCollabObjectPermissionForTarget } from '@/components/app/layers/permissionProbe';
import { useViewActionPermissions } from '@/components/app/view-actions/useViewActionPermissions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { emptyLibraryDetails, readLibraryDetails, type LibraryDetails } from './databaseLibrary';

/** A database's details live on its canonical folder view, not on individual rows. */
export function DatabaseDetails({ databaseId, viewId, onSaved, inline = false }: {
  databaseId: string; viewId: string; onSaved?: () => void; inline?: boolean;
}) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>();
  const [initial, setInitial] = useState<string>();
  const [details, setDetails] = useState<LibraryDetails>(emptyLibraryDetails);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const request = useRef(0);
  const pending = useRef(false);
  const owner = useRef({ workspaceId, userId: getTokenParsed()?.user.id, viewId });
  owner.current = { workspaceId, userId: getTokenParsed()?.user.id, viewId };
  useEffect(() => {
    setOpen(false); setSaving(false); pending.current = false; request.current += 1;
  }, [workspaceId, viewId, databaseId]);
  const target = { collabObjectId: databaseId, collabType: Types.Database };
  const permission = useViewActionPermissions(view, open, viewId, target);

  useEffect(() => {
    if (!open || !workspaceId || !viewId) return;
    const id = ++request.current;
    const userId = getTokenParsed()?.user.id;
    setView(undefined); setInitial(undefined); setError('');
    void getView(workspaceId, viewId, 0).then((loaded) => {
      if (id !== request.current || owner.current.workspaceId !== workspaceId || owner.current.userId !== userId || loaded.view_id !== viewId) return;
      const parsed = readLibraryDetails(loaded);
      if (!parsed) { setError(t('databaseLibrary.unsupportedDetails')); return; }
      setView(loaded); setName(loaded.name); setDetails(parsed);
      setInitial(JSON.stringify({ name: loaded.name, details: parsed }));
    }).catch(() => { if (id === request.current) setError(t('databaseLibrary.loadError')); });
    return () => { request.current += 1; };
  }, [open, workspaceId, viewId, reload, t]);

  const save = async () => {
    if (!view || !workspaceId || !initial || saving || pending.current || !permission.canManageViewActions || view.is_locked) return;
    if (!name.trim() || details.properties.some((p) => !p.name.trim()) || new Set(details.properties.map((p) => p.name.trim().toLocaleLowerCase())).size !== details.properties.length) {
      setError(t('databaseLibrary.invalidDetails')); return;
    }
    const userId = getTokenParsed()?.user.id;
    if (!userId) return;
    pending.current = true;
    const isCurrent = () => owner.current.workspaceId === workspaceId && owner.current.viewId === viewId && owner.current.userId === userId && getTokenParsed()?.user.id === userId;
    setSaving(true); setError('');
    try {
      const [latest, allowed] = await Promise.all([
        getView(workspaceId, viewId, 0), AccessService.getObjectPermission(workspaceId, databaseId, Types.Database),
      ]);
      if (!isCurrent() || latest.view_id !== viewId || latest.is_locked || !isCollabObjectPermissionForTarget(allowed, target) || !allowed.can_read || !allowed.can_share) throw new Error('Access changed');
      const latestDetails = readLibraryDetails(latest);
      if (!latestDetails || JSON.stringify({ name: latest.name, details: latestDetails }) !== initial) {
        setError(t('databaseLibrary.changedElsewhere')); return;
      }
      const extra = { ...latest.extra, hambaft_library: { ...details, properties: details.properties.map((p) => ({ ...p, name: p.name.trim() })) } };
      if (!(latest.is_space ?? extra.is_space)) { delete extra.is_space; delete extra.space_permission; }
      await PageService.update(workspaceId, viewId, { name: name.trim(), extra });
      ViewService.invalidateCache(workspaceId, viewId);
      ViewService.invalidateMetadata(workspaceId, viewId);
      ViewService.invalidateDatabaseCatalog(workspaceId);
      if (isCurrent()) { setOpen(false); onSaved?.(); }
    } catch { if (isCurrent()) setError(t('databaseLibrary.saveError')); }
    finally { pending.current = false; if (isCurrent()) setSaving(false); }
  };

  return <>
    <Button type='button' variant='ghost' size='sm' data-testid={inline ? 'database-details-page' : 'database-details-library'} onClick={(event) => { event.stopPropagation(); setOpen(true); }}>
      {t('databaseLibrary.details')}
    </Button>
    <Dialog open={open} onClose={() => { if (!saving) setOpen(false); }} aria-labelledby='database-library-details-title' fullWidth maxWidth='sm'>
      <div className='flex max-h-[85dvh] flex-col gap-4 overflow-y-auto p-6 text-text-primary' dir='auto'>
        <h2 id='database-library-details-title' className='text-lg font-semibold'>{t('databaseLibrary.details')}</h2>
        {view && <>
          <label className='flex flex-col gap-1 text-sm'>{t('databaseLibrary.name')}<Input value={name} maxLength={120} disabled={saving || !permission.canManageViewActions || view.is_locked} onChange={(e) => setName(e.target.value)} /></label>
          {(['owner', 'status', 'description'] as const).map((field) => <label key={field} className='flex flex-col gap-1 text-sm'>{t('databaseLibrary.' + field)}<Input value={details[field]} maxLength={field === 'description' ? 500 : 120} disabled={saving || !permission.canManageViewActions || view.is_locked} onChange={(e) => setDetails({ ...details, [field]: e.target.value })} /></label>)}
          <div className='flex flex-col gap-2'>
            <h3 className='text-sm font-semibold'>{t('databaseLibrary.customProperties')}</h3>
            {details.properties.map((item, index) => <div key={item.id} className='flex gap-2 max-sm:flex-col'>
              <Input aria-label={t('databaseLibrary.propertyName')} placeholder={t('databaseLibrary.propertyName')} value={item.name} maxLength={80} disabled={saving || !permission.canManageViewActions || view.is_locked} onChange={(e) => setDetails({ ...details, properties: details.properties.map((p, i) => i === index ? { ...p, name: e.target.value } : p) })} />
              <Input aria-label={t('databaseLibrary.propertyValue')} placeholder={t('databaseLibrary.propertyValue')} value={item.value} maxLength={500} disabled={saving || !permission.canManageViewActions || view.is_locked} onChange={(e) => setDetails({ ...details, properties: details.properties.map((p, i) => i === index ? { ...p, value: e.target.value } : p) })} />
              <Button type='button' variant='ghost' disabled={saving || !permission.canManageViewActions || view.is_locked} onClick={() => setDetails({ ...details, properties: details.properties.filter((p) => p.id !== item.id) })}>{t('databaseLibrary.remove')}</Button>
            </div>)}
            <Button type='button' variant='outline' disabled={saving || !permission.canManageViewActions || view.is_locked || details.properties.length >= 30} onClick={() => setDetails({ ...details, properties: [...details.properties, { id: uuidv4(), name: '', value: '' }] })}>{t('databaseLibrary.addProperty')}</Button>
          </div>
          {!permission.canManageViewActions && <p className='text-xs text-text-secondary'>{t('databaseLibrary.readOnly')}</p>}
        </>}
        {error && <p role='alert' className='text-sm text-text-error'>{error}</p>}
        <div className='flex justify-end gap-2'>
          {error && <Button type='button' variant='outline' onClick={() => setReload((n) => n + 1)}>{t('databaseLibrary.reload')}</Button>}
          <Button type='button' variant='ghost' disabled={saving} onClick={() => setOpen(false)}>{t('button.cancel')}</Button>
          <Button type='button' loading={saving} disabled={!view || !initial || !permission.canManageViewActions || view.is_locked} onClick={() => void save()}>{t('button.save')}</Button>
        </div>
      </div>
    </Dialog>
  </>;
}

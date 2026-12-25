import { Dialog } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { v4 as uuidv4 } from 'uuid';

import { getTokenParsed } from '@/application/session/token';
import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import {
  addNativeLibraryProperty,
  getNativeLibraryDatabaseDetails,
  syncNativeLibrary,
  updateNativeLibraryProperty,
  type NativeLibraryProperty,
} from './native-database-library';

type PropertyType = 'text' | 'number' | 'date' | 'checkbox';
type Details = { key: string; properties: NativeLibraryProperty[]; canEdit: boolean; rowRevision?: string };

function displayDate(value: unknown, locale: string): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) return undefined;
  return new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US', { dateStyle: 'medium' }).format(date);
}

function propertyInputValue(property: NativeLibraryProperty): string | boolean {
  if (property.fieldType.toLowerCase() === 'checkbox') return property.value === true;
  if (/date|time/i.test(property.fieldType)) {
    const value = typeof property.value === 'object' && property.value !== null
      ? (property.value as { start?: unknown }).start : property.value;

    return typeof value === 'string' ? value.slice(0, 10) : '';
  }

  return property.value === null || property.value === undefined ? '' : String(property.value);
}

function displayValue(value: unknown, fieldType: string, locale: string, yes: string, no: string): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? yes : no;
  if (/date|time/i.test(fieldType)) {
    if (typeof value === 'string') return displayDate(value, locale) ?? value;
    if (typeof value === 'object') {
      const dateValue = value as { start?: unknown; end?: unknown };
      const start = displayDate(dateValue.start, locale);
      const end = displayDate(dateValue.end, locale);

      if (start && end && start !== end) return `${start} – ${end}`;
      if (start || end) return start ?? end ?? '—';
    }
  }

  if (Array.isArray(value)) return value.map(item => displayValue(item, fieldType, locale, yes, no)).filter(item => item !== '—').join('، ') || '—';
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;

    for (const key of ['name', 'text', 'value', 'url']) {
      if (typeof record[key] === 'string') return record[key] as string;
    }

    return JSON.stringify(value);
  }

  return String(value);
}

/** Displays and edits the corresponding row from the user's private Library database. */
export function EmbeddedDatabaseDetails({ databaseId }: { databaseId: string }) {
  const { t, i18n } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const userId = getTokenParsed()?.user.id;
  const locale = i18n.language.startsWith('fa') ? 'fa' : 'en';
  const [result, setResult] = useState<Details>();
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<NativeLibraryProperty>();
  const [editValue, setEditValue] = useState<string | boolean>('');
  const [addOpen, setAddOpen] = useState(false);
  const [propertyName, setPropertyName] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('text');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState(false);
  const propertyAttempt = useRef<{ key: string; name: string; type: PropertyType }>();
  const syncedScope = useRef('');

  useEffect(() => {
    if (!workspaceId || !databaseId || !userId) {
      setResult(undefined);
      setLoadError(false);
      return;
    }

    let active = true;
    let controller: AbortController | undefined;
    const load = () => {
      controller?.abort();
      controller = new AbortController();
      const request = controller;
      const syncScope = JSON.stringify([userId, workspaceId, databaseId]);

      setLoadError(false);
      void (async () => {
        try {
          if (syncedScope.current !== syncScope) {
            const libraryViewId = await syncNativeLibrary(workspaceId);

            syncedScope.current = syncScope;
            if (!libraryViewId) {
              if (active && !request.signal.aborted) setResult({ key: syncScope, canEdit: false, properties: [] });
              return;
            }
          }

          if (active && !request.signal.aborted && getTokenParsed()?.user.id === userId) {
            const details = await getNativeLibraryDatabaseDetails(workspaceId, databaseId, request.signal);

            if (active && !request.signal.aborted && getTokenParsed()?.user.id === userId) setResult({ key: syncScope, ...details });
          }
        } catch {
          if (active && !request.signal.aborted && getTokenParsed()?.user.id === userId) setLoadError(true);
        }
      })();
    };

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') load();
    };

    load();
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [workspaceId, databaseId, userId, reload]);

  const key = JSON.stringify([userId, workspaceId, databaseId]);

  if ((!result || result.key !== key) && !loadError) {
    return workspaceId && userId ? <p role='status' className='mb-2 text-sm text-text-secondary'>{t('loading')}</p> : null;
  }

  const closeDialogs = () => {
    if (saving) return;
    setEditing(undefined);
    setAddOpen(false);
    propertyAttempt.current = undefined;
    setError('');
  };

  const openEditor = (property: NativeLibraryProperty) => {
    if (!result.canEdit || !property.editable) return;
    setEditing(property);
    setEditValue(propertyInputValue(property));
    setError('');
  };

  const saveProperty = async () => {
    if (!workspaceId || !result.rowRevision || !editing || saving) return;
    let value: string | number | boolean = editValue;
    const type = editing.fieldType.toLowerCase();

    if (type === 'number') {
      const parsed = Number(editValue);

      if (editValue === '' || !Number.isFinite(parsed)) { setError(t('databaseLibrary.invalidPropertyValue')); return; }

      value = parsed;
    } else if (type === 'checkbox') {
      value = editValue === true;
    } else if (/date|time/.test(type) && (typeof editValue !== 'string' || !editValue)) {
      setError(t('databaseLibrary.invalidPropertyValue')); return;
    }

    setSaving(true);
    setError('');
    try {
      await updateNativeLibraryProperty(workspaceId, databaseId, editing.id, value, result.rowRevision);
      setEditing(undefined);
      setReload(value => value + 1);
    } catch {
      setError(t('databaseLibrary.propertySaveError'));
    } finally { setSaving(false); }
  };

  const createProperty = async () => {
    if (!workspaceId || !propertyName.trim() || saving) return;
    const name = propertyName.trim();

    if (!propertyAttempt.current || propertyAttempt.current.name !== name || propertyAttempt.current.type !== propertyType) {
      propertyAttempt.current = { key: uuidv4(), name, type: propertyType };
    }

    setSaving(true);
    setError('');
    try {
      await addNativeLibraryProperty(workspaceId, name, propertyType, propertyAttempt.current.key);
      propertyAttempt.current = undefined;
      setPropertyName('');
      setAddOpen(false);
      setReload(value => value + 1);
    } catch {
      setError(t('databaseLibrary.propertyCreateError'));
    } finally { setSaving(false); }
  };

  const typeLabel = (type: PropertyType) => t(`databaseLibrary.propertyType.${type}`);

  return <>
    {loadError && <p role='alert' className='mb-2 flex items-center gap-2 text-sm text-text-error'>
      {t('databaseLibrary.loadError')}
      <Button type='button' variant='ghost' size='sm' onClick={() => setReload(value => value + 1)}>{t('databaseLibrary.reload')}</Button>
    </p>}
    {result?.key === key && <div className='flex flex-wrap items-start gap-x-6 gap-y-3 text-sm' data-testid='database-details-summary'>
      {result.properties.map(property => (
        <div key={property.id} className='flex min-w-24 flex-col items-start gap-1'>
          <span className='text-text-secondary'>{property.name}</span>
          {result.canEdit && property.editable ? <Button type='button' variant='ghost' size='sm'
            className='min-h-7 justify-start px-0 text-start text-text-primary' aria-label={`${t('databaseLibrary.editProperty')} ${property.name}`}
            onClick={() => openEditor(property)}>{displayValue(property.value, property.fieldType, locale,
              t('databaseLibrary.yes'), t('databaseLibrary.no'))}</Button>
            : <span className='text-text-primary'>{displayValue(property.value, property.fieldType, locale,
              t('databaseLibrary.yes'), t('databaseLibrary.no'))}</span>}
        </div>
      ))}
      {result.canEdit && <Button type='button' size='sm' variant='outline' data-testid='database-details-add-property'
        onClick={() => { setPropertyType('text'); setPropertyName(''); setError(''); setAddOpen(true); }}>
        {t('databaseLibrary.addProperty')}
      </Button>}
    </div>
    }

    <Dialog open={Boolean(editing)} onClose={closeDialogs} aria-labelledby='library-property-edit-title' fullWidth maxWidth='xs'>
      <div className='flex flex-col gap-4 p-6 text-text-primary' dir='auto'>
        <h2 id='library-property-edit-title' className='text-lg font-semibold'>{t('databaseLibrary.editProperty')}</h2>
        {editing && <label className='flex flex-col gap-1 text-sm'>
          {editing.name}
          {editing.fieldType.toLowerCase() === 'checkbox'
            ? <input aria-label={editing.name} type='checkbox' checked={editValue === true} disabled={saving}
              onChange={event => setEditValue(event.target.checked)} />
            : <Input aria-label={editing.name} type={editing.fieldType.toLowerCase() === 'number' ? 'number'
              : /date|time/.test(editing.fieldType.toLowerCase()) ? 'date' : 'text'}
              value={String(editValue)} disabled={saving} onChange={event => setEditValue(event.target.value)} />}
        </label>}
        {error && <p role='alert' className='text-sm text-text-error'>{error}</p>}
        <div className='flex justify-end gap-2'>
          <Button type='button' variant='ghost' disabled={saving} onClick={closeDialogs}>{t('button.cancel')}</Button>
          <Button type='button' loading={saving} disabled={saving} onClick={() => void saveProperty()}>{t('button.save')}</Button>
        </div>
      </div>
    </Dialog>

    <Dialog open={addOpen} onClose={closeDialogs} aria-labelledby='library-property-add-title' fullWidth maxWidth='xs'>
      <div className='flex flex-col gap-4 p-6 text-text-primary' dir='auto'>
        <h2 id='library-property-add-title' className='text-lg font-semibold'>{t('databaseLibrary.addProperty')}</h2>
        <label className='flex flex-col gap-1 text-sm'>
          {t('databaseLibrary.propertyName')}
          <Input autoFocus value={propertyName} maxLength={80} disabled={saving} onChange={event => setPropertyName(event.target.value)} />
        </label>
        <label className='flex flex-col gap-1 text-sm'>
          {t('databaseLibrary.propertyType.label')}
          <select aria-label={t('databaseLibrary.propertyType.label')} className='rounded-300 border border-border-primary bg-surface-primary p-2 text-text-primary'
            value={propertyType} disabled={saving} onChange={event => setPropertyType(event.target.value as PropertyType)}>
            {(['text', 'number', 'date', 'checkbox'] as const).map(type => <option key={type} value={type}>{typeLabel(type)}</option>)}
          </select>
        </label>
        {error && <p role='alert' className='text-sm text-text-error'>{error}</p>}
        <div className='flex justify-end gap-2'>
          <Button type='button' variant='ghost' disabled={saving} onClick={closeDialogs}>{t('button.cancel')}</Button>
          <Button type='button' loading={saving} disabled={saving || !propertyName.trim()} onClick={() => void createProperty()}>{t('databaseLibrary.addProperty')}</Button>
        </div>
      </div>
    </Dialog>
  </>;
}

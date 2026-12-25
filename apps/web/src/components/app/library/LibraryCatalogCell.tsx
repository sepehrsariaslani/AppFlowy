import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import type { NativeLibraryProperty } from './native-database-library';

function normalizedType(type: string) {
  return type.toLowerCase().replace(/[^a-z]/g, '');
}

function inputValue(property: NativeLibraryProperty): string | boolean {
  const type = normalizedType(property.fieldType);

  if (type === 'checkbox') return property.value === true;
  if (type === 'date' || type === 'datetime') {
    const value = typeof property.value === 'object' && property.value !== null
      ? (property.value as { start?: unknown }).start : property.value;

    return typeof value === 'string' ? value.slice(0, 10) : '';
  }

  return property.value === null || property.value === undefined ? '' : String(property.value);
}

function formatDate(value: unknown, locale: string) {
  if (typeof value !== 'string' || !value) return undefined;
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) return undefined;
  return new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US', { dateStyle: 'medium' }).format(date);
}

function displayValue(property: NativeLibraryProperty, locale: string, yes: string, no: string) {
  const value = property.value;
  const type = normalizedType(property.fieldType);

  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? yes : no;
  if (type === 'date' || type === 'datetime') {
    if (typeof value === 'string') return formatDate(value, locale) ?? value;
    if (typeof value === 'object') {
      const dateValue = value as { start?: unknown; end?: unknown };
      const start = formatDate(dateValue.start, locale);
      const end = formatDate(dateValue.end, locale);

      if (start && end && start !== end) return `${start} – ${end}`;
      if (start || end) return start ?? end ?? '—';
    }
  }

  if (Array.isArray(value)) return value.map(item => String(item)).join('، ') || '—';
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;

    for (const key of ['name', 'text', 'value', 'url']) {
      if (typeof record[key] === 'string') return record[key] as string;
    }

    return JSON.stringify(value);
  }

  return String(value);
}

function saveValue(property: NativeLibraryProperty, draft: string | boolean) {
  const type = normalizedType(property.fieldType);

  if (type === 'checkbox') return draft === true;
  if (type === 'number') {
    const value = Number(draft);

    if (draft === '' || !Number.isFinite(value)) throw new Error('invalid');
    return value;
  }

  if (type === 'date' || type === 'datetime') {
    if (typeof draft !== 'string' || !draft) throw new Error('invalid');
    return draft;
  }

  return String(draft);
}

/** Inline value editor for a real row property in the private Library grid. */
export function LibraryCatalogCell({
  databaseId,
  databaseName,
  property,
  canEdit,
  rowRevision,
  locale,
  onSave,
}: {
  databaseId: string;
  databaseName: string;
  property: NativeLibraryProperty;
  canEdit: boolean;
  rowRevision?: string;
  locale: string;
  onSave: (databaseId: string, property: NativeLibraryProperty, value: string | number | boolean, rowRevision: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | boolean>(() => inputValue(property));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const savingRef = useRef(false);
  const currentValue = inputValue(property);
  const type = normalizedType(property.fieldType);
  const isCheckbox = type === 'checkbox';
  const inputType = type === 'number' ? 'number' : type === 'date' || type === 'datetime' ? 'date' : 'text';
  const editable = canEdit && property.editable === true && Boolean(rowRevision);
  const accessibleName = `${t('databaseLibrary.editProperty')} ${property.name} ${databaseName}`;

  useEffect(() => {
    if (!editing) setDraft(currentValue);
  }, [currentValue, editing]);

  const beginEditing = () => {
    if (!editable) return;
    setDraft(currentValue);
    setError('');
    setEditing(true);
  };

  const persist = async (nextDraft: string | boolean) => {
    if (!editable || !rowRevision || savingRef.current) return;
    if (nextDraft === currentValue) {
      setEditing(false);
      return;
    }

    let value: string | number | boolean;

    try { value = saveValue(property, nextDraft); } catch {
      setError(t('databaseLibrary.invalidPropertyValue'));
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      await onSave(databaseId, property, value, rowRevision);
      setEditing(false);
    } catch {
      setError(t('databaseLibrary.propertySaveError'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (editing && !isCheckbox) {
    return <div className='flex min-w-0 flex-col gap-1' onClick={event => event.stopPropagation()}>
      <Input
        aria-label={accessibleName}
        autoFocus
        type={inputType}
        value={String(draft)}
        disabled={saving}
        onChange={event => { setDraft(event.target.value); setError(''); }}
        onBlur={() => { if (!error) void persist(draft); }}
        onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }

          if (event.key === 'Escape') { event.preventDefault(); setEditing(false); setError(''); }
        }}
        className='h-7 min-w-20 px-1 text-sm'
      />
      {error && <span role='alert' className='text-xs text-text-error'>{error}</span>}
      {error && <Button type='button' size='sm' variant='ghost' disabled={saving} onMouseDown={event => event.preventDefault()}
        onClick={() => void persist(draft)}>{t('button.save')}</Button>}
    </div>;
  }

  if (isCheckbox) {
    return <label className='inline-flex min-h-7 items-center' onClick={event => event.stopPropagation()}>
      <input
        aria-label={accessibleName}
        type='checkbox'
        checked={currentValue === true}
        disabled={!editable || saving}
        onChange={event => { void persist(event.target.checked); }}
        className='size-4'
        style={{ accentColor: 'var(--fill-theme-thick)' }}
      />
      <span className='sr-only'>{displayValue(property, locale, t('databaseLibrary.yes'), t('databaseLibrary.no'))}</span>
      {error && <span role='alert' className='text-xs text-text-error'>{error}</span>}
    </label>;
  }

  const shown = displayValue(property, locale, t('databaseLibrary.yes'), t('databaseLibrary.no'));

  return editable
    ? <Button type='button' variant='ghost' size='sm' aria-label={accessibleName} title={shown}
      className='min-h-7 max-w-full justify-start overflow-hidden px-0 text-start text-text-primary'
      onClick={event => { event.stopPropagation(); beginEditing(); }}>
      <span className='truncate'>{shown}</span>
    </Button>
    : <span className='block max-w-full truncate text-text-primary' title={shown}>{shown}</span>;
}

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { getNativeLibraryDatabaseDetails, type NativeLibraryProperty } from './native-database-library';

function displayDate(value: unknown, locale: string): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return undefined;
  return new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US', { dateStyle: 'medium' }).format(date);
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

/** Display the properties from the matching row in the user's native Library database. */
export function EmbeddedDatabaseDetails({ databaseId }: { databaseId: string }) {
  const { t, i18n } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const locale = i18n.language.startsWith('fa') ? 'fa' : 'en';
  const [result, setResult] = useState<{ key: string; properties: NativeLibraryProperty[] }>();

  useEffect(() => {
    if (!workspaceId || !databaseId) {
      setResult(undefined);
      return;
    }
    let active = true;
    let controller: AbortController | undefined;
    const load = () => {
      controller?.abort();
      controller = new AbortController();
      void getNativeLibraryDatabaseDetails(workspaceId, databaseId, controller.signal).then(properties => {
        if (active) setResult({ key: `${workspaceId}:${databaseId}`, properties });
      }).catch(() => undefined);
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
  }, [workspaceId, databaseId]);

  const key = `${workspaceId}:${databaseId}`;
  if (!result || result.key !== key || !result.properties.length) return null;

  return <div className='flex flex-wrap items-start gap-x-6 gap-y-3 text-sm' data-testid='database-details-summary'>
    {result.properties.map(property => (
      <div key={property.id} className='flex min-w-24 flex-col gap-1'>
        <span className='text-text-secondary'>{property.name}</span>
        <span className='text-text-primary'>{displayValue(property.value, property.fieldType, locale,
          t('databaseLibrary.yes'), t('databaseLibrary.no'))}</span>
      </div>
    ))}
  </div>;
}

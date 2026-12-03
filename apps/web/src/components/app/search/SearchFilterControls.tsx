import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { WorkspaceService } from '@/application/services/domains';
import type { View } from '@/application/types';
import { canonicalizeUserUid } from '@/application/user-uid';
import { Button } from '@/components/ui/button';

import { defaultSearchFilters, hasSearchFilters, indexSearchOutline, type SearchFilters } from './search-filters';

export function SearchFilterControls({ filters, onChange, outline, workspace }: {
  filters: SearchFilters;
  onChange: (filters: SearchFilters) => void;
  outline: View[];
  workspace?: string;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [names, setNames] = useState<Map<string, string>>(() => new Map());
  const index = useMemo(() => indexSearchOutline(outline), [outline]);
  const authors = useMemo(() => {
    const ids = new Set<string>();
    for (const view of index.pages.values()) {
      const uid = canonicalizeUserUid(view[filters.attribution]);
      if (uid) ids.add(uid);
    }
    if (filters.author) ids.add(filters.author);
    return [...ids].sort((a, b) => (names.get(a) || a).localeCompare(names.get(b) || b));
  }, [index, filters.attribution, filters.author, names]);
  useEffect(() => {
    if (!expanded || !workspace) return;
    let cancelled = false;
    void (async () => {
      try {
        const people = await WorkspaceService.getMentionableUsers(workspace);
        if (cancelled) return;
        const next = new Map<string, string>();
        people.forEach(person => {
          const uid = canonicalizeUserUid(person.uid);
          if (uid && (person.name || person.email)) next.set(uid, person.name || person.email);
        });
        setNames(next);
      } catch {
        // Keep real IDs available without assuming a name or expanding access.
      }
    })();
    return () => { cancelled = true; };
  }, [expanded, workspace]);
  const selectClass = 'min-h-9 w-full rounded-300 border border-border-primary bg-background-primary px-2 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-border-primary max-sm:min-h-11';
  return (
    <div className='border-b border-line-default px-4 py-2'>
      <div className='flex items-center gap-2'>
        <Button type='button' variant={hasSearchFilters(filters) ? 'outline' : 'ghost'} size='sm'
          aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{t('navigationSearch.filters')}</Button>
        {hasSearchFilters(filters) && <Button type='button' variant='ghost' size='sm' onClick={() => onChange(defaultSearchFilters)}>{t('navigationSearch.reset')}</Button>}
      </div>
      {expanded && <div className='mt-2 grid grid-cols-2 gap-2 max-sm:grid-cols-1'>
        <label className='min-w-0 text-xs text-text-secondary'>{t('navigationSearch.space')}
          <select className={selectClass} value={filters.space} onChange={event => onChange({ ...filters, space: event.target.value })}>
            <option value=''>{t('navigationSearch.anySpace')}</option>
            {[...index.spaces.values()].map(view => <option key={view.view_id} value={view.view_id}>{view.name || t('menuAppHeader.defaultNewPageName')}</option>)}
          </select>
        </label>
        <label className='min-w-0 text-xs text-text-secondary'>{t('navigationSearch.attribution')}
          <select className={selectClass} value={filters.attribution} onChange={event => onChange({ ...filters, attribution: event.target.value as SearchFilters['attribution'], author: '' })}>
            <option value='created_by'>{t('navigationSearch.createdBy')}</option>
            <option value='last_edited_by'>{t('navigationSearch.editedBy')}</option>
          </select>
        </label>
        <label className='min-w-0 text-xs text-text-secondary'>{t('navigationSearch.author')}
          <select className={selectClass} value={filters.author} onChange={event => onChange({ ...filters, author: event.target.value })}>
            <option value=''>{t('navigationSearch.anyAuthor')}</option>
            {authors.map(uid => <option key={uid} value={uid}>{names.get(uid) || t('navigationSearch.userId', { uid })}</option>)}
          </select>
        </label>
        <label className='min-w-0 text-xs text-text-secondary'>{t('navigationSearch.dateField')}
          <select className={selectClass} value={filters.dateField} onChange={event => onChange({ ...filters, dateField: event.target.value as SearchFilters['dateField'] })}>
            <option value='last_edited_time'>{t('navigationSearch.editedAt')}</option>
            <option value='created_at'>{t('navigationSearch.createdAt')}</option>
          </select>
        </label>
        <label className='min-w-0 text-xs text-text-secondary'>{t('navigationSearch.date')}
          <select className={selectClass} value={filters.date} onChange={event => onChange({ ...filters, date: event.target.value as SearchFilters['date'] })}>
            {(['any','today','week','month'] as const).map(value => <option key={value} value={value}>{t('navigationSearch.date_' + value)}</option>)}
          </select>
        </label>
        <p className='self-end text-xs text-text-secondary'>{t('navigationSearch.filterHint')}</p>
      </div>}
    </div>
  );
}

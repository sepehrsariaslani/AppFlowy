import { ListFilter } from 'lucide-react';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabase } from '@/application/database-yjs/context';
import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { useDatabaseTemplateFilter } from '@/application/database-yjs/template/filter-context';
import { useDatabaseRowTemplates } from '@/application/database-yjs/template/hooks';
import { readTemplateSources } from '@/application/database-yjs/template/source';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function DatabaseTemplateFilterAction() {
  const { t } = useTranslation();
  const database = useDatabase();
  const { templateId, setTemplateId } = useDatabaseTemplateFilter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedName, setSelectedName] = useState('');
  const { templates } = useDatabaseRowTemplates(open);
  const subscribe = useCallback((notify: () => void) => {
    if (!open) return () => undefined;
    database.observe(notify);
    return () => database.unobserve(notify);
  }, [database, open]);
  const getSnapshot = useCallback(
    () => open ? JSON.stringify([...readTemplateSources(database).values()]) : '[]',
    [database, open]
  );
  const sourceSnapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const options = useMemo(() => {
    const names = new Map<string, string>();

    (JSON.parse(sourceSnapshot) as Array<{ templateId: string; name: string }>).forEach((source) => names.set(source.templateId, source.name));
    templates.forEach((template) => names.set(template.templateId, template.name));
    const search = normalizeDatabaseSearchText(query.trim());

    return [...names].map(([id, name]) => ({ id, name }))
      .filter(({ name }) => normalizeDatabaseSearchText(name).includes(search))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [query, sourceSnapshot, templates]);

  const select = (id: string, name = '') => {
    setTemplateId(id);
    setSelectedName(name);
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setQuery(''); }}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button type='button' variant='ghost' size='icon' aria-label={t('grid.rowTemplate.filterByTemplate')}
              aria-pressed={Boolean(templateId)} data-testid='database-template-filter'
              className={templateId ? 'text-text-action' : undefined}>
              <ListFilter aria-hidden='true' className='h-5 w-5' />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          {t('grid.rowTemplate.filterByTemplate')}{templateId && selectedName ? <> · <bdi>{selectedName}</bdi></> : null}
        </TooltipContent>
      </Tooltip>
      <PopoverContent align='end' className='w-64 max-w-[calc(100vw-16px)] p-2' onClick={(event) => event.stopPropagation()}>
        <div className='flex flex-col gap-2'>
          <p className='px-1 text-sm font-medium text-text-primary'>{t('grid.rowTemplate.filterByTemplate')}</p>
          <Input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} type='search'
            aria-label={t('grid.rowTemplate.searchTemplates')} placeholder={t('grid.rowTemplate.searchTemplates')} />
          <div className='max-h-60 overflow-y-auto' role='group' aria-label={t('grid.rowTemplate.filterByTemplate')}>
            <button type='button' aria-pressed={!templateId} onClick={() => select('')}
              className='w-full rounded px-2 py-2 text-start text-sm hover:bg-fill-content-hover aria-pressed:bg-fill-theme-select'>
              {t('grid.rowTemplate.allTemplates')}
            </button>
            {options.map(({ id, name }) => (
              <button key={id} type='button' aria-pressed={templateId === id} onClick={() => select(id, name)}
                className='w-full rounded px-2 py-2 text-start text-sm hover:bg-fill-content-hover aria-pressed:bg-fill-theme-select'>
                <bdi>{name}</bdi>
              </button>
            ))}
            {!options.length && <p className='px-2 py-2 text-sm text-text-tertiary'>{t('grid.rowTemplate.noMatchingTemplates')}</p>}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

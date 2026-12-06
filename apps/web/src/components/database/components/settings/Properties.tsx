import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { usePropertiesSelector } from '@/application/database-yjs';
import { normalizeDatabaseSearchText } from '@/application/database-yjs/search-normalization';
import { ReactComponent as Checklist } from '@/assets/icons/database/checklist.svg';
import { ReactComponent as ShowIcon } from '@/assets/icons/show.svg';
import Property from '@/components/database/components/settings/Property';
import {
  PropertyDragContext,
  usePropertyDragContextValue,
} from '@/components/database/components/settings/usePropertyDragContext';
import {
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';

function Properties({ excludeFieldId, gallery = false, onKeyboardMove, searchable = false }: {
  excludeFieldId?: string;
  gallery?: boolean;
  searchable?: boolean;
  onKeyboardMove?: (id: string, direction: -1 | 1) => void;
}) {
  const { t } = useTranslation();
  const orderHintId = useId();
  const [query, setQuery] = React.useState('');
  const needle = searchable ? normalizeDatabaseSearchText(query.trim()) : '';
  const { properties: allProperties } = usePropertiesSelector();
  const properties = React.useMemo(
    () => allProperties.filter((property) => property.id !== excludeFieldId),
    [allProperties, excludeFieldId]
  );

  const results = needle ? properties.filter(({ name }) =>
    normalizeDatabaseSearchText(name ?? '').includes(needle)
  ) : properties;
  const keyboardMove = needle ? undefined : onKeyboardMove;
  const [container, setContainer] = React.useState<HTMLDivElement | null>(null);
  const contextValue = usePropertyDragContextValue(properties, container);

  return (
    <DropdownMenuSub onOpenChange={searchable ? (open) => { if (!open) setQuery(''); } : undefined}>
      <DropdownMenuSubTrigger data-testid='database-properties-settings-trigger'>
        {gallery ? <ShowIcon aria-hidden='true' /> : <Checklist aria-hidden='true' />}
        <span>{gallery ? t('grid.settings.propertyVisibility', 'Property visibility') : t('grid.settings.properties')}</span>
        <span className='ml-auto text-xs text-text-tertiary'>{properties.length}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent
          className={'appflowy-scroller max-h-[450px] max-w-[240px] overflow-y-auto'}
          ref={setContainer}
        >
          {searchable && (
            <div className='px-2 py-1.5'>
              <input
                type='search'
                value={query}
                aria-label={t('list.settings.searchProperties')}
                placeholder={t('list.settings.searchProperties')}
                className='w-full rounded border border-border-primary bg-background-primary px-2 py-1 text-sm text-text-primary focus-visible:outline focus-visible:outline-2'
                onChange={(event) => setQuery(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') return;
                  event.stopPropagation();
                  if (event.key !== 'ArrowDown') return;
                  const item = container?.querySelector<HTMLElement>('[data-testid^="database-property-"]:not([data-disabled])');

                  if (item) {
                    event.preventDefault();
                    item.focus();
                  }
                }}
              />
              {needle && results.length === 0 && (
                <p role='status' className='mt-2 text-xs text-text-secondary'>{t('list.settings.noPropertiesMatch')}</p>
              )}
            </div>
          )}
          {keyboardMove && (
            <p id={orderHintId} className='px-2 py-1 text-xs text-text-secondary'>{t('list.settings.keyboardOrder')}</p>
          )}
          <PropertyDragContext.Provider value={contextValue}>
            {results.map((property) => (
              <Property key={property.id} property={property}
                orderHintId={keyboardMove ? orderHintId : undefined} onKeyboardMove={keyboardMove} dragEnabled={!needle} />
            ))}
          </PropertyDragContext.Provider>
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

export default Properties;

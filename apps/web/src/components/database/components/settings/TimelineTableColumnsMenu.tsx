import { useTranslation } from 'react-i18next';

import type { TimelineColumnAction } from '@/application/database-yjs/timeline-layout';
import { FieldDisplay } from '@/components/database/components/field';
import {
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';

export function TimelineTableColumnsMenu({
  properties,
  columnIds,
  onAction,
}: {
  properties: ReadonlyArray<{ id: string; name: string }>;
  columnIds: readonly string[];
  onAction: (action: TimelineColumnAction) => void;
}) {
  const { t } = useTranslation();
  const byId = new Map(properties.map((field) => [field.id, field]));
  const shown = [...new Set(columnIds)].flatMap((id) => {
    const field = byId.get(id);
    return field ? [field] : [];
  });
  const visible = new Set(shown.map(({ id }) => id));
  const options = [...shown, ...properties.filter(({ id }) => !visible.has(id))];

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid='timeline-table-properties-trigger'>
        {t('timeline.settings.tableProperties', { defaultValue: 'Table properties' })}
        <span className='ms-auto text-xs text-text-tertiary'>{shown.length}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent className='appflowy-scroller max-h-[450px] max-w-[260px] overflow-y-auto'>
          {options.map((property) => {
            const checked = visible.has(property.id);
            return (
              <DropdownMenuItem key={property.id} role='menuitemcheckbox' aria-checked={checked}
                data-testid={`timeline-table-field-${property.id}`}
                onSelect={(event) => {
                  event.preventDefault();
                  onAction({ type: checked ? 'hide' : 'show', fieldId: property.id });
                }}
              >
                <FieldDisplay fieldId={property.id} className='min-w-0 flex-1' title={property.name} />
                <Switch className='pointer-events-none ms-auto' tabIndex={-1} aria-hidden checked={checked} />
              </DropdownMenuItem>
            );
          })}
          {shown.length > 1 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger data-testid='timeline-column-order'>
                  {t('timeline.settings.columnOrder', { defaultValue: 'Column order' })}
                </DropdownMenuSubTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuSubContent className='appflowy-scroller max-h-[450px] max-w-[260px] overflow-y-auto'>
                    {shown.map((property, index) => (
                      <DropdownMenuSub key={property.id}>
                        <DropdownMenuSubTrigger data-testid={`timeline-column-order-${property.id}`}>
                          <FieldDisplay fieldId={property.id} className='min-w-0 flex-1' title={property.name} />
                        </DropdownMenuSubTrigger>
                        <DropdownMenuPortal>
                          <DropdownMenuSubContent>
                            <DropdownMenuItem disabled={index === 0} onSelect={(event) => {
                              event.preventDefault();
                              onAction({ type: 'move', fieldId: property.id, direction: -1 });
                            }}>
                              {t('timeline.settings.moveColumnEarlier', { defaultValue: 'Move earlier' })}
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={index === shown.length - 1} onSelect={(event) => {
                              event.preventDefault();
                              onAction({ type: 'move', fieldId: property.id, direction: 1 });
                            }}>
                              {t('timeline.settings.moveColumnLater', { defaultValue: 'Move later' })}
                            </DropdownMenuItem>
                          </DropdownMenuSubContent>
                        </DropdownMenuPortal>
                      </DropdownMenuSub>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuPortal>
              </DropdownMenuSub>
            </>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

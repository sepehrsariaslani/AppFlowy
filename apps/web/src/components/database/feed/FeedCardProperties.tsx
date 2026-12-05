import { memo } from 'react';

import { Column, FieldType, useCellSelector } from '@/application/database-yjs';
import type { NativeFeedPropertyLayout } from '@/application/database-yjs/native-feed-presentation';
import { ListCell } from '@/components/database/list/ListCell';
import { cn } from '@/lib/utils';

import { FeedMediaThumbnails } from './FeedMediaThumbnails';

const propertyStyle = {
  fontSize: 12,
  lineHeight: '20px',
  minHeight: 20,
  maxWidth: '100%',
  overflow: 'hidden',
};

function FeedProperty({ field, previewMedia, rowId, stacked }: {
  field: Column; previewMedia: boolean; rowId: string; stacked: boolean;
}) {
  const cell = useCellSelector({ fieldId: field.fieldId, rowId });

  return (
    <div className='min-w-0 max-w-full' data-testid={`feed-field-${field.fieldId}-${rowId}`} title={field.fieldName}>
      <dt className={stacked ? 'truncate text-xs text-text-secondary' : 'sr-only'}>{field.fieldName}</dt>
      <dd className='min-w-0'>
        {previewMedia && field.fieldType === FieldType.Media ? <FeedMediaThumbnails data={cell?.data} /> : null}
        <ListCell cell={cell} field={field} rowId={rowId} style={propertyStyle} />
      </dd>
    </div>
  );
}

export const FeedCardProperties = memo(function FeedCardProperties({
  fields,
  layout = 'compact',
  previewMedia = false,
  primaryFieldId,
  rowId,
}: {
  fields: Column[];
  layout?: NativeFeedPropertyLayout;
  previewMedia?: boolean;
  primaryFieldId: string;
  rowId: string;
}) {
  const properties = fields.filter((field) => field.fieldId !== primaryFieldId);

  if (properties.length === 0) return null;

  return (
    <dl
      className={cn('mt-2 flex min-w-0', layout === 'stacked' ? 'flex-col gap-2' : 'flex-wrap items-center gap-x-3 gap-y-1')}
      data-property-layout={layout}
      data-feed-interactive='true'
      data-testid={`feed-card-properties-${rowId}`}
      onClick={(event) => event.stopPropagation()}
    >
      {properties.map((field) => (
        <FeedProperty field={field} key={field.fieldId} previewMedia={previewMedia} rowId={rowId} stacked={layout === 'stacked'} />
      ))}
    </dl>
  );
});

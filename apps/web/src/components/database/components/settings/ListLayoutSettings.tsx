import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { FieldType, FieldVisibility, useFieldsSelector, useReadOnly } from '@/application/database-yjs';
import {
  type ListCardPreviewMode,
  type ListRowDensity,
  useListViewSettings,
  useUpdateListViewSettings,
} from '@/application/database-yjs/list-view-settings';
import { useSubmenuPointerGuard } from '@/components/_shared/hooks/useSubmenuPointerGuard';
import {
  DropdownMenuItem,
  DropdownMenuItemTick,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';

function ListChoice<T extends string>({
  label,
  value,
  options,
  testId,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: { label: string; value: T; testId: string }[];
  testId: string;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const { contentRef, onTriggerPointerLeave } = useSubmenuPointerGuard();

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        className='h-8 gap-2 px-2 py-1.5'
        data-testid={`${testId}-trigger`}
        disabled={disabled}
        onPointerLeave={onTriggerPointerLeave}
      >
        <span>{label}</span>
        <span className='ml-auto rtl:ml-0 rtl:mr-auto truncate text-xs text-text-secondary'>
          {options.find((option) => option.value === value)?.label}
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent ref={contentRef} className='w-[176px] !min-w-[176px] p-2' sideOffset={8}>
          {options.map((option) => (
            <DropdownMenuItem
              className='h-8 px-2 py-1.5'
              data-testid={option.testId}
              disabled={disabled}
              key={option.value}
              onSelect={(event) => {
                event.preventDefault();
                onChange(option.value);
              }}
            >
              {option.label}
              {value === option.value ? <DropdownMenuItemTick /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

export function ListLayoutSettings() {
  const { t } = useTranslation();
  const settings = useListViewSettings();
  const updateSettings = useUpdateListViewSettings();
  const readOnly = useReadOnly();
  const fields = useFieldsSelector([
    FieldVisibility.AlwaysShown,
    FieldVisibility.HideWhenEmpty,
    FieldVisibility.AlwaysHidden,
  ]);
  const colorProperties = fields.filter(
    (field) =>
      !field.isPrimary &&
      (field.fieldType === FieldType.SingleSelect || field.fieldType === FieldType.MultiSelect)
  );

  const update = (changes: {
    rowDensity?: ListRowDensity;
    cardPreview?: ListCardPreviewMode;
    colorFieldId?: string | null;
  }) => {
    void updateSettings(changes).catch(() => {
      toast.error(t('list.settings.saveFailed', 'Could not save List settings'));
    });
  };

  return (
    <div data-testid='list-layout-settings'>
      <DropdownMenuSeparator className='my-2' />
      <DropdownMenuLabel className='min-h-0 px-2 py-1.5 text-xs font-medium text-text-tertiary'>
        {t('list.settings.name', 'List')}
      </DropdownMenuLabel>
      <ListChoice
        label={t('list.settings.rowDensity', 'Row density')}
        value={settings.rowDensity}
        testId='list-row-density'
        disabled={readOnly}
        options={[
          { label: t('list.settings.compact', 'Compact'), value: 'compact', testId: 'list-row-density-compact' },
          {
            label: t('list.settings.comfortable', 'Comfortable'),
            value: 'comfortable',
            testId: 'list-row-density-comfortable',
          },
        ]}
        onChange={(rowDensity) => update({ rowDensity })}
      />
      <ListChoice
        label={t('list.settings.cardPreview', 'Card preview')}
        value={settings.cardPreview}
        testId='list-card-preview'
        disabled={readOnly}
        options={[
          { label: t('list.settings.previewNone', 'None'), value: 'none', testId: 'list-preview-none' },
          { label: t('list.settings.previewCover', 'Page cover'), value: 'cover', testId: 'list-preview-cover' },
          { label: t('list.settings.previewContent', 'Page content'), value: 'content', testId: 'list-preview-content' },
          { label: t('list.settings.previewImage', 'Image'), value: 'image', testId: 'list-preview-image' },
        ]}
        onChange={(cardPreview) => update({ cardPreview })}
      />
      <ListChoice
        label={t('list.settings.colorByProperty', 'Color rows by')}
        value={colorProperties.some((field) => field.fieldId === settings.colorFieldId) ? settings.colorFieldId! : ''}
        testId='list-color-field'
        disabled={readOnly}
        options={[
          { label: t('list.settings.colorByNone', 'None'), value: '', testId: 'list-color-field-none' },
          ...colorProperties.map((field) => ({
            label: field.fieldName || t('grid.field.untitled'),
            value: field.fieldId,
            testId: `list-color-field-${field.fieldId}`,
          })),
        ]}
        onChange={(colorFieldId) => update({ colorFieldId: colorFieldId || null })}
      />
    </div>
  );
}

export default ListLayoutSettings;

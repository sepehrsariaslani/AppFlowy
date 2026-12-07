import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { FieldType, FieldVisibility, useDatabaseContext, useFieldsSelector, useReadOnly } from '@/application/database-yjs';
import { useViewOpenPagesIn } from '@/application/database-yjs/dispatch/open-pages-in';
import {
  type ListCardPreviewMode,
  type ListRowDensity,
  type ListPageOpenMode,
  useListViewSettings,
  useUpdateListViewSettings,
} from '@/application/database-yjs/list-view-settings';
import { resolveOpenPagesIn } from '@/application/database-yjs/open-pages-in';
import { DatabaseViewLayout } from '@/application/types';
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
import { Input } from '@/components/ui/input';

const LIST_PROPERTY_VISIBILITIES = [
  FieldVisibility.AlwaysShown,
  FieldVisibility.HideWhenEmpty,
  FieldVisibility.AlwaysHidden,
];

// Treat Arabic and Persian letter variants as equivalent in property search.
function normalizePropertySearch(value: string) {
  return value.normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').toLocaleLowerCase().trim();
}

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
  const { activeViewId, databasePageId, canWrite, dataSource, isDashboardWidget, loadViewMeta, updatePage } = useDatabaseContext();
  const storedWebOpenMode = useViewOpenPagesIn(activeViewId || databasePageId);
  const resolvedWebOpenMode = resolveOpenPagesIn(storedWebOpenMode, 'view', DatabaseViewLayout.List);
  const displayedOpenMode = settings.openMode ?? (resolvedWebOpenMode === 'center_peek' ? 'center' :
    resolvedWebOpenMode === 'full_page' ? 'fullPage' : 'side');
  const canEditSettings = !readOnly && canWrite !== false && dataSource?.type !== 'history' &&
    Boolean(loadViewMeta && updatePage) && settings.settingsEditable;
  const canEditProperties = canEditSettings && settings.propertySelectionAvailable;
  const [savingProperties, setSavingProperties] = useState(false);
  const [propertyQuery, setPropertyQuery] = useState('');
  const savingPropertiesRef = useRef(false);
  const propertySubmenu = useSubmenuPointerGuard();
  const fields = useFieldsSelector(LIST_PROPERTY_VISIBILITIES);
  const colorProperties = fields.filter(
    (field) =>
      !field.isPrimary &&
      (field.fieldType === FieldType.SingleSelect || field.fieldType === FieldType.MultiSelect ||
        field.fieldType === FieldType.Checkbox)
  );

  const checkboxColorField = colorProperties.find((field) => field.fieldId === settings.colorFieldId &&
    field.fieldType === FieldType.Checkbox);
  const selectableProperties = fields.filter((field) => !field.isPrimary);
  const normalizedQuery = normalizePropertySearch(propertyQuery);
  const matchingProperties = normalizedQuery
    ? selectableProperties.filter((field) => normalizePropertySearch(field.fieldName || t('list.untitledProperty')).includes(normalizedQuery))
    : selectableProperties;
  const selectedIds = settings.visiblePropertyIds ?? selectableProperties
    .filter((field) => field.visibility !== FieldVisibility.AlwaysHidden)
    .map((field) => field.fieldId);
  const selectedIdSet = new Set(selectedIds);
  const updateProperties = (visiblePropertyIds: string[] | null) => {
    if (savingPropertiesRef.current || !canEditProperties) return;
    savingPropertiesRef.current = true;
    setSavingProperties(true);
    void updateSettings({ visiblePropertyIds }).catch(() => {
      toast.error(t('list.settings.saveFailed', 'Could not save List settings'));
    }).finally(() => {
      savingPropertiesRef.current = false;
      setSavingProperties(false);
    });
  };

  const update = (changes: {
    rowDensity?: ListRowDensity;
    cardPreview?: ListCardPreviewMode;
    colorFieldId?: string | null;
    colorCheckboxMatch?: { fieldId: string; match: 'checked' | 'unchecked' };
    openMode?: ListPageOpenMode;
  }) => {
    if (!canEditSettings) return;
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
        disabled={!canEditSettings}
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
        disabled={!canEditSettings}
        options={[
          { label: t('list.settings.previewNone', 'None'), value: 'none', testId: 'list-preview-none' },
          { label: t('list.settings.previewCover', 'Page cover'), value: 'cover', testId: 'list-preview-cover' },
          { label: t('list.settings.previewContent', 'Page content'), value: 'content', testId: 'list-preview-content' },
          { label: t('list.settings.previewImage', 'Image'), value: 'image', testId: 'list-preview-image' },
        ]}
        onChange={(cardPreview) => update({ cardPreview })}
      />
      {!isDashboardWidget ? <ListChoice
        label={t('grid.openPagesIn.title', 'Open pages in')}
        value={displayedOpenMode}
        testId='list-open-pages-in'
        disabled={!canEditProperties}
        options={[
          { label: t('grid.openPagesIn.centerPeek', 'Center peek'), value: 'center', testId: 'list-open-center' },
          { label: t('grid.openPagesIn.sidePeek', 'Side peek'), value: 'side', testId: 'list-open-side' },
          { label: t('grid.openPagesIn.fullPage', 'Full page'), value: 'fullPage', testId: 'list-open-full' },
        ]}
        onChange={(openMode) => update({ openMode })}
      /> : null}
      <DropdownMenuSub onOpenChange={(open) => { if (!open) setPropertyQuery(''); }}>
        <DropdownMenuSubTrigger
          className='h-8 gap-2 px-2 py-1.5'
          data-testid='list-card-properties-trigger'
          onPointerLeave={propertySubmenu.onTriggerPointerLeave}
          disabled={!canEditProperties}
        >
          <span>{t('list.settings.cardProperties', 'Card properties')}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuPortal>
          <DropdownMenuSubContent ref={propertySubmenu.contentRef} className='appflowy-scroller max-h-[360px] w-[220px] overflow-y-auto p-2' sideOffset={8}>
            <Input
              aria-label={t('list.settings.searchProperties', 'Search properties')}
              className='mb-2 h-8'
              data-testid='list-card-properties-search'
              onChange={(event) => setPropertyQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') event.stopPropagation();
              }}
              placeholder={t('list.settings.searchProperties', 'Search properties')}
              value={propertyQuery}
            />
            <DropdownMenuItem
              data-testid='list-card-properties-reset'
              disabled={!canEditProperties || settings.visiblePropertyIds === undefined || savingProperties}
              onSelect={(event) => { event.preventDefault(); updateProperties(null); }}
            >
              {t('list.settings.followViewProperties', 'Follow view visibility')}
            </DropdownMenuItem>
            <DropdownMenuSeparator className='my-1' />
            {matchingProperties.length === 0 ? (
              <div className='px-2 py-2 text-xs text-text-tertiary' role='status'>
                {t('list.settings.noMatchingProperties', 'No matching properties')}
              </div>
            ) : null}
            {matchingProperties.map((field) => (
              <DropdownMenuItem
                aria-checked={selectedIdSet.has(field.fieldId)}
                data-testid={`list-card-property-${field.fieldId}`}
                disabled={!canEditProperties || savingProperties}
                key={field.fieldId}
                onSelect={(event) => {
                  event.preventDefault();
                  const next = new Set(selectedIds);

                  if (next.has(field.fieldId)) next.delete(field.fieldId);
                  else next.add(field.fieldId);
                  updateProperties([...next]);
                }}
                role='menuitemcheckbox'
              >
                <span className='min-w-0 flex-1 truncate'>{field.fieldName || t('list.untitledProperty')}</span>
                {selectedIdSet.has(field.fieldId) ? <DropdownMenuItemTick /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuPortal>
      </DropdownMenuSub>
      <ListChoice
        label={t('list.settings.colorByProperty', 'Color rows by')}
        value={colorProperties.some((field) => field.fieldId === settings.colorFieldId) ? settings.colorFieldId! : ''}
        testId='list-color-field'
        disabled={!canEditSettings}
        options={[
          { label: t('list.settings.colorByNone', 'None'), value: '', testId: 'list-color-field-none' },
          ...colorProperties.map((field) => ({
            label: field.fieldType === FieldType.Checkbox
              ? t(field.fieldId === settings.colorFieldId && settings.colorUnchecked
                ? 'list.settings.colorCheckboxUnchecked' : 'list.settings.colorCheckboxChecked',
              { name: field.fieldName || t('list.untitledProperty') })
              : field.fieldName || t('list.untitledProperty'),
            value: field.fieldId,
            testId: `list-color-field-${field.fieldId}`,
          })),
        ]}
        onChange={(colorFieldId) => update({ colorFieldId: colorFieldId || null })}
      />
      {checkboxColorField && (
        <ListChoice<'checked' | 'unchecked'>
          label={t('list.settings.colorCheckboxMatch')}
          value={settings.colorUnchecked ? 'unchecked' : 'checked'}
          testId='list-color-checkbox-match'
          disabled={!canEditSettings}
          options={[
            { label: t('list.settings.colorChecked'), value: 'checked', testId: 'list-color-checkbox-checked' },
            { label: t('list.settings.colorUnchecked'), value: 'unchecked', testId: 'list-color-checkbox-unchecked' },
          ]}
          onChange={(match) => update({ colorCheckboxMatch: { fieldId: checkboxColorField.fieldId, match } })}
        />
      )}
    </div>
  );
}

export default ListLayoutSettings;

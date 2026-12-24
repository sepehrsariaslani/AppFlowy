import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { parseDocumentWidth, type DocumentWidth } from '@/application/document-width';
import { APP_EVENTS } from '@/application/constants';
import { mergeRowPageLayout, parseRowPageLayout } from '@/application/database-yjs/row-page-layout';
import { mergePageAppearance, parsePageAppearance, type PageFontStyle } from '@/application/page-appearance';
import { ViewService } from '@/application/services/domains';
import type { View } from '@/application/types';
import { useAppOperations, useEventEmitter } from '@/components/app/app.hooks';
import { findView } from '@/components/_shared/outline/utils';
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';

export function PageAppearanceMenu({
  view,
  workspaceId,
  rowId,
  disabled,
  onSaved,
}: {
  view: View;
  workspaceId?: string;
  rowId?: string | null;
  disabled: boolean;
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const { updatePage } = useAppOperations();
  const eventEmitter = useEventEmitter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const pending = useRef(false);
  const appearance = parsePageAppearance(view.extra);
  const isFullWidth = rowId
    ? parseRowPageLayout(view.extra).full_width
    : parseDocumentWidth(view.extra?.document_width)?.mode === 'full';
  const isDisabled = disabled || saving || !workspaceId || !updatePage;

  const save = async (
    update: Partial<Pick<typeof appearance, 'font' | 'small_text' | 'table_of_contents'>>,
    nextWidth?: DocumentWidth | null,
    nextRowFullWidth?: boolean
  ) => {
    if (pending.current || isDisabled || !workspaceId || !updatePage) return;
    pending.current = true;
    setSaving(true);
    setError(undefined);
    try {
      const navigation = await ViewService.getNavigation(workspaceId, view.view_id, 0);
      const latest = findView([navigation], view.view_id);

      if (!latest) throw new Error('Page missing from navigation');

      const extra = { ...latest.extra };

      if (!(latest.is_space ?? extra.is_space)) {
        delete extra.is_space;
        delete extra.space_permission;
      }

      const nextAppearance = { ...parsePageAppearance(extra), ...update };

      Object.assign(extra, mergePageAppearance(extra, nextAppearance));
      if (nextWidth !== undefined) {
        if (nextWidth) extra.document_width = nextWidth;
        else delete extra.document_width;
      }

      if (nextRowFullWidth !== undefined) {
        const rowLayout = parseRowPageLayout(extra);

        Object.assign(extra, mergeRowPageLayout(extra, { ...rowLayout, full_width: nextRowFullWidth }));
      }

      await updatePage(view.view_id, { name: latest.name, extra });
      onSaved?.();
    } catch {
      setError(t('pageActions.appearanceSaveError'));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  const toggleItem = (
    label: string,
    checked: boolean,
    onChange: (next: boolean) => void,
    testId: string,
    unavailable = false
  ) => (
    <DropdownMenuItem
      data-testid={testId}
      disabled={isDisabled || unavailable}
      title={unavailable ? t('pageActions.rowTocUnavailable') : undefined}
      onSelect={(event) => {
        event.preventDefault();
        onChange(!checked);
      }}
    >
      <span className="flex-1">{label}</span>
      <Switch checked={checked} tabIndex={-1} aria-hidden className="pointer-events-none" />
    </DropdownMenuItem>
  );

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="page-appearance-action" disabled={isDisabled}>
        <span aria-hidden="true" className="w-5 text-center text-base font-medium">Aa</span>
        <span>{t('pageActions.appearance')}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent data-testid="page-appearance-menu" className="w-[260px]">
        <div className="px-2 py-1 text-xs font-medium text-text-tertiary">{t('pageActions.fontStyle')}</div>
        <DropdownMenuRadioGroup
          value={appearance.font}
          onValueChange={(value) => void save({ font: value as PageFontStyle })}
        >
          {(['default', 'serif', 'mono'] as const).map((font) => (
            <DropdownMenuRadioItem key={font} data-testid={`page-font-${font}`} value={font} disabled={isDisabled}>
              <span className="flex-1">{t(`pageActions.font.${font}`)}</span>
              <span aria-hidden="true" className={font === 'serif' ? 'font-serif' : font === 'mono' ? 'font-mono' : ''}>Ag</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {toggleItem(t('pageActions.smallText'), appearance.small_text, (next) => void save({ small_text: next }), 'page-small-text')}
        {toggleItem(
          t('pageActions.fullWidth'),
          isFullWidth,
          (next) => void save({}, rowId ? undefined : next ? { mode: 'full' } : null, rowId ? next : undefined),
          'page-full-width'
        )}
        {toggleItem(
          t('pageActions.tableOfContents'),
          appearance.table_of_contents,
          (next) => void save({ table_of_contents: next }),
          'page-table-of-contents',
          Boolean(rowId)
        )}
        {rowId && <p className="px-2 text-xs text-text-tertiary">{t('pageActions.rowTocUnavailable')}</p>}
        {rowId && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              data-testid="page-customize-row-layout"
              disabled={disabled || !eventEmitter}
              onSelect={(event) => {
                event.preventDefault();
                if (!eventEmitter) return;
                eventEmitter.emit(APP_EVENTS.ROW_PAGE_CUSTOMIZE_LAYOUT, { rowId });
                onSaved?.();
              }}
            >
              <span aria-hidden="true" className="w-5 text-center">▥</span>
              {t('grid.rowPage.customizeLayout')}
            </DropdownMenuItem>
          </>
        )}
        {error && <p role="alert" className="px-2 py-1 text-xs text-text-error">{error}</p>}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

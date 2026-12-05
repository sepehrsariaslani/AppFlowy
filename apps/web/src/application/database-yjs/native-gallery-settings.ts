import type { DatabaseContextState } from '@/application/database-yjs/context';
import { GalleryCardSize, type GalleryLayoutSettings, UIVariant } from '@/application/types';

export function canReadNativeGallerySettings(context: DatabaseContextState) {
  const { activeViewId, dataSource, isDocumentBlock, isDashboardWidget, templateEditingRowId, variant } = context;

  return Boolean(activeViewId) && dataSource?.type !== 'history' && !isDocumentBlock && !isDashboardWidget &&
    !templateEditingRowId && variant !== UIVariant.Publish;
}

export function parseStoredGalleryCardSize(value: unknown): GalleryCardSize | undefined {
  if (value === 0 || value === '0') return GalleryCardSize.Small;
  if (value === 1 || value === '1') return GalleryCardSize.Medium;
  if (value === 2 || value === '2') return GalleryCardSize.Large;
  return undefined;
}

export function resolveGalleryCardSize(settings: Pick<GalleryLayoutSettings, 'cardSize' | 'storedCardSize'>, extra: unknown) {
  if (settings.storedCardSize !== undefined) return settings.storedCardSize;
  if (typeof extra === 'string') {
    try {
      extra = JSON.parse(extra);
    } catch {
      return settings.cardSize;
    }
  }
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const native = isRecord(extra) ? extra.appflowy_gallery_view_settings : null;

  if (isRecord(native)) {
    if (native.card_size === 'small') return GalleryCardSize.Small;
    if (native.card_size === 'medium') return GalleryCardSize.Medium;
    if (native.card_size === 'large') return GalleryCardSize.Large;
  }

  return settings.cardSize;
}

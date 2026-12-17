export interface PrintAsset { id: string; name: string; data: string }
export const PRINT_ASSET_LIMIT = 8;
export const PRINT_ASSET_FILE_LIMIT = 500_000;
const STORAGE_LIMIT = 2_500_000;

export function readPrintAssets(storage: Pick<Storage, 'getItem'>, key: string): PrintAsset[] {
  try {
    const raw = storage.getItem(key);

    if (!raw || raw.length > STORAGE_LIMIT) return [];
    const value: unknown = JSON.parse(raw);

    if (!Array.isArray(value)) return [];
    return value.filter((item): item is PrintAsset => item && typeof item === 'object' &&
      typeof item.id === 'string' && typeof item.name === 'string' && typeof item.data === 'string' &&
      item.id.length <= 128 && item.name.length <= 120 && item.data.length <= 700_000 &&
      /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(item.data)).slice(0, PRINT_ASSET_LIMIT);
  } catch { return []; }
}

export function writePrintAssets(storage: Pick<Storage, 'setItem'>, key: string, assets: PrintAsset[]): boolean {
  try {
    const encoded = JSON.stringify(assets);

    if (assets.length > PRINT_ASSET_LIMIT || encoded.length > STORAGE_LIMIT) return false;
    storage.setItem(key, encoded);
    return true;
  } catch { return false; }
}

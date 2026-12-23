// Reject drafts that cannot read live data before spending a build or publishing a preview.
export function readsLiveViewData(pkg) {
  if (!Object.keys(pkg.manifest.databases ?? {}).length) return false;
  const files=Object.entries(pkg.files).filter(([path])=>/\.(?:tsx?|jsx?|mjs)$/.test(path)).map(([,source])=>source);
  return files.some(source=>/@hambaft\/workers(?:\/react)?/.test(source)) &&
    files.some(source=>/\b(?:useDatabase|databases\s*\.\s*(?:query|subscribe|byKey))\s*\(/.test(source));
}

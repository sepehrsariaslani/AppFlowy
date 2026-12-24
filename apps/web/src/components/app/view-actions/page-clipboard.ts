import { copyTextToClipboard } from '@/utils/copy';

function pageContentRoot(viewId: string, rowId?: string | null): HTMLElement | null {
  if (rowId) {
    const rowPage = Array.from(document.querySelectorAll<HTMLElement>('[data-row-page-id]')).find(
      (element) => element.dataset.rowPageId === rowId
    );

    if (rowPage) return rowPage.querySelector<HTMLElement>('[data-slate-editor="true"]');
  }

  const documentPage = Array.from(document.querySelectorAll<HTMLElement>('[data-document-view-id]')).find(
    (element) => element.dataset.documentViewId === viewId
  );

  return documentPage?.querySelector<HTMLElement>('[data-slate-editor="true"]') ?? null;
}

export async function copyPageContents(viewId: string, rowId?: string | null): Promise<void> {
  const editor = pageContentRoot(viewId, rowId);
  const text = (editor?.innerText || editor?.textContent || '').trim();

  if (!text) throw new Error('Page content is unavailable');
  await copyTextToClipboard(text);
}

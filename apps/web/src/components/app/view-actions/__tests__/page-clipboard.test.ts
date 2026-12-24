import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { copyTextToClipboard } from '@/utils/copy';

import { copyPageContents } from '../page-clipboard';

jest.mock('@/utils/copy', () => ({ copyTextToClipboard: jest.fn() }));

describe('copy page contents', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    jest.mocked(copyTextToClipboard).mockReset();
  });

  it('copies document page text', async () => {
    document.body.innerHTML = '<div data-document-view-id="document-1"><div data-slate-editor="true">Page text</div></div>';

    await copyPageContents('document-1');

    expect(copyTextToClipboard).toHaveBeenCalledWith('Page text');
  });

  it('copies row page text when the row editor is hidden on another layout tab', async () => {
    document.body.innerHTML = '<div data-row-page-id="row-1"><div data-slate-editor="true" style="display: none">Row text</div></div>';

    await copyPageContents('database-1', 'row-1');

    expect(copyTextToClipboard).toHaveBeenCalledWith('Row text');
  });

  it('reports an empty editor rather than copying blank text', async () => {
    document.body.innerHTML = '<div data-document-view-id="document-1"><div data-slate-editor="true"></div></div>';

    await expect(copyPageContents('document-1')).rejects.toThrow('Page content is unavailable');
  });
});

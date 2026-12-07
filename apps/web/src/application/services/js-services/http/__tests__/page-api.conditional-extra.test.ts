import { getAxios, executeAPIVoidRequest } from '../core';
import { updatePageExtraIfUnchanged } from '../page-api';

jest.mock('../core', () => ({
  getAxios: jest.fn(),
  executeAPIVoidRequest: jest.fn(async (request: () => Promise<unknown>) => request()),
}));

describe('updatePageExtraIfUnchanged', () => {
  it('posts the expected and next metadata to the guarded route', async () => {
    const post = jest.fn().mockResolvedValue({ data: { code: 0 } });
    jest.mocked(getAxios).mockReturnValue({ post } as never);
    const expected = { extension: { keep: true } };
    const extra = { extension: { keep: true }, appflowy_row_page_layout_v1: { version: 1 } };

    await updatePageExtraIfUnchanged('workspace-id', 'view-id', expected, extra);

    expect(post).toHaveBeenCalledWith('/api/workspace/workspace-id/page-view/view-id/update-extra-if-unchanged', {
      expected_extra: expected,
      extra,
    });
    expect(executeAPIVoidRequest).toHaveBeenCalledTimes(1);
  });
});

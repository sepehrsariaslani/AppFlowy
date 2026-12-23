import { getAxios, executeAPIRequest, executeAPIVoidRequest } from '../core';
import { updatePageExtraIfUnchanged } from '../page-api';
import { getConfigValue } from '@/utils/runtime-config';

jest.mock('@/utils/runtime-config', () => ({ getConfigValue:jest.fn(()=>'auto') }));

jest.mock('../core', () => ({
  getAxios: jest.fn(),
  executeAPIRequest: jest.fn(async (request: () => Promise<{ data?: { data?: unknown } }>) => {
    const response = await request();
    return response?.data?.data;
  }),
  executeAPIVoidRequest: jest.fn(async (request: () => Promise<unknown>) => request()),
}));

describe('updatePageExtraIfUnchanged', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.mocked(getConfigValue).mockReturnValue('auto'));

  it('uses the verified legacy writer directly when the deployment declares it', async () => {
    jest.mocked(getConfigValue).mockReturnValue('legacy');
    const post=jest.fn().mockResolvedValue({data:{code:0}});
    const get=jest.fn().mockResolvedValue({data:{code:0,data:{view_id:'view-id',is_locked:false,extra:{keep:true}}}});
    jest.mocked(getAxios).mockReturnValue({get,post} as never);
    await updatePageExtraIfUnchanged('workspace-id','view-id',{keep:true},{keep:true,added:true});
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/api/workspace/workspace-id/page-view/view-id/update-extra',
      {extra:JSON.stringify({keep:true,added:true})});
  });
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
    expect(executeAPIRequest).not.toHaveBeenCalled();
  });

  it('uses the guarded legacy writer when the Cloud server lacks the atomic route', async () => {
    const expected = { extension: { keep: true } };
    const extra = { extension: { keep: true }, appflowy_row_page_layout_v1: { version: 1 } };
    const post = jest
      .fn()
      .mockRejectedValueOnce({ httpStatus: 404 })
      .mockResolvedValueOnce({ data: { code: 0 } });
    const get = jest.fn().mockResolvedValue({
      data: {
        code: 0,
        data: { view_id: 'view-id', extra: { extension: { keep: true } } },
      },
    });
    jest.mocked(getAxios).mockReturnValue({ get, post } as never);

    await updatePageExtraIfUnchanged('workspace-id', 'view-id', expected, extra);

    expect(get).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/workspace\/workspace-id\/view\/view-id\?depth=1&_=/),
      { skipResponseCache: true }
    );
    expect(post).toHaveBeenNthCalledWith(2, '/api/workspace/workspace-id/page-view/view-id/update-extra', {
      extra: JSON.stringify(extra),
    });
  });

  it('refuses to write through the legacy route when the fresh metadata has changed', async () => {
    const post = jest.fn().mockRejectedValueOnce({ httpStatus: 404 });
    const get = jest.fn().mockResolvedValue({
      data: {
        code: 0,
        data: { view_id: 'view-id', extra: { extension: { keep: false } } },
      },
    });
    jest.mocked(getAxios).mockReturnValue({ get, post } as never);

    await expect(
      updatePageExtraIfUnchanged(
        'workspace-id',
        'view-id',
        { extension: { keep: true } },
        { extension: { keep: true }, appflowy_row_page_layout_v1: { version: 1 } }
      )
    ).rejects.toMatchObject({ code: expect.any(Number) });

    expect(post).toHaveBeenCalledTimes(1);
  });

  it('does not use the legacy writer for authorization or metadata conflict errors', async () => {
    const post = jest.fn().mockRejectedValueOnce({ httpStatus: 403 });
    const get = jest.fn();
    jest.mocked(getAxios).mockReturnValue({ get, post } as never);

    await expect(
      updatePageExtraIfUnchanged('workspace-id', 'view-id', {}, { appflowy_row_page_layout_v1: { version: 1 } })
    ).rejects.toMatchObject({ httpStatus: 403 });

    expect(get).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledTimes(1);
  });
});

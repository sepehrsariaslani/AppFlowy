import { retryWorkerRequest } from '../worker-request';

it('retries temporary failures with a bounded delay', async () => {
  const request = jest.fn().mockRejectedValueOnce({ code:'worker_runner_unavailable' }).mockResolvedValue('ok');
  const wait = jest.fn().mockResolvedValue(undefined);

  await expect(retryWorkerRequest(request, () => true, ['worker_runner_unavailable'], wait)).resolves.toBe('ok');
  expect(request).toHaveBeenCalledTimes(2);
  expect(wait).toHaveBeenCalledWith(800);
});

it('does not retry a permission failure or a cancelled request', async () => {
  const denied = { code:'worker_denied' };
  const request = jest.fn().mockRejectedValue(denied);
  const wait = jest.fn().mockResolvedValue(undefined);

  await expect(retryWorkerRequest(request, () => true, ['unavailable'], wait)).rejects.toBe(denied);
  expect(request).toHaveBeenCalledTimes(1);
  expect(wait).not.toHaveBeenCalled();
  request.mockClear();
  request.mockRejectedValue({ code:'unavailable' });
  await expect(retryWorkerRequest(request, () => false, ['unavailable'], wait)).rejects.toEqual({ code:'unavailable' });
  expect(request).toHaveBeenCalledTimes(1);
});

it('stops after the retry limit', async () => {
  const request = jest.fn().mockRejectedValue({ code:'unavailable' });
  const wait = jest.fn().mockResolvedValue(undefined);

  await expect(retryWorkerRequest(request, () => true, ['unavailable'], wait)).rejects.toEqual({ code:'unavailable' });
  expect(request).toHaveBeenCalledTimes(3);
  expect(wait).toHaveBeenCalledTimes(2);
});

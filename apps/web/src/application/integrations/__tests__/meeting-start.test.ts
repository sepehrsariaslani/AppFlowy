import { consumeMeetingStart, navigateToMeetingStart, requestMeetingStart } from '../meeting-start';

it('keeps only a local one-shot chooser intent on successful navigation', async () => {
  const navigate = jest.fn().mockResolvedValue(undefined);

  await navigateToMeetingStart('success-view', navigate);
  expect(navigate).toHaveBeenCalledWith('success-view');
  expect(consumeMeetingStart('other-view')).toBe(false);
  expect(consumeMeetingStart('success-view')).toBe(true);
  expect(consumeMeetingStart('success-view')).toBe(false);
});

it('does not open a stale chooser after failed navigation', async () => {
  const failure = new Error('Navigation failed');

  await expect(navigateToMeetingStart('failed-view', async () => { throw failure; })).rejects.toBe(failure);
  expect(consumeMeetingStart('failed-view')).toBe(false);
});

it('does not discard a newer intent when an earlier navigation fails', async () => {
  await expect(navigateToMeetingStart('newer-view', async (id) => {
    requestMeetingStart(id);
    throw new Error('Previous navigation failed');
  })).rejects.toThrow('Previous navigation failed');
  expect(consumeMeetingStart('newer-view')).toBe(true);
  expect(consumeMeetingStart('newer-view')).toBe(false);
});

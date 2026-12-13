// A local user action may open the audio-source chooser after navigation. This
// intent is never synced into a document, where it could record a collaborator.
const starts = new Map<string, symbol>();

export function requestMeetingStart(viewId: string) {
  const intent = Symbol();

  starts.set(viewId, intent);
  return () => {
    if (starts.get(viewId) === intent) starts.delete(viewId);
  };
}

export function consumeMeetingStart(viewId: string) {
  return starts.delete(viewId);
}

export async function navigateToMeetingStart(viewId: string, navigate: (id: string) => Promise<void>) {
  const discard = requestMeetingStart(viewId);

  try {
    await navigate(viewId);
  } catch (error) {
    discard();
    throw error;
  }
}

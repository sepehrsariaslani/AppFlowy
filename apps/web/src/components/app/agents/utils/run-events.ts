import type { RunEvent } from '../api';

// Keep consecutive text chunks together while retaining the order of other events.
export function appendRunEvents(previous: RunEvent[], batch: RunEvent[]): RunEvent[] {
  const next = previous.slice();

  for (let index = 0; index < batch.length;) {
    const event = batch[index++];

    if (event.type !== 'delta') {
      next.push(event);
      continue;
    }

    const chunks = [event.text ?? ''];

    while (batch[index]?.type === 'delta') chunks.push(batch[index++].text ?? '');

    const last = next[next.length - 1];
    const text = chunks.join('');

    if (last?.type === 'delta') next[next.length - 1] = { ...last, text: (last.text ?? '') + text };
    else next.push(chunks.length === 1 ? event : { ...event, text });
  }

  return next;
}

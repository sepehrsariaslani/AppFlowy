// Adapted from OpenMausBot src/lib/send-key.ts (Apache-2.0).
// Copyright 2026 Supamaus Software Private Limited and OpenMausBot contributors.
// See apps/web/src/app/agent-studio/licenses/openmausbot/{LICENSE,NOTICE}.
// isComposing, or keyCode 229: WebKit delivers the confirming Enter after compositionend.
export function imeComposing(event: Pick<KeyboardEvent, 'isComposing' | 'keyCode'>): boolean {
  return event.isComposing || event.keyCode === 229;
}

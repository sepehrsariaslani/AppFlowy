import { Element, type Node } from 'slate';

import { CustomEditor } from '@/application/slate-yjs/command';
import { BlockType } from '@/application/types';

import { stripTranscriptReferences } from './ai-meeting.utils';

const timingMs = (seconds: unknown): number | null => {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return null;
  const ms = Math.round(seconds * 1000);
  return Number.isSafeInteger(ms) ? ms : null;
};

function vttTime(ms: number): string {
  const parts = [Math.floor(ms / 3600000), Math.floor(ms % 3600000 / 60000), Math.floor(ms % 60000 / 1000)];
  return parts.map((part) => String(part).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0');
}

const plainCue = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/\s+/gu, ' ').trim();

/** An incomplete transcript keeps the text download; never manufacture cue timing. */
export function buildMeetingTranscriptVtt(
  node: Node | undefined,
  resolveSpeakerName: (speakerId?: string) => string
): string | undefined {
  if (!node || !Element.isElement(node)) return;
  const cues: Array<{ start: number; end: number; text: string }> = [];
  for (const child of node.children) {
    if (!Element.isElement(child) || child.type !== BlockType.AIMeetingSpeakerBlock) {
      if (stripTranscriptReferences(CustomEditor.getBlockTextContent(child)).trim()) return;
      continue;
    }
    const text = plainCue(stripTranscriptReferences(
      child.children.map((section) => CustomEditor.getBlockTextContent(section)).join('\n')
    ));
    if (!text) continue;
    const data = child.data as Record<string, unknown> | undefined;
    const start = timingMs(data?.timestamp);
    const end = timingMs(data?.end_timestamp);
    if (start === null || end === null || end <= start) return;
    const id = data?.speaker_id ?? data?.speakerId;
    const speaker = plainCue(resolveSpeakerName(typeof id === 'string' ? id : undefined));
    cues.push({ start, end, text: speaker ? speaker + ': ' + text : text });
  }
  if (!cues.length) return;
  cues.sort((first, second) => first.start - second.start);
  return 'WEBVTT\n\n' + cues.map(({ start, end, text }) =>
    vttTime(start) + ' --> ' + vttTime(end) + '\n' + text
  ).join('\n\n') + '\n';
}

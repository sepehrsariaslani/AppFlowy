import { Element, Node, Text } from 'slate';

import { CustomEditor } from '@/application/slate-yjs/command';
import { BlockType, YjsEditorKey } from '@/application/types';

export interface MeetingSummarySource {
  blockId: string;
  content: string;
  sourceType: 'transcript' | 'notes';
  speakerName?: string;
}

/** Flutter's ReferenceBlockExtractor uses paragraph IDs, not speaker container IDs. */
export function extractMeetingSummarySources({
  transcriptNode,
  notesNode,
  resolveSpeakerName,
}: {
  transcriptNode?: Node;
  notesNode?: Node;
  resolveSpeakerName: (speakerId?: string) => string;
}): MeetingSummarySource[] {
  const sources: MeetingSummarySource[] = [];
  const visit = (node: Node, sourceType: MeetingSummarySource['sourceType'], speakerName?: string) => {
    if (!Element.isElement(node) || node.type === YjsEditorKey.text) return;
    const data = node.data as Record<string, unknown> | undefined;
    const sourceSpeaker = node.type === BlockType.AIMeetingSpeakerBlock
      ? resolveSpeakerName((data?.speaker_id ?? data?.speakerId) as string | undefined)
      : speakerName;


    // Read only this block's text; nested blocks retain their own source IDs.
    const content = node.children
      .filter((child) => Text.isText(child) || (Element.isElement(child) && child.type === YjsEditorKey.text))
      .map((child) => CustomEditor.getBlockTextContent(child))
      .join('')
      .trim();

    if (node.blockId && content) sources.push({ blockId: node.blockId, content, sourceType, speakerName: sourceSpeaker });
    node.children.forEach((child) => visit(child, sourceType, sourceSpeaker));
  };

  if (transcriptNode && Element.isElement(transcriptNode)) transcriptNode.children.forEach((child) => visit(child, 'transcript'));
  if (notesNode && Element.isElement(notesNode)) notesNode.children.forEach((child) => visit(child, 'notes'));
  return sources;
}

export function formatMeetingSummarySources(sources: MeetingSummarySource[]) {
  return (['transcript', 'notes'] as const)
    .map((sourceType) => {
      const lines = sources.filter((source) => source.sourceType === sourceType).map((source) =>
        `[BLOCK:${source.blockId}] ${source.speakerName ? `${source.speakerName}: ` : ''}${source.content}`
      );

      return lines.length ? `${sourceType === 'transcript' ? 'Transcript' : 'Manual Notes'}:\n${lines.join('\n')}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

/** Convert Flutter's {ref:id1,id2} syntax while retaining surrounding rich text. */
export function parseSummaryReferences(
  nodes: Text[],
  allowedBlockIds: ReadonlySet<string>,
  counter: Map<string, number>
): Text[] {
  const content = nodes.map((node) => node.text).join('');
  const result: Text[] = [];
  const copyRange = (from: number, to: number) => {
    let offset = 0;

    for (const node of nodes) {
      const start = Math.max(from - offset, 0);
      const end = Math.min(to - offset, node.text.length);

      if (end > start) result.push({ ...node, text: node.text.slice(start, end) });
      offset += node.text.length;
      if (offset >= to) break;
    }
  };

  let position = 0;

  for (const match of content.matchAll(/\{ref:([^}]+)\}/g)) {
    const start = match.index!;

    copyRange(position, start);
    const ids = [...new Set(match[1].split(',').map((id) => id.trim()).filter(Boolean))]
      .filter((id) => allowedBlockIds.has(id));

    ids.forEach((id) => { if (!counter.has(id)) counter.set(id, counter.size + 1); });
    ids.sort((a, b) => counter.get(a)! - counter.get(b)!);
    ids.forEach((id) => result.push({ text: '^', reference: { blockIds: [id], number: counter.get(id)! } } as Text));
    position = start + match[0].length;
  }

  if (position === 0) return nodes;
  copyRange(position, content.length);
  return result.length ? result : [{ text: '' }];
}

function citedBlockIds(nodes: Iterable<Node>) {
  const ids = new Set<string>();

  for (const node of nodes) {
    for (const [leaf] of Node.texts(node)) {
      const reference = leaf.reference;
      const blockIds = typeof reference === 'object' && reference !== null ? reference.blockIds : undefined;

      if (!Array.isArray(blockIds)) continue;
      for (const id of blockIds) {
        if (typeof id === 'string' && id.trim()) ids.add(id);
      }
    }
  }

  return ids;
}

/** Resolve only unique citations pointing at blocks in this meeting's source sections. */
function resolveMeetingSourceTypes(ids: ReadonlySet<string>, notes?: Node, transcript?: Node) {
  const matches = new Map<string, MeetingSummarySource['sourceType'] | null>();
  if (!ids.size) return matches;
  const sections = [['notes', notes], ['transcript', transcript]] as const;

  for (const [type, section] of sections) {
    if (!section) continue;
    for (const [child] of Node.descendants(section)) {
      if (!Element.isElement(child) || !child.blockId || !ids.has(child.blockId)) continue;
      // Repeated IDs don't yield a reliable review target.
      matches.set(child.blockId, matches.has(child.blockId) ? null : type);
    }
  }

  return matches;
}

export function getMeetingReviewCounts(summary: Node, notes?: Node, transcript?: Node) {
  const ids = citedBlockIds([summary]);
  const matches = resolveMeetingSourceTypes(ids, notes, transcript);
  const counts = { notes: 0, transcript: 0, unavailable: 0 };

  for (const id of ids) counts[matches.get(id) ?? 'unavailable'] += 1;
  return counts;
}

const ACTION_SECTION_HEADINGS = new Set([
  'action items', 'follow-up actions', 'next steps',
  'کارهای پیگیری', 'کارهای بعدی', 'اقدام های بعدی', 'اقدامات بعدی', 'گام های بعدی',
  'اقدام ها', 'اقدام های جلسه', 'اقدامات جلسه', 'موارد پیگیری',
]);
const DECISION_SECTION_HEADINGS = new Set([
  'decisions', 'key decisions', 'decisions made', 'تصمیم ها', 'تصمیمات',
  'تصمیم های جلسه', 'تصمیم های کلیدی', 'تصمیم های گرفته شده', 'تصمیمات جلسه',
]);
const SECTION_PREVIEW_LIMIT = 20;

function directItemTextNodes(block: Element) {
  return block.children.filter((child) => Text.isText(child) || (Element.isElement(child) && child.type === YjsEditorKey.text));
}

function sectionItemText(block: Element) {
  return directItemTextNodes(block)
    .flatMap((child) => [...Node.texts(child)].map(([text]) => text.reference ? '' : text.text))
    .join('')
    .trim();
}

/** This previews explicit list blocks, not inferred tasks or executable input. */
function getMeetingListPreview(summary: Node, headings: ReadonlySet<string>, onItem?: (item: Element) => void) {
  const items: string[] = [];
  const sourceItems: string[] = [];

  if (!Element.isElement(summary)) return { items, sourceItems, hasMore: false };
  let inSection = false;

  for (const child of summary.children) {
    if (!Element.isElement(child)) continue;
    if (child.type === BlockType.HeadingBlock) {
      const heading = sectionItemText(child).toLowerCase()
        .replace(/^[0-9۰-۹٠-٩]+[.):-]\s*/, '')
        .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
        .replace(/\u200c/g, ' ').replace(/\s+/g, ' ')
        .replace(/[:：]\s*$/, '').trim();

      inSection = headings.has(heading);
      continue;
    }

    if (!inSection || (child.type !== BlockType.BulletedListBlock &&
        child.type !== BlockType.NumberedListBlock && child.type !== BlockType.TodoListBlock)) continue;
    const text = sectionItemText(child);

    if (!text) continue;
    if (items.length === SECTION_PREVIEW_LIMIT) return { items, sourceItems, hasMore: true };
    sourceItems.push(text);
    onItem?.(child);
    items.push(text.length > 400 ? `${text.slice(0, 399).trimEnd()}…` : text);
  }

  return { items, sourceItems, hasMore: false };
}

export const getMeetingActionPreview = (summary: Node) => getMeetingListPreview(summary, ACTION_SECTION_HEADINGS);
export const getMeetingDecisionPreview = (summary: Node) => getMeetingListPreview(summary, DECISION_SECTION_HEADINGS);

/** A source shortcut exists only for a citation on that displayed item. */
function getMeetingListPreviewWithSources(summary: Node, headings: ReadonlySet<string>, notes?: Node, transcript?: Node) {
  const itemRefs: Set<string>[] = [];
  const preview = getMeetingListPreview(summary, headings, (item) => {
    itemRefs.push(citedBlockIds(directItemTextNodes(item)));
  });
  const matches = resolveMeetingSourceTypes(new Set(itemRefs.flatMap((ids) => [...ids])), notes, transcript);
  const sources = itemRefs.map((ids) => (['transcript', 'notes'] as const).flatMap((key) => {
    const blockIds = [...ids].filter((id) => matches.get(id) === key);

    // One shortcut per tab; never guess which of several citations is primary.
    return blockIds.length > 0 ? [{ key, blockId: blockIds.length === 1 ? blockIds[0] : undefined }] : [];
  }));

  return { ...preview, sources };
}

export const getMeetingActionPreviewWithSources = (summary: Node, notes?: Node, transcript?: Node) =>
  getMeetingListPreviewWithSources(summary, ACTION_SECTION_HEADINGS, notes, transcript);

export const getMeetingDecisionPreviewWithSources = (summary: Node, notes?: Node, transcript?: Node) =>
  getMeetingListPreviewWithSources(summary, DECISION_SECTION_HEADINGS, notes, transcript);

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState, useSyncExternalStore } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { Element, Node } from 'slate';
import * as Y from 'yjs';

import translations from '@/@types/translations/en.json';
import { getSubscriptionLink } from '@/application/services/domains/billing';
import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { traverseBlock } from '@/application/slate-yjs/utils/convert';
import { createBlock, deleteBlock, getBlock, getChildrenArray, initializeDocumentStructure, updateBlockParent } from '@/application/slate-yjs/utils/yjs';
import { AIMeetingBlockData, BlockType, SubscriptionInterval, SubscriptionPlan, YjsEditorKey, YSharedRoot } from '@/application/types';
import { notify } from '@/components/_shared/notify';
import { AIMeetingNode } from '@/components/editor/editor.type';

import { applyAudioTranscript, initializeMeetingSections, updateMeetingData } from '../ai-meeting.import';
import { replaceBlockChildrenWithMarkdown } from '../ai-meeting.summary-regenerate';
import { AIMeetingBlock } from '../AIMeetingBlock';
import { buildMeetingTranscriptVtt } from '../meeting-transcript-vtt';
import { MeetingTranscriptSearch } from '../MeetingTranscriptSearch';

let mockEditor: YjsEditor;
let mockReadOnly = false;
const mockFetch = jest.fn();
const mockSessionCurrent = jest.fn(() => true);
const mockMeetingSourceScroll = jest.fn();
const docs: Y.Doc[] = [];
const mockT = (key: string, options?: Record<string, unknown>) => {
  const value = key.split('.').reduce<unknown>((current, part) => (current as Record<string, unknown>)?.[part], translations);

  return typeof value === 'string'
    ? value.replace(/\{\{(\w+)\}\}/g, (token, variable: string) => String(options?.[variable] ?? token))
    : options?.defaultValue ?? key;
};

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }));
jest.mock('slate-react', () => ({ useReadOnly: () => mockReadOnly, useSlateStatic: () => mockEditor }));
jest.mock('@/components/app/app.hooks', () => ({ useAIEnabled: () => true }));
jest.mock('@/components/app/hooks/useServerInfo', () => ({ useIsOfficialHosted: () => true, useServerInfoState: () => ({ info: { enable_meeting: true } }) }));
jest.mock('@/application/services/domains/billing', () => ({ getSubscriptionLink: jest.fn() }));
jest.mock('@/components/editor/EditorContext', () => ({ useEditorContext: () => ({ workspaceId: 'workspace', viewId: 'view' }) }));
jest.mock('@/components/chat/request/writer-request', () => ({ WriterRequest: jest.fn().mockImplementation(() => ({ fetchAIAssistant: mockFetch })) }));
jest.mock('@/application/session/token', () => ({
  ...jest.requireActual('@/application/session/token'),
  isTokenSessionCurrent: () => mockSessionCurrent(),
}));
jest.mock('@/components/_shared/notify', () => ({ notify: { error: jest.fn(), success: jest.fn() } }));
jest.mock('../AIMeetingRecording', () => ({ AIMeetingRecording: () => null }));
jest.mock('@/components/_shared/popover', () => ({
  Popover: ({ open, children }: { open: boolean; children: React.ReactNode }) => open ? children : null,
}));
jest.mock('../useAIMeetingImport', () => ({
  useAIMeetingImport: () => ({ available: !mockReadOnly, busy: false, stage: 'idle', language: 'en', setLanguage: jest.fn() }),
}));
jest.mock('../ai-meeting.summary-regenerate', () => ({
  ...jest.requireActual('../ai-meeting.summary-regenerate'),
  fetchSummaryRegenerateTemplateConfig: jest.fn(async () => null),
}));

function renderMeeting(missingSummary = false, mountReferenceTargets = false, multipleSources = false) {
  const doc = new Y.Doc();

  docs.push(doc);
  initializeDocumentStructure(doc, false, 'summary-ui');
  const sharedRoot = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
  const meeting = createBlock(sharedRoot, { ty: BlockType.AIMeetingBlock, data: { title: 'Imported video', speaker_info_map: { A: { name: 'Annie' } } } });

  updateBlockParent(sharedRoot, meeting, getBlock(sharedRoot.get(YjsEditorKey.document).get(YjsEditorKey.page_id), sharedRoot), 0);
  mockEditor = { sharedRoot, isElementReadOnly: () => false } as unknown as YjsEditor;
  const blockId = meeting.get(YjsEditorKey.block_id);

  initializeMeetingSections(mockEditor, blockId);
  const [summaryId, notesId, transcriptId] = getChildrenArray(meeting.get(YjsEditorKey.block_children), sharedRoot).toArray();

  applyAudioTranscript(mockEditor, blockId, transcriptId, {
    id: 'job', text: 'Fix the search shortcut.', segments: [
      { speaker: 'A', start: 403, end: 410, text: 'Fix the search shortcut.' },
      ...(multipleSources ? [{ speaker: 'B', start: 412, end: 418, text: 'Review the shortcut.' }] : []),
    ],
  });
  if (missingSummary) deleteBlock(sharedRoot, summaryId);
  const subscribe = (onChange: () => void) => {
    doc.on('update', onChange);
    return () => doc.off('update', onChange);
  };

  const getSnapshot = () => JSON.stringify(traverseBlock(blockId, sharedRoot));

  function MeetingView() {
    const node = JSON.parse(useSyncExternalStore(subscribe, getSnapshot)) as AIMeetingNode;

    return (
      <MemoryRouter>
        <AIMeetingBlock node={node}>
          {node.children.filter(Element.isElement).map((section) => (
            <div className='block-element' data-block-type={section.type} key={section.blockId}>
              {section.type === BlockType.AIMeetingTranscriptionBlock
                ? section.children.filter(Element.isElement).map((child) => (
                    <div key={child.blockId} data-meeting-speaker-block={child.blockId}>
                      <div contentEditable={false} data-meeting-transcript-focus tabIndex={-1} />
                      {mountReferenceTargets ? child.children.filter(Element.isElement).map((part) => (
                        <span key={part.blockId} data-block-id={part.blockId} ref={(element) => {
                          if (element) element.scrollIntoView = () => mockMeetingSourceScroll(part.blockId);
                        }}>{Node.string(part)}</span>
                      )) : Node.string(child)}
                    </div>
                  ))
                : Node.string(section)}
            </div>
          ))}
        </AIMeetingBlock>
      </MemoryRouter>
    );
  }

  return { ...render(<MeetingView />), sharedRoot, blockId, summaryId, notesId, transcriptId };
}

const originalResizeObserver = Object.getOwnPropertyDescriptor(window, 'ResizeObserver');

beforeAll(() => {
  if (!originalResizeObserver) Object.defineProperty(window, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe() { /* no layout in JSDOM */ }
      unobserve() { /* no layout in JSDOM */ }
      disconnect() { /* no layout in JSDOM */ }
    },
  });
});
afterAll(() => {
  if (!originalResizeObserver) Reflect.deleteProperty(window, 'ResizeObserver');
});

beforeEach(() => {
  jest.clearAllMocks();
  mockReadOnly = false;
  mockSessionCurrent.mockReturnValue(true);
  mockFetch.mockReset();
  jest.spyOn(CustomEditor, 'setBlockData').mockImplementation((editor, blockId, updates) => {
    updateMeetingData(editor, blockId, updates as Partial<AIMeetingBlockData>);
  });
  jest.spyOn(console, 'debug').mockImplementation(jest.fn());
});
afterEach(() => {
  cleanup();
  docs.splice(0).forEach((doc) => doc.destroy());
  jest.restoreAllMocks();
});

describe('AI transcript summary UI with the real generation hook and Yjs document', () => {
  it('repairs a missing Summary, generates from the transcript, then displays and persists the cited result', async () => {
    const { container, sharedRoot, blockId, transcriptId } = renderMeeting(true);
    const transcriptBefore = traverseBlock(transcriptId, sharedRoot)!;
    const sourceId = ((transcriptBefore.children[0] as Element).children[0] as Element).blockId!;
    let finish!: () => void;
    const streamPromise = new Promise<void>((resolve) => { finish = resolve; });

    mockFetch.mockImplementation(async (_payload, callback) => {
      callback(`- Fix the search shortcut {ref:${sourceId}}.`, '');
      return { streamPromise };
    });
    const generate = screen.getByRole('button', { name: 'Generate summary' });

    expect(screen.getByRole('textbox').parentElement?.contains(generate)).toBe(true);
    expect(screen.getByRole('button', { name: 'Summary' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
    fireEvent.click(generate);
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    expect(container.querySelector('[data-ai-meeting-active="summary"][aria-busy="true"]')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Generating AI summary');
    const cancel = screen.getByRole('button', { name: 'Cancel' });

    expect(cancel.disabled).toBe(false);
    expect(screen.getByRole('textbox').parentElement?.contains(cancel)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Generating' })).toBeNull();
    await act(async () => { finish(); await streamPromise; });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Regenerate' })).toBeTruthy());
    expect(container.querySelector('[data-ai-meeting-active="summary"][aria-busy="false"]')).toBeTruthy();
    expect(screen.getByText('Fix the search shortcut ^.')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    const savedSummary = traverseBlock(blockId, sharedRoot)!.children.find((child) => Element.isElement(child) && child.type === BlockType.AIMeetingSummaryBlock)!;

    expect([...Node.texts(savedSummary)].find(([leaf]) => leaf.reference)?.[0].reference).toEqual({ blockIds: [sourceId], number: 1 });
    expect(traverseBlock(transcriptId, sharedRoot)).toEqual(transcriptBefore);
    const reopened = new Y.Doc();

    docs.push(reopened);
    Y.applyUpdate(reopened, Y.encodeStateAsUpdate(sharedRoot.doc!));
    expect(traverseBlock(blockId, reopened.getMap(YjsEditorKey.data_section) as YSharedRoot)).toEqual(traverseBlock(blockId, sharedRoot));
  });

  it('saves the Persian language without submitting, then generates on deliberate click', async () => {
    const { sharedRoot, blockId, summaryId, transcriptId } = renderMeeting();
    const transcriptBefore = traverseBlock(transcriptId, sharedRoot)!;
    const sourceId = ((transcriptBefore.children[0] as Element).children[0] as Element).blockId!;
    const previousSummary = traverseBlock(summaryId, sharedRoot);

    fireEvent.keyDown(screen.getByRole('button', { name: 'Summary options' }), { key: 'ArrowDown' });
    const language = await screen.findByRole('menuitem', { name: 'Language English' });

    fireEvent.click(language);
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Persian' }));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(mockFetch).not.toHaveBeenCalled();
    expect(traverseBlock(summaryId, sharedRoot)).toEqual(previousSummary);
    expect(traverseBlock(blockId, sharedRoot)?.data.summary_language).toBe('fa');

    mockFetch.mockImplementation(async (_payload, callback) => {
      callback(`- پیگیری تسک {ref:${sourceId}}.`, '');
      return { streamPromise: Promise.resolve() };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Generate summary' }));
    expect(await screen.findByText('پیگیری تسک ^.')).toBeTruthy();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0].customPrompt).toContain('Output language: Persian (fa).');
    const savedSummary = traverseBlock(summaryId, sharedRoot)!;

    expect([...Node.texts(savedSummary)].find(([leaf]) => leaf.reference)?.[0].reference).toEqual({
      blockIds: [sourceId],
      number: 1,
    });
    expect(traverseBlock(transcriptId, sharedRoot)).toEqual(transcriptBefore);
  });

  it('reviews locally visible citations and flags a source that was removed', async () => {
    const { sharedRoot, blockId, transcriptId } = renderMeeting();
    const transcript = traverseBlock(transcriptId, sharedRoot)!;
    const source = ((transcript.children[0] as Element).children[0] as Element).blockId!;

    mockFetch.mockImplementation(async (_payload, callback) => {
      callback(`- Send the brief {ref:${source}}.\n- Confirm the brief {ref:${source}}.`, '');
      return { streamPromise: Promise.resolve() };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Generate summary' }));
    const review = await screen.findByTestId('meeting-summary-review');

    fireEvent.click(within(review).getByText('Review summary sources'));
    expect(within(review).getByTestId('meeting-review-transcript-count').textContent).toBe('1');

    const before = traverseBlock(blockId, sharedRoot);
    const transcriptTab = screen.getByRole('button', { name: 'Transcript' });

    fireEvent.click(within(review).getByRole('button', { name: /Open transcript/ }));
    expect(document.activeElement).toBe(transcriptTab);
    expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Summary' }));
    act(() => { deleteBlock(sharedRoot, source); });
    fireEvent.click(within(screen.getByTestId('meeting-summary-review')).getByText('Review summary sources'));
    expect(screen.getByTestId('meeting-review-unavailable').textContent).toContain('1');
    expect(screen.queryByRole('button', { name: /Open transcript/ })).toBeNull();
  });

  it('previews the first summary without changing the existing Yjs meeting until Save', async () => {
    const { sharedRoot, blockId, summaryId } = renderMeeting();
    expect(Node.string(traverseBlock(summaryId, sharedRoot)!)).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
    const beforePreview = traverseBlock(blockId, sharedRoot);

    mockFetch.mockImplementation(async (_payload, callback) => {
      callback('Candidate first summary.', '');
      return { streamPromise: Promise.resolve() };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Preview a new summary' }));
    const draft = await screen.findByTestId('meeting-summary-draft');

    expect(within(draft).getByText('Candidate first summary.')).toBeTruthy();
    expect(traverseBlock(blockId, sharedRoot)).toEqual(beforePreview);
    expect(screen.queryByRole('button', { name: 'Generate summary' })).toBeNull();
    fireEvent.click(within(draft).getByRole('button', { name: 'Save as first summary' }));

    expect(screen.queryByTestId('meeting-summary-draft')).toBeNull();
    expect(Node.string(traverseBlock(summaryId, sharedRoot)!)).toBe('Candidate first summary.');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])('only shows a deferred preview failure in the current session (%s)', async (current) => {
    jest.spyOn(console, 'error').mockImplementation(jest.fn());
    const { sharedRoot, summaryId } = renderMeeting();
    const before = traverseBlock(summaryId, sharedRoot);
    let fail!: (error: Error) => void;

    mockFetch.mockImplementation(() => new Promise((_resolve, reject) => {
      fail = reject;
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Preview a new summary' }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));

    mockSessionCurrent.mockReturnValue(current);
    await act(async () => { fail(new Error('Deferred preview failure')); });

    if (current) expect(notify.error).toHaveBeenCalledWith(expect.stringContaining(translations.document.aiMeeting.regenerate.failed));
    else expect(notify.error).not.toHaveBeenCalled();
    expect(screen.queryByTestId('meeting-summary-draft')).toBeNull();
    expect(traverseBlock(summaryId, sharedRoot)).toEqual(before);
  });

  it('does not save a first draft after its source is removed', async () => {
    const { sharedRoot, summaryId, transcriptId } = renderMeeting();
    const transcript = traverseBlock(transcriptId, sharedRoot)!;
    const sourceId = ((transcript.children[0] as Element).children[0] as Element).blockId!;
    const before = traverseBlock(summaryId, sharedRoot);

    mockFetch.mockImplementation(async (_payload, callback) => {
      callback('Stale first draft.', '');
      return { streamPromise: Promise.resolve() };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Preview a new summary' }));
    await screen.findByTestId('meeting-summary-draft');
    act(() => { deleteBlock(sharedRoot, sourceId); });
    fireEvent.click(screen.getByRole('button', { name: 'Save as first summary' }));

    expect(traverseBlock(summaryId, sharedRoot)).toEqual(before);
    expect(notify.error).toHaveBeenCalledWith(translations.document.aiMeeting.draft.changed);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('does not request a preview for an empty read-only summary', () => {
    mockReadOnly = true;
    renderMeeting();

    expect(screen.queryByRole('button', { name: 'Preview a new summary' })).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('keeps the saved summary until a draft is explicitly applied', async () => {
    const { sharedRoot, summaryId } = renderMeeting();

    act(() => { replaceBlockChildrenWithMarkdown({ editor: mockEditor, blockId: summaryId, markdown: 'Saved version.' }); });
    const original = traverseBlock(summaryId, sharedRoot);

    mockFetch.mockImplementation(async (_payload, callback) => {
      callback('Candidate replacement.', '');
      return { streamPromise: Promise.resolve() };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Preview a new summary' }));
    let draft = await screen.findByTestId('meeting-summary-draft');
    expect(within(draft).getByText('Candidate replacement.')).toBeTruthy();
    expect(traverseBlock(summaryId, sharedRoot)).toEqual(original);

    fireEvent.click(within(draft).getByRole('button', { name: 'Discard draft' }));
    expect(screen.queryByTestId('meeting-summary-draft')).toBeNull();
    expect(traverseBlock(summaryId, sharedRoot)).toEqual(original);

    fireEvent.click(screen.getByRole('button', { name: 'Preview a new summary' }));
    draft = await screen.findByTestId('meeting-summary-draft');
    fireEvent.click(within(draft).getByRole('button', { name: 'Replace saved summary' }));
    expect(screen.queryByTestId('meeting-summary-draft')).toBeNull();
    expect(Node.string(traverseBlock(summaryId, sharedRoot)!)).toBe('Candidate replacement.');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('does not apply a draft over an edited saved summary', async () => {
    const { sharedRoot, summaryId } = renderMeeting();

    act(() => { replaceBlockChildrenWithMarkdown({ editor: mockEditor, blockId: summaryId, markdown: 'Saved version.' }); });
    mockFetch.mockImplementation(async (_payload, callback) => {
      callback('Proposed replacement.', '');
      return { streamPromise: Promise.resolve() };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Preview a new summary' }));
    const draft = await screen.findByTestId('meeting-summary-draft');

    act(() => { replaceBlockChildrenWithMarkdown({ editor: mockEditor, blockId: summaryId, markdown: 'Collaborator edit.' }); });
    fireEvent.click(within(draft).getByRole('button', { name: 'Replace saved summary' }));
    expect(Node.string(traverseBlock(summaryId, sharedRoot)!)).toBe('Collaborator edit.');
    expect(notify.error).toHaveBeenCalledWith(translations.document.aiMeeting.draft.changed);
    expect(screen.queryByTestId('meeting-summary-draft')).toBeNull();
  });

  it.each(['۵. اقدام‌های بعدی:', 'اقدام‌ها', '۶. اقدام‌هاي جلسه:', 'اقدامات جلسه', 'موارد پيگيري：'])(
    'shows only explicit action-section list blocks for %s without requesting AI or adding tasks', async (heading) => {
      const { sharedRoot, blockId, summaryId, transcriptId } = renderMeeting();
      const transcript = traverseBlock(transcriptId, sharedRoot)!;
      const sourceId = ((transcript.children[0] as Element).children[0] as Element).blockId!;

      act(() => {
        replaceBlockChildrenWithMarkdown({
          editor: mockEditor,
          blockId: summaryId,
          markdown: [
            '## گفت‌وگو', '- این مورد فقط گفت‌وگوست', '', `## ${heading}`,
            `- بازبینی طرح {ref:${sourceId}}`, '- [ ] تماس با مسئول پروژه',
            '', '## نتیجه', '- این جمله اقدام نیست',
          ].join('\n'),
          referenceBlockIds: new Set([sourceId]),
        });
      });
      const before = traverseBlock(blockId, sharedRoot);
      const preview = await screen.findByTestId('meeting-action-preview');

      fireEvent.click(within(preview).getByText('Review action items'));
      expect(within(preview).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'بازبینی طرح', 'تماس با مسئول پروژه',
      ]);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    }
  );

  it('opens the source tab and scrolls to the one cited paragraph without writing the meeting', async () => {
    const { sharedRoot, blockId, summaryId, transcriptId } = renderMeeting(false, true);
    const transcript = traverseBlock(transcriptId, sharedRoot)!;
    const source = ((transcript.children[0] as Element).children[0] as Element).blockId!;

    act(() => replaceBlockChildrenWithMarkdown({
      editor: mockEditor, blockId: summaryId,
      markdown: `## اقدام‌ها\n\n- بازبینی طرح {ref:${source}}\n- پیگیری داخلی`,
      referenceBlockIds: new Set([source]),
    }));
    const preview = within(await screen.findByTestId('meeting-action-preview'));

    fireEvent.click(preview.getByText('Review action items'));
    expect(preview.getAllByRole('button', { name: /Open transcript:/ })).toHaveLength(1);
    expect(preview.queryByRole('button', { name: /Open transcript: پیگیری داخلی/ })).toBeNull();
    fireEvent.click(preview.getByRole('checkbox', { name: 'بازبینی طرح' }));
    const before = traverseBlock(blockId, sharedRoot);

    fireEvent.click(preview.getByRole('button', { name: 'Open transcript: بازبینی طرح' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Transcript' }));
    expect(mockMeetingSourceScroll).toHaveBeenCalledTimes(1);
    expect(mockMeetingSourceScroll).toHaveBeenCalledWith(source);
    expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    expect(mockFetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Back to meeting action items' }));
    const restored = (await screen.findByTestId('meeting-action-preview')) as HTMLDetailsElement;
    const check = within(restored).getByRole('checkbox', { name: 'بازبینی طرح' }) as HTMLInputElement;

    expect(restored.open).toBe(true);
    expect(document.activeElement).toBe(check);
    expect(check.checked).toBe(true);
    expect(screen.queryByRole('button', { name: 'Back to meeting action items' })).toBeNull();
    expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    act(() => { deleteBlock(sharedRoot, source); });
    const updated = within(await screen.findByTestId('meeting-action-preview'));

    expect(updated.queryByRole('button', { name: /Open transcript:/ })).toBeNull();
  });

  it('drops the action return shortcut when the saved summary changes in the source tab', async () => {
    const { sharedRoot, blockId, summaryId, transcriptId } = renderMeeting();
    const transcript = traverseBlock(transcriptId, sharedRoot)!;
    const source = ((transcript.children[0] as Element).children[0] as Element).blockId!;

    act(() => replaceBlockChildrenWithMarkdown({
      editor: mockEditor, blockId: summaryId,
      markdown: `## اقدام‌ها\n\n- بازبینی طرح {ref:${source}}`,
      referenceBlockIds: new Set([source]),
    }));
    const preview = within(await screen.findByTestId('meeting-action-preview'));

    fireEvent.click(preview.getByText('Review action items'));
    fireEvent.click(preview.getByRole('checkbox', { name: 'بازبینی طرح' }));
    fireEvent.click(preview.getByRole('button', { name: 'Open transcript: بازبینی طرح' }));
    expect(screen.getByRole('button', { name: 'Back to meeting action items' })).toBeTruthy();
    act(() => replaceBlockChildrenWithMarkdown({
      editor: mockEditor, blockId: summaryId, markdown: '## اقدام‌ها\n\n- بررسی نسخه تازه',
    }));

    expect(screen.queryByRole('button', { name: 'Back to meeting action items' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Transcript' }));
    expect(mockFetch).not.toHaveBeenCalled();
    const updated = traverseBlock(blockId, sharedRoot);

    fireEvent.click(screen.getByRole('button', { name: 'Summary' }));
    const refreshed = within(await screen.findByTestId('meeting-action-preview'));

    fireEvent.click(refreshed.getByText('Review action items'));
    expect((refreshed.getByRole('checkbox', { name: 'بررسی نسخه تازه' }) as HTMLInputElement).checked).toBe(false);
    expect(traverseBlock(blockId, sharedRoot)).toEqual(updated);
  });

  it('follows a cited decision only to its visible source in the same meeting', async () => {
    const { sharedRoot, blockId, summaryId, transcriptId } = renderMeeting(false, true);
    const transcript = traverseBlock(transcriptId, sharedRoot)!;
    const source = ((transcript.children[0] as Element).children[0] as Element).blockId!;

    act(() => replaceBlockChildrenWithMarkdown({
      editor: mockEditor, blockId: summaryId,
      markdown: `## تصمیم‌های جلسه\n\n- انتشار مرحله‌ای {ref:${source}}\n- تصمیم بدون منبع`,
      referenceBlockIds: new Set([source]),
    }));
    const preview = within(await screen.findByTestId('meeting-decision-preview'));

    fireEvent.click(preview.getByText('Review recorded decisions'));
    expect(preview.getAllByRole('button', { name: /Open transcript:/ })).toHaveLength(1);
    expect(preview.queryByRole('button', { name: 'Open transcript: تصمیم بدون منبع' })).toBeNull();
    const before = traverseBlock(blockId, sharedRoot);

    fireEvent.click(preview.getByRole('button', { name: 'Open transcript: انتشار مرحله‌ای' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Transcript' }));
    expect(mockMeetingSourceScroll).toHaveBeenCalledWith(source);
    expect(screen.queryByRole('button', { name: 'Back to meeting action items' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to meeting decision' }));
    const restored = await screen.findByTestId('meeting-decision-preview') as HTMLDetailsElement;
    const sourceButton = within(restored).getByRole('button', { name: 'Open transcript: انتشار مرحله‌ای' });

    expect(restored.open).toBe(true);
    expect(document.activeElement).toBe(sourceButton);
    expect(screen.queryByRole('button', { name: 'Back to meeting decision' })).toBeNull();
    expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    fireEvent.click(sourceButton);
    act(() => replaceBlockChildrenWithMarkdown({
      editor: mockEditor, blockId: summaryId, markdown: '## تصمیم‌های جلسه\n\n- تصمیم تازه',
    }));
    expect(screen.queryByRole('button', { name: 'Back to meeting decision' })).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('labels decisions with several cited paragraphs and opens only the source tab', async () => {
    const { sharedRoot, blockId, summaryId, transcriptId } = renderMeeting(false, true, true);
    const transcript = traverseBlock(transcriptId, sharedRoot)!;
    const ids = transcript.children.flatMap((speaker) => Element.isElement(speaker)
      ? speaker.children.flatMap((part) => Element.isElement(part) && part.blockId ? [part.blockId] : [])
      : []);

    expect(ids).toHaveLength(2);
    act(() => replaceBlockChildrenWithMarkdown({
      editor: mockEditor, blockId: summaryId,
      markdown: `## تصمیم‌های جلسه\n\n- بررسی میان‌بر {ref:${ids.join(',')}}`,
      referenceBlockIds: new Set(ids),
    }));
    const preview = within(await screen.findByTestId('meeting-decision-preview'));

    fireEvent.click(preview.getByText('Review recorded decisions'));
    const before = traverseBlock(blockId, sharedRoot);
    expect(screen.getByRole('button', { name: 'Summary', pressed: true })).toBeTruthy();
    fireEvent.click(preview.getByRole('button', { name: 'Open transcript · Multiple references: بررسی میان‌بر' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Transcript', pressed: true }));
    expect(screen.getByRole('button', { name: 'Summary', pressed: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to meeting decision' }));
    expect(screen.getByRole('button', { name: 'Summary', pressed: true })).toBeTruthy();
    expect(mockMeetingSourceScroll).not.toHaveBeenCalled();
    expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('shows only explicit action-section list blocks without requesting AI or adding tasks', async () => {
    const { sharedRoot, blockId, summaryId, transcriptId } = renderMeeting();
    const transcript = traverseBlock(transcriptId, sharedRoot)!;
    const sourceId = ((transcript.children[0] as Element).children[0] as Element).blockId!;

    act(() => {
      replaceBlockChildrenWithMarkdown({
        editor: mockEditor,
        blockId: summaryId,
        markdown: [
          '## گفت‌وگو', '- این مورد فقط گفت‌وگوست', '', '## ۵. اقدام‌های بعدی:',
          `- بازبینی طرح {ref:${sourceId}}`, '- [ ] تماس با مسئول پروژه',
          '', '## نتیجه', '- این جمله اقدام نیست',
        ].join('\n'),
        referenceBlockIds: new Set([sourceId]),
      });
    });
    const before = traverseBlock(blockId, sharedRoot);
    const preview = await screen.findByTestId('meeting-action-preview');

    fireEvent.click(within(preview).getByText('Review action items'));
    expect(within(preview).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'بازبینی طرح', 'تماس با مسئول پروژه',
    ]);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
  });

  it('copies the full text of one explicitly selected long decision without expanding bulk copy', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = jest.fn().mockResolvedValue(undefined);
    const longDecision = 'بازنگری طرح ' + 'الف '.repeat(210) + 'انتهای تصمیم کامل';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    try {
      const { sharedRoot, blockId, summaryId } = renderMeeting();
      act(() => replaceBlockChildrenWithMarkdown({
        editor: mockEditor, blockId: summaryId,
        markdown: ['## تصمیم‌های جلسه', `- ${longDecision}`, '- تصمیم دوم', '## اقدام‌های بعدی', '- پیگیری محرمانهٔ ساختگی'].join('\n'),
      }));
      const preview = within(await screen.findByTestId('meeting-decision-preview'));
      fireEvent.click(preview.getByText('Review recorded decisions'));
      const before = traverseBlock(blockId, sharedRoot);
      const full = preview.getByRole('button', { name: /^Copy full decision: / });

      expect(preview.queryByText(longDecision)).toBeNull();
      expect(full.textContent).toContain('Copy full decision');
      fireEvent.click(full);
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(longDecision));
      await waitFor(() => expect(full.getAttribute('aria-busy')).toBe('false'));
      fireEvent.click(preview.getByRole('button', { name: 'Copy shown decisions' }));
      const excerpt = longDecision.slice(0, 399).trimEnd() + '…';
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith(`• ${excerpt}\n• تصمیم دوم`));
      expect(writeText).toHaveBeenCalledTimes(2);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('reviews and copies only explicit decisions in the saved summary', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const { sharedRoot, blockId, summaryId } = renderMeeting();
      act(() => replaceBlockChildrenWithMarkdown({
        editor: mockEditor, blockId: summaryId,
        markdown: [
          '## بحث', '- پیشنهاد اولیه', '', '## ۲. تصمیم‌های جلسه:', '- انتشار در دو مرحله',
          '- استفاده از طرح دوم', '', '## اقدام‌های بعدی', '- پیام به تیم',
        ].join('\n'),
      }));
      const preview = within(await screen.findByTestId('meeting-decision-preview'));
      fireEvent.click(preview.getByText('Review recorded decisions'));
      expect(preview.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['انتشار در دو مرحله', 'استفاده از طرح دوم']);
      const before = traverseBlock(blockId, sharedRoot);
      fireEvent.click(preview.getByRole('button', { name: 'Copy shown decisions' }));
      await waitFor(() => expect(writeText).toHaveBeenCalledWith('• انتشار در دو مرحله\n• استفاده از طرح دوم'));
      await waitFor(() => expect(preview.getByRole('button', { name: 'Copy shown decisions as Markdown' }).getAttribute('aria-busy')).toBe('false'));
      fireEvent.click(preview.getByRole('button', { name: 'Copy shown decisions as Markdown' }));
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('- انتشار در دو مرحله\n- استفاده از طرح دوم'));
      expect(writeText).toHaveBeenCalledTimes(2);
      const copyOne = preview.getByRole('button', { name: 'Copy decision: استفاده از طرح دوم' });

      await waitFor(() => expect(copyOne.getAttribute('aria-busy')).toBe('false'));
      copyOne.focus();
      fireEvent.click(copyOne);
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('استفاده از طرح دوم'));
      await waitFor(() => expect(copyOne.getAttribute('aria-busy')).toBe('false'));
      expect(document.activeElement).toBe(copyOne);
      expect(writeText).toHaveBeenCalledTimes(3);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it.each([true, false])('copies only visible follow-ups as plain text and reports the result (%s)', async (works) => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = works ? jest.fn().mockResolvedValue(undefined) : jest.fn().mockRejectedValue(new Error('Denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const { sharedRoot, blockId, summaryId, transcriptId } = renderMeeting();
      const source = (((traverseBlock(transcriptId, sharedRoot)! as Element).children[0] as Element).children[0] as Element).blockId!;
      act(() => { replaceBlockChildrenWithMarkdown({
        editor: mockEditor, blockId: summaryId,
        markdown: `## گفتگو\n\n- نباید کپی شود\n\n## اقدام‌های بعدی\n\n- الف {ref:${source}}\n- ب`,
        referenceBlockIds: new Set([source]),
      }); });
      const preview = await screen.findByTestId('meeting-action-preview');
      fireEvent.click(within(preview).getByText('Review action items'));
      const before = traverseBlock(blockId, sharedRoot);
      fireEvent.click(within(preview).getByRole('button', { name: 'Copy shown actions' }));

      await waitFor(() => expect(works ? notify.success : notify.error).toHaveBeenCalledWith(
        works ? translations.document.aiMeeting.actionPreview.copySuccess : translations.document.aiMeeting.actionPreview.copyFailed
      ));
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith('• الف\n• ب');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('copies only selected meeting actions as an unchecked Markdown checklist without writes', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = jest.fn().mockResolvedValue(undefined);

    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const { sharedRoot, blockId, summaryId } = renderMeeting();
      act(() => replaceBlockChildrenWithMarkdown({
        editor: mockEditor, blockId: summaryId, markdown: '## اقدام‌های بعدی\n\n- بازبینی طرح\n- پیگیری داخلی\n- تحویل فایل',
      }));
      const preview = within(await screen.findByTestId('meeting-action-preview'));
      fireEvent.click(preview.getByText('Review action items'));
      const before = traverseBlock(blockId, sharedRoot);
      expect(preview.queryByRole('button', { name: 'Copy selected as Markdown checklist' })).toBeNull();
      const selectionCount = preview.getByRole('status');
      expect(selectionCount.textContent).toBe('0 of 3 shown actions selected.');

      const selectAll = preview.getByRole('button', { name: 'Select all shown actions' });

      selectAll.focus();
      expect(selectAll.getAttribute('aria-disabled')).toBeNull();
      fireEvent.click(selectAll);
      expect(preview.getAllByRole<HTMLInputElement>('checkbox').every((checkbox) => checkbox.checked)).toBe(true);
      expect(selectionCount.textContent).toBe('3 of 3 shown actions selected.');
      expect(selectAll.getAttribute('aria-disabled')).toBe('true');
      expect(document.activeElement).toBe(selectAll);
      fireEvent.click(selectAll);
      expect(selectionCount.textContent).toBe('3 of 3 shown actions selected.');
      fireEvent.click(preview.getByRole('button', { name: 'Clear action selection' }));
      expect(selectAll.getAttribute('aria-disabled')).toBeNull();
      expect(document.activeElement).toBe(selectAll);
      expect(preview.getAllByRole<HTMLInputElement>('checkbox').some((checkbox) => checkbox.checked)).toBe(false);
      expect(selectionCount.textContent).toBe('0 of 3 shown actions selected.');
      expect(writeText).not.toHaveBeenCalled();
      expect(traverseBlock(blockId, sharedRoot)).toEqual(before);

      fireEvent.click(preview.getByRole('button', { name: 'Select all shown actions' }));
      fireEvent.click(preview.getByRole('checkbox', { name: 'پیگیری داخلی' }));
      expect(selectionCount.textContent).toBe('2 of 3 shown actions selected.');

      fireEvent.click(preview.getByRole('button', { name: 'Clear action selection' }));
      expect(selectionCount.textContent).toBe('0 of 3 shown actions selected.');
      const selectShown = preview.getByRole('button', { name: 'Select all shown actions' });

      expect(document.activeElement).toBe(selectShown);
      expect(writeText).not.toHaveBeenCalled();
      fireEvent.click(preview.getByRole('checkbox', { name: 'بازبینی طرح' }));
      fireEvent.click(preview.getByRole('checkbox', { name: 'تحویل فایل' }));
      fireEvent.click(preview.getByRole('button', { name: 'Copy selected as Markdown checklist' }));
      await waitFor(() => expect(notify.success).toHaveBeenCalledTimes(1));
      expect(writeText).toHaveBeenCalledWith('- [ ] بازبینی طرح\n- [ ] تحویل فایل');
      const one = preview.getByRole('button', { name: 'Copy action: پیگیری داخلی' });

      await waitFor(() => expect(one.getAttribute('aria-busy')).toBe('false'));
      one.focus();
      fireEvent.click(one);
      await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('پیگیری داخلی'));
      await waitFor(() => expect(one.getAttribute('aria-busy')).toBe('false'));
      expect(document.activeElement).toBe(one);
      expect(selectionCount.textContent).toBe('2 of 3 shown actions selected.');
      expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('adds selected full action text as native todo blocks to Notes and preserves existing notes', async () => {
    const { sharedRoot, blockId, summaryId, notesId } = renderMeeting();
    const longAction = `Review the complete brief: ${Array.from({ length: 24 }, (_, index) => `context${index + 1}`).join(' ')}`;

    act(() => {
      replaceBlockChildrenWithMarkdown({ editor: mockEditor, blockId: notesId, markdown: 'Manual note to preserve.' });
      replaceBlockChildrenWithMarkdown({ editor: mockEditor, blockId: summaryId, markdown: `## Next steps\n\n- ${longAction}\n- Unselected action` });
    });
    const preview = within(await screen.findByTestId('meeting-action-preview'));

    fireEvent.click(preview.getAllByRole('checkbox')[0]);
    const before = traverseBlock(blockId, sharedRoot);

    (screen.getByTestId('meeting-action-preview') as HTMLDetailsElement).open = true;
    const addTasks = preview.getByRole('button', { name: 'Add selected to Notes as tasks' });

    addTasks.focus();
    expect(document.activeElement).toBe(addTasks);
    fireEvent.click(addTasks);
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Added 1 tasks to meeting notes.'));
    expect(document.activeElement).toBe(preview.getByRole('button', { name: 'Select all shown actions' }));

    const notes = traverseBlock(notesId, sharedRoot)!;
    const noteBlocks = notes.children.filter(Element.isElement);
    const tasks = noteBlocks.filter((child) => child.type === BlockType.TodoListBlock);

    expect(noteBlocks[0].type).toBe(BlockType.Paragraph);
    expect(Node.string(noteBlocks[0])).toBe('Manual note to preserve.');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].data).toEqual({ checked: false });
    expect(Node.string(tasks[0])).toBe(longAction);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(traverseBlock(blockId, sharedRoot)).not.toEqual(before);
  });

  it('does not queue a second review clipboard format while the first write is pending', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let completeCopy!: () => void;
    const writeText = jest.fn()
      .mockImplementationOnce(() => new Promise<void>((resolve) => { completeCopy = resolve; }))
      .mockResolvedValue(undefined);

    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const { sharedRoot, blockId, summaryId } = renderMeeting();
      act(() => replaceBlockChildrenWithMarkdown({
        editor: mockEditor, blockId: summaryId, markdown: '## اقدام‌های بعدی\n\n- تحویل فایل',
      }));
      const preview = within(await screen.findByTestId('meeting-action-preview'));
      fireEvent.click(preview.getByText('Review action items'));
      fireEvent.click(preview.getByRole('checkbox', { name: 'تحویل فایل' }));
      const markdown = preview.getByRole('button', { name: 'Copy selected as Markdown checklist' });
      const plain = preview.getByRole('button', { name: 'Copy selected actions' });
      const before = traverseBlock(blockId, sharedRoot);

      markdown.focus();
      fireEvent.click(markdown);
      expect(plain.getAttribute('aria-disabled')).toBe('true');
      fireEvent.click(plain);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith('- [ ] تحویل فایل');
      expect(document.activeElement).toBe(markdown);

      await act(async () => completeCopy());
      expect(plain.getAttribute('aria-disabled')).toBe('false');
      fireEvent.click(plain);
      await waitFor(() => expect(notify.success).toHaveBeenCalledTimes(2));
      expect(writeText).toHaveBeenLastCalledWith('• تحویل فایل');
      expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('keeps chosen follow-ups across source tabs but clears them if the saved summary changed', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = jest.fn().mockResolvedValue(undefined);

    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const { sharedRoot, summaryId } = renderMeeting();
      const replaceSummary = (actions: string) => act(() => {
        replaceBlockChildrenWithMarkdown({
          editor: mockEditor, blockId: summaryId, markdown: `## اقدام‌های بعدی\n\n${actions}`,
        });
      });

      replaceSummary('- بازبینی طرح\n- تماس با مسئول\n- تحویل فایل');
      const preview = within(await screen.findByTestId('meeting-action-preview'));
      fireEvent.click(preview.getByText('Review action items'));
      const copySelected = preview.getByRole('button', { name: 'Copy selected actions' }) as HTMLButtonElement;
      const before = traverseBlock(summaryId, sharedRoot);

      expect(copySelected.disabled).toBe(true);
      fireEvent.click(preview.getByRole('checkbox', { name: 'تحویل فایل' }));
      fireEvent.click(preview.getByRole('checkbox', { name: 'بازبینی طرح' }));
      expect(copySelected.disabled).toBe(false);

      fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
      expect(screen.queryByTestId('meeting-action-preview')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Summary' }));
      const restored = within(await screen.findByTestId('meeting-action-preview'));

      fireEvent.click(restored.getByText('Review action items'));
      expect(restored.getByRole<HTMLInputElement>('checkbox', { name: 'تحویل فایل' }).checked).toBe(true);
      expect(restored.getByRole<HTMLInputElement>('checkbox', { name: 'بازبینی طرح' }).checked).toBe(true);
      expect(writeText).not.toHaveBeenCalled();
      fireEvent.click(restored.getByRole('button', { name: 'Copy selected actions' }));
      await waitFor(() => expect(notify.success).toHaveBeenCalledTimes(1));
      expect(writeText).toHaveBeenCalledWith('• بازبینی طرح\n• تحویل فایل');
      expect(traverseBlock(summaryId, sharedRoot)).toEqual(before);

      fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
      replaceSummary('- مورد تازه\n- تماس با مسئول');
      expect(screen.queryByTestId('meeting-action-preview')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Summary' }));
      const refreshed = within(await screen.findByTestId('meeting-action-preview'));

      fireEvent.click(refreshed.getByText('Review action items'));
      expect(refreshed.getByRole<HTMLButtonElement>('button', { name: 'Copy selected actions' }).disabled).toBe(true);
      expect(refreshed.getByRole<HTMLInputElement>('checkbox', { name: 'مورد تازه' }).checked).toBe(false);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('does not turn an ordinary summary bullet into a task preview', () => {
    const { summaryId } = renderMeeting();

    act(() => { replaceBlockChildrenWithMarkdown({
      editor: mockEditor,
      blockId: summaryId,
      markdown: '## Decisions\n\n- An observation, not an action.',
    }); });
    expect(screen.queryByTestId('meeting-action-preview')).toBeNull();
  });

  it('keeps Summary available after an API failure and retries from the visible error banner', async () => {
    jest.spyOn(console, 'error').mockImplementation(jest.fn());
    const { container } = renderMeeting();

    mockFetch.mockRejectedValueOnce(new Error('Offline')).mockImplementationOnce(async (_payload, callback) => {
      callback('Summary after retry.', '');
      return { streamPromise: Promise.resolve() };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Generate summary' }));
    expect((await screen.findByRole('alert')).textContent).toContain(translations.document.aiMeeting.regenerate.failed);
    expect(container.querySelector('[data-ai-meeting-active="summary"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Summary' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Summary after retry.')).toBeTruthy();
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Regenerate' })).toBeTruthy();
  });

  it('keeps generation controls and an empty Summary hidden on read-only pages', () => {
    mockReadOnly = true;
    renderMeeting();
    expect(screen.queryByRole('button', { name: 'Generate summary' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Summary' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Transcript' })).toBeTruthy();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('offers direct Stripe checkout for the server AI-response limit while preserving the saved summary', async () => {
    jest.spyOn(console, 'error').mockImplementation(jest.fn());
    const { sharedRoot, summaryId } = renderMeeting();

    act(() => { replaceBlockChildrenWithMarkdown({ editor: mockEditor, blockId: summaryId, markdown: '## Overview\n\nSaved summary.' }); });
    const summaryBefore = traverseBlock(summaryId, sharedRoot);
    const message = 'This workspace has hit the free limit for AI responses. Please ask the owner to upgrade to Pro.';

    mockFetch.mockRejectedValueOnce({
      code: 1033,
      message: 'Internal quota diagnostic',
      user_error: { schema_version: 1, reason: 'AI_RESPONSE_LIMIT_REACHED', locale: 'en', message },
    });
    jest.mocked(getSubscriptionLink).mockResolvedValueOnce('https://checkout.stripe.com/c/pay/test-pro-checkout');
    jest.spyOn(window, 'open').mockReturnValue(null);
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Upgrade' })); });
    expect(getSubscriptionLink).toHaveBeenCalledWith('workspace', SubscriptionPlan.Pro, SubscriptionInterval.Month);
    expect(window.open).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/test-pro-checkout', '_current');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status')).toBeNull();
    expect(traverseBlock(summaryId, sharedRoot)).toEqual(summaryBefore);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss summary error' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('cancels regeneration from the title row and restores Regenerate without replacing the saved summary', async () => {
    const { container, sharedRoot, summaryId } = renderMeeting();

    act(() => { replaceBlockChildrenWithMarkdown({ editor: mockEditor, blockId: summaryId, markdown: '## Overview\n\nSaved summary.' }); });
    const savedSummary = traverseBlock(summaryId, sharedRoot);
    let finish!: () => void;
    const streamPromise = new Promise<void>((resolve) => { finish = resolve; });

    mockFetch.mockImplementation(async (_payload, callback) => {
      callback('Unfinished replacement', '');
      return { streamPromise };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    const cancel = screen.getByRole('button', { name: 'Cancel' });

    expect(screen.getByRole('textbox').parentElement?.contains(cancel)).toBe(true);
    expect(container.querySelector('.ai-meeting-tabs')?.contains(cancel)).toBe(false);
    expect(screen.queryByRole('button', { name: 'Summary options' })).toBeNull();
    fireEvent.click(cancel);
    expect(mockFetch.mock.calls[0][0].signal.aborted).toBe(true);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(container.querySelector('.ai-meeting-tabs')?.contains(screen.getByRole('button', { name: 'Regenerate' }))).toBe(true);
    await act(async () => { finish(); await streamPromise; });
    expect(traverseBlock(summaryId, sharedRoot)).toEqual(savedSummary);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('AI meeting transcript copy from the actual menu', () => {
  it.each(['rich-fallback', 'no-payload'])('confirms the transcript clipboard result: %s', async (mode) => {
    const clip = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const item = Object.getOwnPropertyDescriptor(window, 'ClipboardItem');
    const exec = Object.getOwnPropertyDescriptor(document, 'execCommand');
    const write = jest.fn().mockRejectedValue(new Error('HTML not permitted'));
    const writeText = mode === 'rich-fallback'
      ? jest.fn().mockResolvedValue(undefined)
      : jest.fn().mockRejectedValue(new Error('Clipboard denied'));
    // Returning true alone doesn't prove the legacy command accepted our payload.
    const execCommand = jest.fn(() => {
      document.dispatchEvent(new Event('copy', { cancelable: true }));
      return true;
    });

    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write, writeText } });
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: class ClipboardItemStub {} });
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });

    try {
      const { sharedRoot, transcriptId } = renderMeeting();
      const before = traverseBlock(transcriptId, sharedRoot);

      fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
      fireEvent.click(screen.getByRole('button', { name: translations.document.aiMeeting.regenerate.moreActions }));
      fireEvent.click(await screen.findByRole('button', { name: 'Copy transcript' }));

      if (mode === 'rich-fallback') {
        await waitFor(() => expect(notify.success).toHaveBeenCalledWith(translations.document.aiMeeting.copy.transcriptSuccess));
        expect(notify.error).not.toHaveBeenCalled();
        expect(execCommand).not.toHaveBeenCalled();
      } else {
        await waitFor(() => expect(notify.error).toHaveBeenCalledWith(translations.document.aiMeeting.copy.failed));
        expect(notify.success).not.toHaveBeenCalled();
        expect(execCommand).toHaveBeenCalledTimes(1);
      }
      expect(write).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Annie: Fix the search shortcut.'));
      expect(traverseBlock(transcriptId, sharedRoot)).toEqual(before);
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      if (clip) Object.defineProperty(navigator, 'clipboard', clip);
      else Reflect.deleteProperty(navigator, 'clipboard');
      if (item) Object.defineProperty(window, 'ClipboardItem', item);
      else Reflect.deleteProperty(window, 'ClipboardItem');
      if (exec) Object.defineProperty(document, 'execCommand', exec);
      else Reflect.deleteProperty(document, 'execCommand');
    }
  });
});

it('searches the current transcript locally by Persian text or speaker and jumps without a model request', async () => {
  const f = renderMeeting();
  act(() => applyAudioTranscript(mockEditor, f.blockId, f.transcriptId, {
    id: 'job-other', text: 'پيگيری پروژه ۱۲', segments: [{ speaker: 'A', start: 403, end: 410, text: 'پيگيری پروژه ۱۲' }],
  }));
  fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
  const search = await screen.findByRole('searchbox', { name: 'Search transcript' });
  const before = traverseBlock(f.blockId, f.sharedRoot);
  fireEvent.change(search, { target: { value: 'پیگیری پروژه ١٢' } });
  const result = screen.getByRole('button', { name: /پيگيری پروژه ۱۲/ });
  const transcript = Array.from(document.querySelectorAll<HTMLElement>('[data-meeting-speaker-block]'))
    .find((segment) => segment.textContent?.includes('پيگيری پروژه ۱۲'))!;
  const scrollIntoView = jest.fn();
  Object.defineProperty(transcript, 'scrollIntoView', { configurable: true, value: scrollIntoView });
  result.focus();
  fireEvent.click(result, { detail: 1 });
  expect(document.activeElement).toBe(result);
  fireEvent.click(result, { detail: 0 });
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
  const speakerHeader = transcript.querySelector<HTMLElement>('[data-meeting-transcript-focus]')!;
  expect(document.activeElement).toBe(speakerHeader);
  expect(speakerHeader.tabIndex).toBe(-1);
  fireEvent.keyDown(speakerHeader, { key: 'Escape' });
  expect(document.activeElement).toBe(result);
  expect(result.getAttribute('aria-current')).toBe('location');
  expect(within(result).getByText('Last opened section')).toBeTruthy();
  const duplicate = transcript.cloneNode(true);
  transcript.parentElement!.appendChild(duplicate);
  fireEvent.click(result, { detail: 0 });
  expect(result.hasAttribute('aria-current')).toBe(false);
  expect(document.activeElement).toBe(result);
  transcript.parentElement!.removeChild(duplicate);
  Object.defineProperty(transcript, 'scrollIntoView', { configurable: true, value: undefined });
  fireEvent.click(result);
  expect(result.hasAttribute('aria-current')).toBe(false);
  expect(document.activeElement).toBe(result);
  expect(notify.error).toHaveBeenCalledWith('This part of the transcript is not available here.');
  Object.defineProperty(transcript, 'scrollIntoView', { configurable: true, value: scrollIntoView });
  fireEvent.click(result);
  expect(result.getAttribute('aria-current')).toBe('location');
  fireEvent.change(search, { target: { value: 'Annie' } });
  expect(screen.queryByText('Last opened section')).toBeNull();
  expect(screen.getAllByRole('button', { name: /Annie/ }).length).toBeGreaterThan(0);
  fireEvent.change(search, { target: { value: 'نام نامرتبط' } });
  expect(screen.getByText('No parts of this transcript match.')).toBeTruthy();
  expect(traverseBlock(f.blockId, f.sharedRoot)).toEqual(before);
  expect(mockFetch).not.toHaveBeenCalled();
});

it('localizes a saved generic speaker label in transcript results without changing a real name', () => {
  const f = renderMeeting();
  act(() => {
    applyAudioTranscript(mockEditor, f.blockId, f.transcriptId, {
      segments: [
        { speaker: 'A', start: 5, end: 9, text: 'First project phrase' },
        { speaker: 'B', start: 12, end: 15, text: 'Second project phrase' },
      ],
    });
    updateMeetingData(mockEditor, f.blockId, {
      speaker_info_map: { A: { name: 'بلندگو A' }, B: { name: 'سارا' } },
    });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
  // Tab selection persists separately; the speaker filter itself must not write.
  const before = traverseBlock(f.blockId, f.sharedRoot);
  const filter = screen.getByRole('combobox', { name: 'Speaker label' });
  const first = within(filter).getByRole('option', { name: 'Speaker A' }) as HTMLOptionElement;
  expect(within(filter).getByRole('option', { name: 'سارا' })).toBeTruthy();
  expect(within(filter).queryByRole('option', { name: 'بلندگو A' })).toBeNull();

  fireEvent.change(filter, { target: { value: first.value } });
  expect(screen.getByRole('button', { name: /First project phrase/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Second project phrase/ })).toBeNull();
  expect(traverseBlock(f.blockId, f.sharedRoot)).toEqual(before);
  expect(mockFetch).not.toHaveBeenCalled();
});

it('filters by exact recorded speaker label and cannot silently broaden a removed selection', async () => {
  mockReadOnly = true;
  const f = renderMeeting();
  act(() => {
    updateMeetingData(mockEditor, f.blockId, { speaker_info_map: { A: { name: 'Annie' }, B: { name: 'Annie' } } });
    applyAudioTranscript(mockEditor, f.blockId, f.transcriptId, {
      id: 'two-entries', text: 'دو بخش', segments: [
        { speaker: 'A', start: 5, end: 9, text: 'هزینه پروژه ۱۲' },
        { speaker: 'B', start: 12, end: 15, text: 'برنامه پروژه ۱۲' },
      ],
    });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
  const filter = screen.getByRole('combobox', { name: 'Speaker label' });
  const first = within(filter).getByRole('option', { name: 'Annie (1)' });
  expect(within(filter).getByRole('option', { name: 'Annie (2)' })).toBeTruthy();
  const before = traverseBlock(f.blockId, f.sharedRoot);

  fireEvent.change(filter, { target: { value: (first as HTMLOptionElement).value } });
  expect(screen.getByRole('button', { name: /هزینه پروژه ۱۲/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /برنامه پروژه ۱۲/ })).toBeNull();
  const search = screen.getByRole('searchbox', { name: 'Search transcript' });
  fireEvent.change(search, { target: { value: 'پروژه ١٢' } });
  expect(screen.getByRole('button', { name: /هزینه پروژه ۱۲/ })).toBeTruthy();
  expect(traverseBlock(f.blockId, f.sharedRoot)).toEqual(before);

  act(() => applyAudioTranscript(mockEditor, f.blockId, f.transcriptId, {
    id: 'updated-entries', text: 'برنامه پروژه ۱۲',
    segments: [{ speaker: 'B', start: 12, end: 15, text: 'برنامه پروژه ۱۲' }],
  }));
  expect(within(filter).getByRole('option', { name: 'Selected label no longer available' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /برنامه پروژه ۱۲/ })).toBeNull();
  fireEvent.change(filter, { target: { value: '' } });
  expect(screen.getByRole('button', { name: /برنامه پروژه ۱۲/ })).toBeTruthy();
  expect(mockFetch).not.toHaveBeenCalled();
});

it('filters the transcript by recorded start time with both endpoints included', () => {
  const f = renderMeeting();
  act(() => applyAudioTranscript(mockEditor, f.blockId, f.transcriptId, {
    speakerNames: { A: 'Annie' },
    segments: [
      { speaker: 'A', start: 0, end: 1, text: 'Start phrase' },
      { speaker: 'A', start: 8, end: 9, text: 'Later phrase' },
      { speaker: 'A', start: 10, end: 11, text: 'Outside phrase' },
    ],
  }));
  fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
  const search = screen.getByRole('region', { name: 'Search transcript' });
  fireEvent.click(within(search).getByText('Filter by recorded time'));
  const from = within(search).getByRole('textbox', { name: 'From time' });
  const to = within(search).getByRole('textbox', { name: 'Through time' });
  const apply = within(search).getByRole('button', { name: 'Apply time filter' });
  fireEvent.change(from, { target: { value: '۰۰:۰۰' } });
  fireEvent.change(to, { target: { value: '۰۰:۰۸' } });
  fireEvent.click(apply);
  expect(within(search).getByRole('button', { name: /Start phrase/ })).toBeTruthy();
  expect(within(search).getByRole('button', { name: /Later phrase/ })).toBeTruthy();
  expect(within(search).queryByRole('button', { name: /Outside phrase/ })).toBeNull();

  fireEvent.change(to, { target: { value: '00:60' } });
  fireEvent.click(apply);
  const timeError = within(search).getByRole('alert');
  expect(from.hasAttribute('aria-describedby')).toBe(false);
  expect(to.getAttribute('aria-describedby')).toBe(timeError.id);
  expect(to.getAttribute('aria-invalid')).toBe('true');
  fireEvent.change(from, { target: { value: '00:09' } });
  fireEvent.change(to, { target: { value: '00:08' } });
  fireEvent.click(apply);
  expect(from.getAttribute('aria-describedby')).toBe(timeError.id);
  expect(to.getAttribute('aria-describedby')).toBe(timeError.id);
  expect(within(search).getByRole('button', { name: /Later phrase/ })).toBeTruthy();
  fireEvent.change(within(search).getByRole('searchbox'), { target: { value: 'Outside' } });
  expect(within(search).queryByRole('button', { name: /Outside phrase/ })).toBeNull();
  const clearTime = within(search).getByRole('button', { name: 'Clear time filter' });
  clearTime.focus();
  fireEvent.click(clearTime);
  expect(document.activeElement).toBe(from);
  expect(from.hasAttribute('aria-describedby')).toBe(false);
  expect(to.hasAttribute('aria-describedby')).toBe(false);
  expect(within(search).getByRole('button', { name: /Outside phrase/ })).toBeTruthy();

  const before = traverseBlock(f.blockId, f.sharedRoot);
  fireEvent.change(from, { target: { value: '00:01' } });
  fireEvent.change(to, { target: { value: '00:05' } });
  fireEvent.click(apply);
  const input = within(search).getByRole('searchbox');
  fireEvent.click(within(search).getByRole('button', { name: 'Clear transcript search and filters' }));
  expect(document.activeElement).toBe(input);
  expect((input as HTMLInputElement).value).toBe('');
  expect((from as HTMLInputElement).value).toBe('');
  expect((to as HTMLInputElement).value).toBe('');
  expect(within(search).queryByRole('button', { name: 'Clear time filter' })).toBeNull();
  expect(within(search).queryByRole('button', { name: 'Download visible results (TXT)' })).toBeNull();
  expect(traverseBlock(f.blockId, f.sharedRoot)).toEqual(before);
  expect(mockFetch).not.toHaveBeenCalled();
});

it('uses one recorded time bound without changing the transcript or calling the model', () => {
  const f = renderMeeting();
  act(() => applyAudioTranscript(mockEditor, f.blockId, f.transcriptId, {
    speakerNames: { A: 'Annie' },
    segments: [
      { speaker: 'A', start: 0, end: 1, text: 'Start phrase' },
      { speaker: 'A', start: 8, end: 9, text: 'Later phrase' },
    ],
  }));
  fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
  const search = screen.getByRole('region', { name: 'Search transcript' });
  const before = traverseBlock(f.blockId, f.sharedRoot);

  fireEvent.click(within(search).getByText('Filter by recorded time'));
  const from = within(search).getByRole('textbox', { name: 'From time' });
  const to = within(search).getByRole('textbox', { name: 'Through time' });
  const apply = within(search).getByRole('button', { name: 'Apply time filter' });
  fireEvent.change(from, { target: { value: '۰۰:۰۸' } });
  fireEvent.click(apply);
  expect(within(search).queryByRole('button', { name: /Start phrase/ })).toBeNull();
  expect(within(search).getByRole('button', { name: /Later phrase/ })).toBeTruthy();

  fireEvent.change(from, { target: { value: '' } });
  fireEvent.change(to, { target: { value: '۰۰:۰۰' } });
  fireEvent.click(apply);
  expect(within(search).getByRole('button', { name: /Start phrase/ })).toBeTruthy();
  expect(within(search).queryByRole('button', { name: /Later phrase/ })).toBeNull();

  fireEvent.change(to, { target: { value: '' } });
  fireEvent.click(apply);
  expect(within(search).getByRole('alert')).toBeTruthy();
  expect(within(search).queryByRole('button', { name: /Later phrase/ })).toBeNull();
  expect(traverseBlock(f.blockId, f.sharedRoot)).toEqual(before);
  expect(mockFetch).not.toHaveBeenCalled();
});

it('applies transcript time from the keyboard without acting on Enter during composition', () => {
  const f = renderMeeting();
  act(() => applyAudioTranscript(mockEditor, f.blockId, f.transcriptId, {
    speakerNames: { A: 'Annie' },
    segments: [
      { speaker: 'A', start: 5, end: 7, text: 'Before boundary' },
      { speaker: 'A', start: 9, end: 10, text: 'At boundary' },
    ],
  }));
  fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
  const search = screen.getByRole('region', { name: 'Search transcript' });
  const before = traverseBlock(f.blockId, f.sharedRoot);

  fireEvent.click(within(search).getByText('Filter by recorded time'));
  const from = within(search).getByRole('textbox', { name: 'From time' });
  from.focus();
  fireEvent.change(from, { target: { value: '۰۰:۰۹' } });
  fireEvent.keyDown(from, { key: 'Enter', isComposing: true });
  expect(within(search).queryByRole('button', { name: /At boundary/ })).toBeNull();
  fireEvent.keyDown(from, { key: 'Enter', keyCode: 229 });
  expect(within(search).queryByRole('button', { name: /At boundary/ })).toBeNull();

  fireEvent.keyDown(from, { key: 'Enter' });
  expect(within(search).getByRole('button', { name: /At boundary/ })).toBeTruthy();
  expect(within(search).queryByRole('button', { name: /Before boundary/ })).toBeNull();
  expect(document.activeElement).toBe(from);
  expect(traverseBlock(f.blockId, f.sharedRoot)).toEqual(before);
  expect(mockFetch).not.toHaveBeenCalled();
});

it('copies a single transcript result and keeps the editor unchanged when copying fails', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const writeText = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Fixture clipboard denied'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    const f = renderMeeting();
    act(() => applyAudioTranscript(mockEditor, f.blockId, f.transcriptId, {
      speakerNames: { A: 'Annie' },
      segments: [
        { speaker: 'A', start: 5, end: 7, text: 'First project phrase ^17' },
        { speaker: 'A', start: 9, end: 10, text: 'Second project phrase' },
      ],
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
    const before = traverseBlock(f.blockId, f.sharedRoot);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search transcript' }), { target: { value: 'project' } });
    const first = screen.getByRole('button', { name: /First project phrase/ }).closest('li');
    if (!first) throw new Error('Missing transcript result');
    const copy = within(first).getByRole('button', { name: 'Copy this excerpt', description: /00:05.*First project phrase/ });
    expect(screen.getByRole('button', { name: 'Copy this excerpt', description: /00:09.*Second project phrase/ })).toBeTruthy();
    fireEvent.click(copy);
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Excerpt copied.'));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('[00:05] Annie: First project phrase');
    fireEvent.click(copy);
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Could not copy the excerpt.'));
    expect(traverseBlock(f.blockId, f.sharedRoot)).toEqual(before);
    expect(mockFetch).not.toHaveBeenCalled();
  } finally {
    if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('downloads only visible transcript search results and never notes or unmatched speech', async () => {
  const previousCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const previousRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  const create = jest.fn((_blob: Blob) => 'blob:filtered-transcript');
  const revoke = jest.fn();
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
  let filename: string | undefined;
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    filename = this.download;
  });
  const read = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsText(blob);
  });
  try {
    const f = renderMeeting();
    act(() => applyAudioTranscript(mockEditor, f.blockId, f.transcriptId, {
      id: 'preview-exports', text: 'local fixture',
      segments: [
        ...Array.from({ length: 21 }, (_, index) => ({
          speaker: 'A', start: index * 2, end: index * 2 + 1,
          text: 'Project item ' + String(index + 1).padStart(2, '0') + ' ^17',
        })),
        { speaker: 'B', start: 43, end: 45, text: 'Unmatched speech' },
      ],
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
    const before = traverseBlock(f.blockId, f.sharedRoot);
    expect(screen.queryByRole('button', { name: 'Download visible results (TXT)' })).toBeNull();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search transcript' }), { target: { value: 'Project item' } });
    const download = screen.getByRole('button', { name: 'Download visible results (TXT)' });
    expect(screen.getByText('Showing 20 of 21 matching sections')).not.toBeNull();
    fireEvent.click(download);
    expect(filename).toBe('meeting-search-results.txt');
    const page = await read(create.mock.calls[0][0]);
    expect(page.trimEnd().split('\n')).toHaveLength(20);
    expect(page).toContain('Annie: Project item 01');
    expect(page).not.toContain('Project item 21');
    expect(page).not.toContain('Unmatched speech');
    expect(page).not.toContain('^17');
    expect(page).not.toContain('[00:00]');
    const times = screen.getByRole('checkbox', { name: 'Include recorded times in TXT' });
    expect((times as HTMLInputElement).checked).toBe(false);
    fireEvent.click(times);
    fireEvent.click(download);
    const timedPage = await read(create.mock.calls[1][0]);
    expect(timedPage).toContain('[00:00] Annie: Project item 01');
    expect(timedPage).toContain('[00:38] Annie: Project item 20');
    expect(timedPage).not.toContain('[00:40]');
    expect(timedPage).not.toContain('Unmatched speech');
    const more = screen.getByRole('button', { name: 'Show more matches' });

    more.focus();
    fireEvent.click(more);
    expect(screen.queryByRole('button', { name: 'Show more matches' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Project item 21/ }));
    expect(screen.getByText('Showing 21 of 21 matching sections')).not.toBeNull();
    fireEvent.click(download);
    const allVisible = await read(create.mock.calls[2][0]);
    expect(allVisible.trimEnd().split('\n')).toHaveLength(21);
    expect(allVisible).toContain('[00:40] Annie: Project item 21');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search transcript' }), { target: { value: 'Project item 21' } });
    expect((times as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText('Showing 1 of 1 matching sections')).not.toBeNull();
    expect(allVisible).not.toContain('Unmatched speech');
    expect(traverseBlock(f.blockId, f.sharedRoot)).toEqual(before);
    expect(mockFetch).not.toHaveBeenCalled();
    await waitFor(() => expect(revoke).toHaveBeenCalledTimes(3), { timeout: 2000 });
  } finally {
    click.mockRestore();
    if (previousCreate) Object.defineProperty(URL, 'createObjectURL', previousCreate);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (previousRevoke) Object.defineProperty(URL, 'revokeObjectURL', previousRevoke);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
});

it('downloads only the current transcript as a local plain-text file', async () => {
  const prevCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const prevRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  const create = jest.fn((_blob: Blob) => 'blob:local-fixture');
  const revoke = jest.fn();
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
  let filename: string | undefined;
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    filename = this.download;
  });
  try {
    const { blockId, sharedRoot } = renderMeeting();
    fireEvent.click(screen.getByRole('button', { name: 'Transcript' }));
    const before = traverseBlock(blockId, sharedRoot);
    fireEvent.click(screen.getByRole('button', { name: translations.document.aiMeeting.regenerate.moreActions }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download transcript as text' }));
    expect(filename).toBe('meeting-transcript.txt');
    expect(create).toHaveBeenCalledTimes(1);
    const blob = create.mock.calls[0][0] as Blob;
    const contents = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob);
    });
    expect(contents).toBe('Annie: Fix the search shortcut.\n');
    fireEvent.click(screen.getByRole('button', { name: translations.document.aiMeeting.regenerate.moreActions }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download subtitles (WebVTT)' }));
    expect(filename).toBe('meeting-transcript.vtt');
    expect(create).toHaveBeenCalledTimes(2);
    const subtitleBlob = create.mock.calls[1][0];
    const subtitles = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(subtitleBlob);
    });
    expect(subtitleBlob.type).toBe('text/vtt;charset=utf-8');
    expect(subtitles).toBe('WEBVTT\n\n00:06:43.000 --> 00:06:50.000\nAnnie: Fix the search shortcut.\n');
    expect(traverseBlock(blockId, sharedRoot)).toEqual(before);
    expect(mockFetch).not.toHaveBeenCalled();
    await waitFor(() => expect(revoke).toHaveBeenCalledTimes(2), { timeout: 2000 });
  } finally {
    click.mockRestore();
    if (prevCreate) Object.defineProperty(URL, 'createObjectURL', prevCreate);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (prevRevoke) Object.defineProperty(URL, 'revokeObjectURL', prevRevoke);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
});

it('does not export incomplete cue timing and keeps markup literal in WebVTT', () => {
  const cue = (start: number, end?: number) => ({
    type: BlockType.AIMeetingSpeakerBlock, blockId: 'sample', data: { timestamp: start, end_timestamp: end },
    children: [{ type: BlockType.Paragraph, blockId: 'text', children: [{ text: '<نمونه> & خط دوم' }] }],
  });
  const document = (children: unknown[]) => ({ children }) as unknown as Node;
  expect(buildMeetingTranscriptVtt(document([cue(1, 2), cue(2)]), () => 'الف')).toBeUndefined();
  expect(buildMeetingTranscriptVtt(document([cue(1, 1)]), () => 'الف')).toBeUndefined();
  const escaped = buildMeetingTranscriptVtt(document([cue(2, 3), cue(0, 1.25)]), () => 'الف');
  expect(escaped).toContain('00:00:00.000 --> 00:00:01.250\nالف: &lt;نمونه&gt; &amp; خط دوم');
  expect(escaped?.indexOf('00:00:00.000')).toBeLessThan(escaped?.indexOf('00:00:02.000') ?? -1);
});

it.each([21, 41])('keeps focus in the transcript search when match 21 changes during expansion (%i matches)', (count) => {
  const jump = jest.fn(() => true);
  const download = jest.fn();
  const resolveName = () => 'Annie';
  const transcript = (replacement: boolean) => ({
    type: BlockType.AIMeetingTranscriptionBlock,
    blockId: 'transcript-focus-fixture',
    children: Array.from({ length: count }, (_, index) => {
      const id = index === 20 && replacement ? 'replacement' : String(index + 1);

      return {
        type: BlockType.AIMeetingSpeakerBlock,
        blockId: 'speaker-' + id,
        children: [{ type: BlockType.Paragraph, blockId: 'text-' + id, children: [{ text: 'Project excerpt ' + id }] }],
      };
    }),
  }) as unknown as Node;

  function LiveSearch() {
    const [replaced, setReplaced] = useState(false);

    return (
      <div onClick={(event) => {
        if ((event.target as HTMLElement).textContent === 'Show more matches') setReplaced(true);
      }}>
        <MeetingTranscriptSearch node={transcript(replaced)} resolveSpeakerName={resolveName} onJump={jump}
          onDownloadVisible={download} />
      </div>
    );
  }

  render(<LiveSearch />);
  const search = screen.getByRole('searchbox', { name: 'Search transcript' });

  fireEvent.change(search, { target: { value: 'Project' } });
  const more = screen.getByRole('button', { name: 'Show more matches' });

  more.focus();
  fireEvent.click(more);
  expect(screen.getByRole('button', { name: /Project excerpt replacement/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Project excerpt 21/ })).toBeNull();
  expect(screen.getByRole('status').textContent).toBe('Showing ' + Math.min(count, 40) + ' of ' + count + ' matching sections');
  expect(document.activeElement).toBe(count === 21 ? search : more);
  expect(jump).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();
});

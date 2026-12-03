import { waitFor } from '@testing-library/react';
import { createEditor, Element, Node } from 'slate';
import { ReactEditor, withReact } from 'slate-react';

import { withYjs, YjsEditor } from '@/application/slate-yjs';
import { withTestingYDoc } from '@/application/slate-yjs/__tests__/withTestingYjsEditor';
import { withYHistory, YHistoryEditor } from '@/application/slate-yjs/plugins/withHistory';
import { slateContentInsertToYData, yDocToSlateContent } from '@/application/slate-yjs/utils/convert';
import { AlignType, BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { withInsertData } from '@/components/editor/plugins/withInsertData';

jest.mock('@/utils/file', () => ({
  FileHandler: jest.fn().mockImplementation(() => ({
    handleFileUpload: async (file: File) => ({ id: file.name, url: `blob:${file.name}` }),
    cleanup: async () => undefined,
    releaseUrl: () => undefined,
  })),
}));

const editors: YjsEditor[] = [];
beforeEach(() => jest.spyOn(ReactEditor, 'focus').mockImplementation(() => undefined));
function paragraph(text = ''): Element {
  return {
    type: BlockType.Paragraph,
    data: {},
    children: [{ type: YjsEditorKey.text, children: [{ text }] }],
  } as Element;
}

function setup(nodes = [paragraph()]) {
  const doc = withTestingYDoc('pdf-clipboard');
  slateContentInsertToYData('pdf-clipboard', 0, nodes, doc);
  const editor = withInsertData(
    withReact(withYHistory(withYjs(createEditor(), doc, { readOnly: false, localOrigin: CollabOrigin.Local })))
  ) as YjsEditor;
  editor.connect();
  editor.select(editor.start([0]));
  editor.uploadFile = async (file) => `https://example.com/${file.name}`;
  editors.push(editor);
  URL.revokeObjectURL = jest.fn();
  return editor;
}
afterEach(() => {
  jest.restoreAllMocks();
  for (const editor of editors.splice(0)) {
    editor.disconnect();
    editor.sharedRoot.doc?.destroy();
  }
});

it('pastes PDFs as PDF blocks and other attachments as file blocks in original order', async () => {
  const editor = setup();
  editor.insertData({
    files: [
      new File(['pdf'], 'first.pdf', { type: 'application/pdf' }),
      new File(['pdf'], 'second.PDF'),
      new File(['text'], 'notes.txt', { type: 'text/plain' }),
    ],
    getData: () => '',
    types: ['Files'],
  } as unknown as DataTransfer);
  await waitFor(() => expect(editor.children).toHaveLength(3));
  await waitFor(() =>
    expect(editor.children[0]).toMatchObject({
      type: BlockType.PDFBlock,
      data: { url: 'https://example.com/first.pdf', pending_upload_id: '' },
    })
  );
  expect(editor.children[1]).toMatchObject({ type: BlockType.PDFBlock, data: { name: 'second.PDF' } });
  expect(editor.children[2]).toMatchObject({ type: BlockType.FileBlock, data: { name: 'notes.txt' } });
});
it('pastes copied Flutter PDF data without losing layout/caption or reusing the source block ID', () => {
  const editor = setup();
  const data = {
    url: 'https://example.com/report.pdf',
    url_type: 'cloud',
    widthFactor: 0.5,
    heightFactor: 1.5,
    align: AlignType.Right,
    caption: 'Read me',
  };
  const source = {
    type: BlockType.PDFBlock,
    blockId: 'source-pdf',
    data,
    children: [{ type: YjsEditorKey.text, children: [{ text: '' }] }],
  };
  const encoded = window.btoa(encodeURIComponent(JSON.stringify([source])));
  editor.insertData({
    files: [],
    types: ['application/x-appflowy-fragment'],
    getData: (type: string) => (type === 'application/x-appflowy-fragment' ? encoded : ''),
  } as unknown as DataTransfer);
  const copied = editor.children.find((node) => 'type' in node && node.type === BlockType.PDFBlock) as Element;
  expect(copied).toMatchObject({ type: BlockType.PDFBlock, data });
  expect(copied.blockId).not.toBe('source-pdf');
  editor.flushLocalChanges();
  expect(yDocToSlateContent(editor.sharedRoot.doc!).children[0]).toMatchObject({ type: BlockType.PDFBlock, data });
});

function pastePDF(editor: YjsEditor) {
  editor.insertData({
    files: [new File(['pdf'], 'report.pdf', { type: 'application/pdf' })],
    getData: () => '',
    types: ['Files'],
  } as unknown as DataTransfer);
}

async function settleFilePaste() {
  for (let i = 0; i < 30; i++) await Promise.resolve();
}

it.each(['text changed', 'selection changed', 'became read-only', 'block became read-only'] as const)(
  'abandons an asynchronous file paste if the %s',
  async (change) => {
    const editor = setup([paragraph(), paragraph('Keep me')]);
    const upload = jest.fn(async () => 'https://example.com/report.pdf');

    editor.uploadFile = upload;
    pastePDF(editor);
    if (change === 'text changed') editor.insertText('New content');
    if (change === 'selection changed') editor.select(editor.start([1]));
    if (change === 'became read-only') editor.readOnly = true;
    if (change === 'block became read-only') editor.isElementReadOnly = () => true;
    const before = JSON.stringify(editor.children);

    await settleFilePaste();
    expect(JSON.stringify(editor.children)).toBe(before);
    expect(upload).not.toHaveBeenCalled();
  }
);

it('does not replace an empty parent with children during file paste', async () => {
  const parent = { ...paragraph(), children: [...paragraph().children, paragraph('Nested content')] } as Element;
  const editor = setup([parent]);

  pastePDF(editor);
  await waitFor(() => expect(editor.children).toHaveLength(2));
  expect(Node.string(editor.children[0])).toBe('Nested content');
  expect(editor.children[1]).toMatchObject({ type: BlockType.PDFBlock });
});

it('does not start a file paste in read-only mode', async () => {
  const editor = setup();
  const upload = jest.fn(async () => 'https://example.com/report.pdf');

  editor.uploadFile = upload;
  editor.readOnly = true;
  pastePDF(editor);
  await settleFilePaste();
  expect(editor.children).toHaveLength(1);
  expect(editor.children[0]).toMatchObject({ type: BlockType.Paragraph });
  expect(upload).not.toHaveBeenCalled();
});

it('inserts a mixed attachment batch as a single structural undo item', async () => {
  const editor = setup() as YHistoryEditor;
  const original = JSON.stringify(editor.children);
  const never = new Promise<string>(() => undefined);
  editor.uploadFile = () => never;

  editor.insertData({
    files: [new File(['image'], 'photo.png', { type: 'image/png' }),
      new File(['pdf'], 'paper.pdf', { type: 'application/pdf' }),
      new File(['text'], 'notes.txt', { type: 'text/plain' })],
    getData: () => '',
    types: ['Files'],
  } as unknown as DataTransfer);

  await waitFor(() => expect(editor.children.map((node) => (node as Element).type))
    .toEqual([BlockType.ImageBlock, BlockType.PDFBlock, BlockType.FileBlock, BlockType.Paragraph]));
  expect(editor.undoManager.undoStack).toHaveLength(1);
  editor.undo();
  expect(JSON.stringify(editor.children)).toBe(original);
  editor.redo();
  expect(editor.children).toHaveLength(4);
});

it.each(['reject', 'empty'] as const)('marks a failed ordinary file upload (%s) and retains its recovery id', async (failure) => {
  const editor = setup();
  editor.uploadFile = async () => {
    if (failure === 'reject') throw new Error('offline');
    return '';
  };
  editor.insertData({
    files: [new File(['text'], 'notes.txt')],
    getData: () => '',
    types: ['Files'],
  } as unknown as DataTransfer);
  await waitFor(() => expect(editor.children[0]).toMatchObject({
    type: BlockType.FileBlock,
    data: { pending_upload_id: '', retry_local_url: 'notes.txt', upload_error: true },
  }));
});

it.each(['undo', 'readOnly', 'uploadChanged'] as const)('does not apply a late result after %s', async (change) => {
  const editor = setup() as YHistoryEditor;
  let finish!: (url: string) => void;
  editor.uploadFile = () => new Promise((resolve) => { finish = resolve; });
  pastePDF(editor);
  await waitFor(() => expect(finish).toBeDefined());
  if (change === 'undo') editor.undo();
  if (change === 'readOnly') editor.readOnly = true;
  if (change === 'uploadChanged') editor.uploadFile = async () => 'https://other.example/file';
  const before = JSON.stringify(editor.children);
  finish('https://example.com/report.pdf');
  await settleFilePaste();
  expect(JSON.stringify(editor.children)).toBe(before);
});

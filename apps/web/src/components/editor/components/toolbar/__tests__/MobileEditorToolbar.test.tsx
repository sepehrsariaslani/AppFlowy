import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createEditor, Editor, Element, Node } from 'slate';
import { Editable, Slate, withReact } from 'slate-react';

import { withYjs } from '@/application/slate-yjs';
import { withTestingYDoc } from '@/application/slate-yjs/__tests__/withTestingYjsEditor';
import { withYHistory } from '@/application/slate-yjs/plugins/withHistory';
import { slateContentInsertToYData, yDocToSlateContent } from '@/application/slate-yjs/utils/convert';
import { BlockType, CollabOrigin, YjsEditorKey } from '@/application/types';
import { usePanelContext } from '@/components/editor/components/panels/Panels.hooks';
import { PanelProvider } from '@/components/editor/components/panels/PanelsContext';
import { MobileEditorToolbar } from '../MobileEditorToolbar';
import { canReplaceTextRange, editorCanWrite } from '@/components/editor/utils/structural-selection';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/_shared/hooks/useMobileContext', () => ({ useMobileContext: () => true }));
jest.mock('slate-react', () => ({ ...jest.requireActual('slate-react'), useFocused: () => true }));
jest.mock('@/components/editor/components/toolbar/selection-toolbar/utils', () => ({
  ...jest.requireActual('@/components/editor/components/toolbar/selection-toolbar/utils'),
  getRangeRect: () => ({ top: 100, left: 40 }),
}));

function PanelStatus() {
  const { activePanel, activeTrigger, removeContent } = usePanelContext();
  return <><output data-testid='panel-status'>{activePanel ?? 'closed'}:{activeTrigger ?? ''}</output>
    <button onClick={removeContent}>select option</button></>;
}

function setup(readOnly = false, inDialog = false) {
  const doc = withTestingYDoc('mobile-editor');
  const block = { type: BlockType.Paragraph, data: {}, children: [
    { type: YjsEditorKey.text, children: [{ text: 'Hello' }] },
  ] } as Element;

  slateContentInsertToYData('mobile-editor', 0, [block], doc);
  const editor = withReact(withYHistory(withYjs(createEditor(), doc, { readOnly: false, localOrigin: CollabOrigin.Local })));
  editor.connect();
  const contents = (isReadOnly: boolean) => <Slate editor={editor} initialValue={editor.children}>
    <PanelProvider editor={editor}>
      <Editable readOnly={isReadOnly} />
      <MobileEditorToolbar readOnly={isReadOnly} />
      <PanelStatus />
    </PanelProvider>
  </Slate>;
  const rendered = render(inDialog ? <div role='dialog' data-testid='page-dialog'>{contents(readOnly)}</div> : contents(readOnly));

  const select = (start: number, end = start) => act(() => {
    editor.select({ anchor: { path: [0, 0, 0], offset: start }, focus: { path: [0, 0, 0], offset: end } });
  });
  return { editor, doc, select, rerender: (isReadOnly: boolean) => rendered.rerender(contents(isReadOnly)),
    dispose: () => { rendered.unmount(); editor.disconnect(); doc.destroy(); } };
}

it('opens the existing block menu without inserting or deleting command text', async () => {
  const fixture = setup();
  try {
    fixture.select(3);
    expect(editorCanWrite(fixture.editor)).toBe(true);
    expect(canReplaceTextRange(fixture.editor)).toBe(true);
    await waitFor(() => expect(screen.getByRole('button', { name: 'mobileNavigation.insertBlock' }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'mobileNavigation.insertBlock' }));
    expect(screen.getByTestId('panel-status').textContent).toBe('slash:');
    fireEvent.click(screen.getByText('select option'));
    expect(Node.get(fixture.editor, [0, 0, 0])).toMatchObject({ text: 'Hello' });
  } finally { fixture.dispose(); }
});

it('formats a selected range through the shared editor command', () => {
  const fixture = setup();
  try {
    fixture.select(0, 5);
    expect(screen.getByRole('button', { name: 'mobileNavigation.insertBlock' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'toolbar.bold' }));
    expect(Node.get(fixture.editor, [0, 0, 0])).toMatchObject({ text: 'Hello', bold: true });
    fixture.editor.flushLocalChanges();
    expect(yDocToSlateContent(fixture.doc)?.children).toEqual(fixture.editor.children);
  } finally { fixture.dispose(); }
});

it('undoes and redoes a mobile text edit through the shared Yjs history', async () => {
  const fixture = setup();
  try {
    fixture.select(5);
    await act(async () => {
      fixture.editor.insertText('!');
      fixture.editor.flushLocalChanges();
    });
    expect(Editor.string(fixture.editor, [])).toBe('Hello!');
    await waitFor(() => expect(screen.getByRole('button', { name: 'toolbar.undo' }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'toolbar.undo' }));
    expect(Editor.string(fixture.editor, [])).toBe('Hello');
    await waitFor(() => expect(screen.getByRole('button', { name: 'toolbar.redo' }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'toolbar.redo' }));
    expect(Editor.string(fixture.editor, [])).toBe('Hello!');
  } finally { fixture.dispose(); }
});

it('removes controls when write access is revoked while the editor is open', () => {
  const fixture = setup();
  try {
    fixture.select(1);
    expect(screen.getByTestId('mobile-editor-toolbar')).toBeTruthy();
    fixture.rerender(true);
    expect(screen.queryByTestId('mobile-editor-toolbar')).toBeNull();
  } finally { fixture.dispose(); }
});

it('keeps controls inside the page dialog and within its visible bottom edge', () => {
  const original = HTMLElement.prototype.getBoundingClientRect;
  const rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.dataset.testid === 'page-dialog') return { top: 100, bottom: 600, left: 0, right: 360, width: 360, height: 500, x: 0, y: 100, toJSON: () => ({}) };
    return original.call(this);
  });
  const fixture = setup(false, true);
  try {
    const toolbar = screen.getByTestId('mobile-editor-toolbar');

    expect(screen.getByRole('dialog').contains(toolbar)).toBe(true);
    expect(toolbar.style.top).toBe('452px');
    expect(toolbar.className).toContain('absolute');
  } finally { fixture.dispose(); rect.mockRestore(); }
});

it('keeps the toolbar unavailable for read-only pages', () => {
  const fixture = setup(true);
  try {
    fixture.select(0);
    expect(screen.queryByTestId('mobile-editor-toolbar')).toBeNull();
  } finally { fixture.dispose(); }
});

it('rejects formatting after the selected block becomes locked', () => {
  const fixture = setup();
  try {
    fixture.select(0, 5);
    fixture.editor.isElementReadOnly = () => true;
    fireEvent.click(screen.getByRole('button', { name: 'toolbar.bold' }));
    expect(Node.get(fixture.editor, [0, 0, 0])).not.toHaveProperty('bold');
  } finally { fixture.dispose(); }
});

it('does not open the insertion menu after the current block becomes locked', async () => {
  const fixture = setup();
  try {
    fixture.select(2);
    await waitFor(() => expect(screen.getByRole('button', { name: 'mobileNavigation.insertBlock' }).hasAttribute('disabled')).toBe(false));
    fixture.editor.isElementReadOnly = () => true;
    fireEvent.click(screen.getByRole('button', { name: 'mobileNavigation.insertBlock' }));
    expect(screen.getByTestId('panel-status').textContent).toBe('closed:');
    expect(Node.get(fixture.editor, [0, 0, 0])).toMatchObject({ text: 'Hello' });
  } finally { fixture.dispose(); }
});

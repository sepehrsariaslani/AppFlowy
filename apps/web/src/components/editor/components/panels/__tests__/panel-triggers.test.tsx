import { act, render, screen } from '@testing-library/react';
import { createEditor, Editor, Transforms } from 'slate';
import { Editable, Slate, withReact } from 'slate-react';

import { usePanelContext } from '../Panels.hooks';
import { PanelProvider } from '../PanelsContext';

jest.mock('@/components/editor/components/toolbar/selection-toolbar/utils', () => ({
  ...jest.requireActual('@/components/editor/components/toolbar/selection-toolbar/utils'),
  getRangeRect: () => ({ top: 10, left: 10 }),
}));

function Status() {
  const { activePanel, activeTrigger, removeContent } = usePanelContext();
  return <><output data-testid='panel'>{activePanel ?? 'closed'}:{activeTrigger ?? ''}</output>
    <button onClick={removeContent}>Remove command</button></>;
}

function setup() {
  const editor = Object.assign(withReact(createEditor()), { flushLocalChanges: jest.fn() });
  render(<Slate editor={editor} initialValue={[{ type:'paragraph', children:[{ text:'' }] }]}>
    <PanelProvider editor={editor}><Editable /><Status /></PanelProvider>
  </Slate>);
  const type = (value: string) => act(() => {
    Transforms.select(editor, Editor.end(editor, []));
    for (const character of value) editor.insertText(character);
  });
  return { editor, type };
}

it.each(['/', '\\'])('opens and removes the %s command trigger', async trigger => {
  const { editor, type } = setup();
  type(' ' + trigger);
  expect(screen.getByTestId('panel').textContent).toBe('slash:' + trigger);
  await act(async () => { editor.insertText('custom page'); });
  const button = screen.getByRole('button', { name:'Remove command' });
  act(() => { button.click(); });
  expect(Editor.string(editor, [])).toBe(' ');
});

it('keeps backslashes within words as ordinary text', () => {
  const { type } = setup();
  type('folder\\file');
  expect(screen.getByTestId('panel').textContent).toBe('closed:');
});

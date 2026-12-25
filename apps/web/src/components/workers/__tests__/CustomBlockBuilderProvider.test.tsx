import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useCustomBlockBuilder } from '../CustomBlockBuilderContext';
import { CustomBlockBuilderProvider } from '../CustomBlockBuilderProvider';

let mockViewId='page';

jest.mock('@/components/app/app.hooks', () => ({ useAppViewId: () => mockViewId }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({t:(key:string) => key}) }));
jest.mock('../CustomBlockBuilder', () => ({ CustomBlockBuilder: ({ target, elevated, onClose, onDirtyChange }: {
  target: {pageId: string}; elevated: boolean; onClose: () => void; onDirtyChange: (value: boolean) => void;
}) => <><button onClick={onClose}>{target.pageId}:{String(elevated)}</button>
  <button onClick={() => onDirtyChange(true)}>Edit</button></> }));

function OpenBlock({pageId}: {pageId: string}) {
  const builder=useCustomBlockBuilder();

  return <><button onClick={() => builder?.open({workspaceId:'workspace',pageId,blockId:'block',onCreated:jest.fn()})}>Open</button>
    <button onClick={() => builder?.close()}>Request close</button></>;
}

beforeEach(() => { mockViewId='page'; });

let modalHost: HTMLDivElement;

beforeEach(() => {
  modalHost=document.createElement('div');
  modalHost.id='appflowy-page-dialog';
  document.body.appendChild(modalHost);
});

afterEach(() => { modalHost.remove(); });

it('keeps the panel in the routed page and closes it when navigating away', async () => {
  const {rerender}=render(<CustomBlockBuilderProvider><OpenBlock pageId='page' /></CustomBlockBuilderProvider>);

  fireEvent.click(screen.getByText('Open'));
  await screen.findByText('page:false');
  mockViewId='another-page';
  rerender(<CustomBlockBuilderProvider><OpenBlock pageId='page' /></CustomBlockBuilderProvider>);
  await waitFor(() => expect(screen.queryByText('page:false')).toBeNull());
});

it('elevates the panel for a modal page and closes it with the modal', async () => {
  const {rerender}=render(<CustomBlockBuilderProvider openModalViewId='modal'><OpenBlock pageId='modal' /></CustomBlockBuilderProvider>);

  fireEvent.click(screen.getByText('Open'));
  await screen.findByText('modal:true');
  rerender(<CustomBlockBuilderProvider><OpenBlock pageId='modal' /></CustomBlockBuilderProvider>);
  await waitFor(() => expect(screen.queryByText('modal:true')).toBeNull());
});

it('keeps an edited draft when closing is cancelled',async () => {
  const confirm=jest.spyOn(window,'confirm').mockReturnValue(false);

  try {
    render(<CustomBlockBuilderProvider><OpenBlock pageId='page' /></CustomBlockBuilderProvider>);
    fireEvent.click(screen.getByText('Open'));
    await screen.findByText('page:false');
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByText('Request close'));
    expect(screen.getByText('page:false')).toBeTruthy();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByText('Request close'));
    await waitFor(() => expect(screen.queryByText('page:false')).toBeNull());
  } finally { confirm.mockRestore(); }
});

import { render } from '@testing-library/react';

import { CustomBlockBuilder } from '../CustomBlockBuilder';

const mockPicker = jest.fn(() => null);
jest.mock('../WorkerPicker', () => ({ WorkerPicker:(props: unknown) => mockPicker(props) }));

it('opens a database view in the shared panel with its target and callback', () => {
  const onCreated = jest.fn();
  render(<CustomBlockBuilder target={{workspaceId:'workspace',pageId:'page',blockId:'view:db',
    kind:'customView',targetId:'db',placement:'view',onCreated}} onClose={jest.fn()} onDirtyChange={jest.fn()} />);
  expect(mockPicker).toHaveBeenCalledWith(expect.objectContaining({
    presentation:'panel',kind:'customView',targetType:'database',targetId:'db',placement:'view',onCreated,
  }));
});

it('keeps block creation on the page target', () => {
  render(<CustomBlockBuilder target={{workspaceId:'workspace',pageId:'page',blockId:'block',onCreated:jest.fn()}}
    onClose={jest.fn()} onDirtyChange={jest.fn()} />);
  expect(mockPicker).toHaveBeenCalledWith(expect.objectContaining({
    presentation:'panel',kind:'customBlock',targetType:'page',targetId:'page',
  }));
});

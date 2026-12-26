import { fireEvent, render, screen } from '@testing-library/react';

import { WorkerBlockResizeHandle } from '../WorkerBlockResizeHandle';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeAll(() => {
  if (typeof window.PointerEvent === 'undefined')
    Object.defineProperty(window, 'PointerEvent', { configurable: true, value: MouseEvent });
});

it('supports keyboard resizing with a bounded accessible value', () => {
  const onCommit = jest.fn();

  render(<WorkerBlockResizeHandle instanceId='instance' height={9989} onDraft={jest.fn()} onCommit={onCommit} />);
  const handle = screen.getByRole('separator', { name: 'workerPlatform.resizeCustomBlock' });

  expect(handle.getAttribute('aria-valuemax')).toBe('10000');
  fireEvent.keyDown(handle, { key: 'ArrowDown' });
  expect(onCommit).toHaveBeenCalledWith(10000);
  fireEvent.keyDown(handle, { key: 'ArrowUp' });
  expect(onCommit).toHaveBeenLastCalledWith(9969);
});

it('offers a fit-content action only when a manual height is saved', () => {
  const onCommit = jest.fn();

  const { rerender } = render(<WorkerBlockResizeHandle instanceId='instance' height={240} onDraft={jest.fn()} onCommit={onCommit} />);

  expect(screen.queryByRole('button', { name: 'workerPlatform.fitCustomBlockContent' })).toBeNull();

  rerender(<WorkerBlockResizeHandle instanceId='instance' height={640} savedHeight={640} onDraft={jest.fn()} onCommit={onCommit} />);
  fireEvent.click(screen.getByRole('button', { name: 'workerPlatform.fitCustomBlockContent' }));
  expect(onCommit).toHaveBeenCalledWith(undefined);
});

it('temporarily drafts pointer movement and commits one measured height', () => {
  const onDraft = jest.fn();
  const onCommit = jest.fn();

  render(<WorkerBlockResizeHandle instanceId='instance' height={240} onDraft={onDraft} onCommit={onCommit} />);
  const handle = screen.getByRole('separator', { name: 'workerPlatform.resizeCustomBlock' });

  fireEvent.pointerDown(handle, { button: 0, clientY: 100, pointerId: 1 });
  fireEvent.pointerMove(handle, { clientY: 160, pointerId: 1 });
  expect(onDraft).toHaveBeenLastCalledWith(300);
  fireEvent.pointerUp(handle, { pointerId: 1 });
  expect(onCommit).toHaveBeenCalledWith(300);
  expect(onDraft).toHaveBeenLastCalledWith(undefined);
});

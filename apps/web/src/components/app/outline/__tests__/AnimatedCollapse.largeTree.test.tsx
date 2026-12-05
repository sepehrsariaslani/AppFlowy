import { act, render, screen } from '@testing-library/react';

import { AnimatedCollapse } from '../AnimatedCollapse';

let mounts = 0;

function LargeBranch() {
  mounts += 1;
  return <div>{Array.from({ length: 1000 }, (_, i) => <span key={i}>صفحه {i}</span>)}</div>;
}

beforeEach(() => {
  mounts = 0;
  jest.useFakeTimers();
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

test('closed sidebar branches do not mount their large subtrees and can be reopened', async () => {
  const { rerender } = render(<AnimatedCollapse expanded={false}><LargeBranch /></AnimatedCollapse>);

  expect(mounts).toBe(0);
  expect(screen.queryByText('صفحه 999')).toBeNull();

  rerender(<AnimatedCollapse expanded><LargeBranch /></AnimatedCollapse>);
  expect(screen.getByText('صفحه 999')).toBeTruthy();
  await act(async () => { jest.runOnlyPendingTimers(); });

  // Keep the content during the closing animation, then release the nodes.
  rerender(<AnimatedCollapse expanded={false}><LargeBranch /></AnimatedCollapse>);
  await act(async () => { jest.runAllTimers(); });
  expect(screen.queryByText('صفحه 999')).toBeNull();

  rerender(<AnimatedCollapse expanded><LargeBranch /></AnimatedCollapse>);
  expect(screen.getByText('صفحه 999')).toBeTruthy();
});

test('closing before the opening animation frame still releases the subtree', async () => {
  const { rerender } = render(<AnimatedCollapse expanded={false}><LargeBranch /></AnimatedCollapse>);

  rerender(<AnimatedCollapse expanded><LargeBranch /></AnimatedCollapse>);
  rerender(<AnimatedCollapse expanded={false}><LargeBranch /></AnimatedCollapse>);
  await act(async () => { jest.runAllTimers(); });
  expect(screen.queryByText('صفحه 999')).toBeNull();
});

test('reopening a branch during its closing animation keeps its children', async () => {
  const { rerender } = render(<AnimatedCollapse expanded><LargeBranch /></AnimatedCollapse>);

  await act(async () => { jest.runOnlyPendingTimers(); });
  rerender(<AnimatedCollapse expanded={false}><LargeBranch /></AnimatedCollapse>);
  rerender(<AnimatedCollapse expanded><LargeBranch /></AnimatedCollapse>);
  await act(async () => { jest.runAllTimers(); });
  expect(screen.getByText('صفحه 999')).toBeTruthy();
});

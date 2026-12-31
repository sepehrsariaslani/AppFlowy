import { act, fireEvent, render, screen } from '@testing-library/react';

import { PageMindMapView } from '../PageMindMap';
import { getPageDocumentViewMode, setPageDocumentViewMode, usePageDocumentViewMode } from '../page-document-view-state';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function PageViewMode({ viewId }: { viewId: string }) {
  return <output data-testid='page-view-mode'>{usePageDocumentViewMode(viewId)}</output>;
}

it('defaults to text view and reacts when the page view mode is changed elsewhere', () => {
  const viewId = 'page-view-mode-test';

  render(<PageViewMode viewId={viewId} />);
  expect(screen.getByTestId('page-view-mode').textContent).toBe('text');
  act(() => setPageDocumentViewMode(viewId, 'tree'));
  expect(screen.getByTestId('page-view-mode').textContent).toBe('tree');
  expect(getPageDocumentViewMode(viewId)).toBe('tree');
  act(() => setPageDocumentViewMode(viewId, 'text'));
});

it('renders the page title, heading branches, text leaves, and curved canvas connections', () => {
  render(
    <PageMindMapView
      document={{
        title: 'Page title',
        children: [
          {
            id: 'heading',
            blockId: 'heading',
            kind: 'heading',
            level: 1,
            text: 'Section',
            children: [{ id: 'paragraph', blockId: 'paragraph', kind: 'text', text: 'Paragraph text', children: [] }],
          },
        ],
      }}
    />
  );

  expect(screen.getByRole('heading', { name: 'Page title' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Section' })).toBeTruthy();
  expect(screen.getByText('Paragraph text')).toBeTruthy();
  expect(screen.getByTestId('page-mind-map-viewport')).toBeTruthy();
  expect(document.querySelectorAll('[data-node-kind]')).toHaveLength(3);
  expect(document.querySelectorAll('svg path')).toHaveLength(2);
});

it('shows branch controls for editable pages and delegates insertion to the page editor', () => {
  const onAddBranch = jest.fn();

  render(
    <PageMindMapView
      canWrite
      onAddBranch={onAddBranch}
      document={{
        title: 'Page title',
        children: [{ id: 'heading', blockId: 'heading', kind: 'heading', level: 1, text: 'Section', children: [] }],
      }}
    />
  );

  const buttons = screen.getAllByRole('button', { name: 'pageMindMap.addBranchFor' });

  expect(buttons).toHaveLength(2);
  fireEvent.click(buttons[1]);
  expect(onAddBranch).toHaveBeenCalledWith('heading', 1);
});

it('hides branch controls for read-only pages', () => {
  render(
    <PageMindMapView
      document={{
        title: 'Page title',
        children: [{ id: 'heading', blockId: 'heading', kind: 'heading', level: 1, text: 'Section', children: [] }],
      }}
    />
  );

  expect(screen.queryByRole('button', { name: 'pageMindMap.addBranchFor' })).toBeNull();
});

it('zooms the canvas and exposes a fit-to-view control', () => {
  render(<PageMindMapView document={{ title: 'Page title', children: [] }} />);
  const percentage = screen.getByText(/\d+%/);
  const before = Number(percentage.textContent?.replace('%', ''));

  fireEvent.click(screen.getByRole('button', { name: 'pageMindMap.zoomIn' }));
  expect(Number(screen.getByText(/\d+%/).textContent?.replace('%', ''))).toBeGreaterThan(before);
  expect(screen.getByRole('button', { name: 'pageMindMap.fit' })).toBeTruthy();
});

it('shows an empty state while keeping an untitled page root', () => {
  render(<PageMindMapView document={{ title: '', children: [] }} />);

  expect(screen.getByRole('heading', { name: 'pageMindMap.untitled' })).toBeTruthy();
  expect(screen.getByRole('status')).toBeTruthy();
});

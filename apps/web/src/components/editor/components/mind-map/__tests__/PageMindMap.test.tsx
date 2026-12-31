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

it('renders the page title, heading branches, and all text leaves with collapsible sections', () => {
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

  const details = document.querySelector('details');

  expect(details?.open).toBe(true);
  fireEvent.click(screen.getByText('Section'));
  expect(details?.open).toBe(false);
});

it('shows an empty state while keeping an untitled page root', () => {
  render(<PageMindMapView document={{ title: '', children: [] }} />);

  expect(screen.getByRole('heading', { name: 'pageMindMap.untitled' })).toBeTruthy();
  expect(screen.getByRole('status')).toBeTruthy();
});

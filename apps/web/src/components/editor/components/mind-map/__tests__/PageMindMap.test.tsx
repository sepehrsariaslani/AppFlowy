import { fireEvent, render, screen } from '@testing-library/react';

import { PageMindMapView, PageViewModeSwitcher } from '../PageMindMap';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('switches the selected page view with accessible pressed state', () => {
  const onChange = jest.fn();

  render(<PageViewModeSwitcher mode='text' onChange={onChange} />);

  expect(screen.getByTestId('page-view-text').getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByTestId('page-view-tree').getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(screen.getByTestId('page-view-tree'));
  expect(onChange).toHaveBeenCalledWith('tree');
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

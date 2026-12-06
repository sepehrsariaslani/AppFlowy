import { fireEvent, render, screen } from '@testing-library/react';

import type { View } from '@/components/chat/types';

import { ViewItem } from '../view-item';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, values?: { name?: string }) => values?.name ? `${key}: ${values.name}` : key }),
}));
jest.mock('@/components/chat/components/view/page-icon', () => ({ __esModule: true, default: () => null }));

it('allows actions without hover and expands separately without choosing a save destination', () => {
  const view = { view_id: 'destination', name: 'طرح محصول', children: [{}] } as View;
  const append = jest.fn();
  const create = jest.fn();
  render(<ViewItem view={view} onCreateViewWithContent={create} onInsertContentToView={append}><span>Child page</span></ViewItem>);
  const expand = screen.getByRole('button', { name: 'طرح محصول' });
  expect(expand.getAttribute('aria-expanded')).toBe('false');

  fireEvent.click(screen.getByRole('button', { name: 'chat.addMessageToPage.appendIn: طرح محصول' }));
  expect(append).toHaveBeenCalledWith('destination');
  expect(expand.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(expand);
  expect(screen.getByText('Child page')).toBeTruthy();
  expect(append).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'chat.addMessageToPage.createUnder: طرح محصول' }));
  expect(create).toHaveBeenCalledWith('destination');
});

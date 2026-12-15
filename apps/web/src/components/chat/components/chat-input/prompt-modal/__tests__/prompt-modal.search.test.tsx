import { fireEvent, render, screen } from '@testing-library/react';

import { AiPromptCategory } from '@/components/chat/types/prompt';

import { PromptModal } from '..';

const mockFeatured = {
  id: 'featured-prompt',
  name: 'کیفیت ۲',
  content: 'گزارش\u200cکار [پروژه] را بررسی کن',
  example: '',
  category: [AiPromptCategory.Work],
  isFeatured: true,
  isCustom: false,
};
const mockOther = { ...mockFeatured, id: 'other-prompt', name: 'کیفیت ۲ خصوصی', isFeatured: false, isCustom: true };

jest.mock('@/components/chat/provider/prompt-modal-provider', () => ({
  usePromptModal: () => ({ isOpen: true, prompts: [mockFeatured, mockOther], closeModal: jest.fn() }),
}));
jest.mock('@/components/chat/provider/view-loader-provider', () => ({
  useViewLoader: () => ({ getView: jest.fn() }),
}));
jest.mock('../prompt-category', () => ({ PromptCategory: () => null }));
jest.mock('../prompt-database', () => ({ PromptDatabaseModal: () => null }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('matches Persian keyboard variants in names and content without changing the displayed or applied prompt', () => {
  const onUsePrompt = jest.fn();

  render(<PromptModal onUsePrompt={onUsePrompt} returnFocus={jest.fn()} />);
  const search = screen.getByPlaceholderText('chat.search.label');

  fireEvent.change(search, { target: { value: 'كيفيت ٢' } });
  expect(screen.getByRole('button', { name: /کیفیت ۲/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /خصوصی/ })).toBeNull();

  fireEvent.change(search, { target: { value: 'گزارش كار' } });
  expect(screen.getByRole('button', { name: /کیفیت ۲/ })).toBeTruthy();
  expect(onUsePrompt).not.toHaveBeenCalled();

  fireEvent.change(search, { target: { value: 'ناموجود' } });
  expect(screen.getByText('chat.customPrompt.noResults')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /کیفیت ۲/ })).toBeNull();

  fireEvent.change(search, { target: { value: 'كيفيت ٢' } });
  fireEvent.click(screen.getByRole('button', { name: 'chat.customPrompt.usePrompt' }));
  expect(onUsePrompt).toHaveBeenCalledTimes(1);
  expect(onUsePrompt).toHaveBeenCalledWith(mockFeatured);
});


it('returns focus to search after clearing without applying a prompt or closing the dialog', () => {
  const onUsePrompt = jest.fn();
  const returnFocus = jest.fn();

  render(<PromptModal onUsePrompt={onUsePrompt} returnFocus={returnFocus} />);
  const search = screen.getByPlaceholderText('chat.search.label') as HTMLInputElement;

  fireEvent.change(search, { target: { value: 'ناموجود' } });
  const clear = screen.getByRole('button', { name: 'button.clear' });
  clear.focus();
  expect(document.activeElement).toBe(clear);
  fireEvent.click(clear, { detail: 0 });
  expect(search.value).toBe('');
  expect(document.activeElement).toBe(search);
  expect(screen.getByRole('button', { name: /کیفیت ۲/ })).toBeTruthy();
  expect(onUsePrompt).not.toHaveBeenCalled();
  expect(returnFocus).not.toHaveBeenCalled();
});

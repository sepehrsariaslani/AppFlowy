import { fireEvent, render, screen } from '@testing-library/react';

import { AiPromptCategory } from '@/components/chat/types/prompt';

import { PromptCard } from '../prompt-card';

it('lets a focused prompt card preview without applying the prompt', () => {
  const onPreview = jest.fn();
  const onUsePrompt = jest.fn();
  const prompt = {
    id: 'synthetic-prompt',
    name: 'خلاصهٔ پروژه',
    content: 'تصمیم‌ها را مرور کن',
    example: '',
    category: [AiPromptCategory.Work],
    isFeatured: false,
    isCustom: true,
  };
  const card = (isSelected: boolean) => (
    <PromptCard prompt={prompt} isSelected={isSelected} onPreview={onPreview} onUsePrompt={onUsePrompt} />
  );
  const { rerender } = render(card(false));
  const preview = screen.getByRole('button', { name: /خلاصهٔ پروژه/ });

  preview.focus();
  expect(document.activeElement).toBe(preview);
  expect(preview.getAttribute('aria-current')).toBeNull();
  fireEvent.click(preview, { detail: 0 });
  expect(onPreview).toHaveBeenCalledTimes(1);
  expect(onUsePrompt).not.toHaveBeenCalled();

  rerender(card(true));
  expect(preview.getAttribute('aria-current')).toBe('true');
});

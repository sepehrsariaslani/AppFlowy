import { fireEvent, render, screen } from '@testing-library/react';

import { TooltipProvider } from '@/components/ui/tooltip';

import { WritingInput } from '../writing-input';

jest.mock('@/components/chat/writer/context', () => ({
  useWriterContext: () => ({ assistantType: 'writing', hasAIAnswer: () => true }),
}));
jest.mock('@/components/chat/provider/prompt-modal-provider', () => ({
  usePromptModal: () => ({ openModal: jest.fn(), updateCurrentPromptId: jest.fn() }),
}));
jest.mock('@/components/chat/components/chat-input/model-selector', () => ({ ModelSelector: () => null }));
jest.mock('@/components/chat/components/chat-input/prompt-modal', () => ({ PromptModal: () => null }));
jest.mock('../view-tree', () => ({ ViewTree: () => null }));
jest.mock('../writing-more', () => ({ WritingMore: () => null }));

it('keeps composition Enter in the writer and submits only an ordinary Enter', () => {
  const onSubmit = jest.fn().mockResolvedValue(() => undefined);

  render(
    <TooltipProvider>
      <WritingInput onSubmit={onSubmit} noSwitchMode />
    </TooltipProvider>
  );

  const input = screen.getByRole('textbox') as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: 'خلاصهٔ پروژه' } });
  fireEvent.compositionStart(input);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onSubmit).not.toHaveBeenCalled();
  expect(input.value).toBe('خلاصهٔ پروژه');

  fireEvent.compositionEnd(input);
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
  expect(onSubmit).not.toHaveBeenCalled();

  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith('خلاصهٔ پروژه');
});

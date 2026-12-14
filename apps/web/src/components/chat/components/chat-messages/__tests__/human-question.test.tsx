import { act, render, screen } from '@testing-library/react';

import { useUserLoader } from '@/components/chat/hooks/use-user-loader';
import type { User } from '@/components/chat/types';

import HumanQuestion from '../human-question';

const mockContext = jest.fn();

jest.mock('@/components/chat/chat/context', () => ({ useChatContext: () => mockContext() }));
jest.mock('@/components/ui/avatar', () => ({
  Avatar: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AvatarFallback: ({ children }: { children: React.ReactNode }) => <span data-testid='author-initial'>{children}</span>,
}));

const member = (name: string): User => ({ name, uuid: 'shared-author', email: '', avatar: '' });

function QuestionPair() {
  const { fetchMember } = useUserLoader();

  return (
    <>
      <HumanQuestion content='First synthetic question' userId='shared-author' fetchMember={fetchMember} />
      <HumanQuestion content='Second synthetic question' userId='shared-author' fetchMember={fetchMember} />
    </>
  );
}

it('shares a pending lookup only inside its chat and ignores older profile results', async () => {
  let finishOld: (user: User) => void = () => undefined;
  const old = { getMember: jest.fn(() => new Promise<User>((resolve) => { finishOld = resolve; })) };
  const denied = { getMember: jest.fn().mockRejectedValue(new Error('Synthetic member unavailable')) };
  const next = { getMember: jest.fn().mockResolvedValue(member('New Member')) };

  mockContext.mockReturnValue({ chatId: 'old', requestInstance: old });
  const { rerender } = render(<QuestionPair />);
  expect(old.getMember).toHaveBeenCalledTimes(1);

  mockContext.mockReturnValue({ chatId: 'same-component', requestInstance: next });
  rerender(<QuestionPair />);
  await screen.findAllByText('N');
  expect(next.getMember).toHaveBeenCalledTimes(1);

  await act(async () => { finishOld(member('Old Member')); });
  expect(screen.getAllByTestId('author-initial').map((item) => item.textContent)).toEqual(['N', 'N']);

  mockContext.mockReturnValue({ chatId: 'same-component', requestInstance: denied });
  rerender(<QuestionPair />);
  expect(screen.getAllByTestId('author-initial').map((item) => item.textContent)).toEqual(['A', 'A']);
  await act(async () => { await Promise.resolve(); });
  expect(denied.getMember).toHaveBeenCalledTimes(1);
  expect(screen.getAllByTestId('author-initial').map((item) => item.textContent)).toEqual(['A', 'A']);
});


it('keeps multiline Persian questions as plain text with automatic direction', async () => {
  const fetchMember = jest.fn().mockResolvedValue(member('Member'));
  const question = 'جمع‌بندی پروژه\n- وضعیت API\n- برنامهٔ تحویل';

  render(<HumanQuestion content={question} userId='shared-author' fetchMember={fetchMember} />);

  const bubble = screen.getByText(/^جمع‌بندی پروژه/);
  expect(bubble.textContent).toBe(question);
  expect(bubble.getAttribute('dir')).toBe('auto');
  expect(bubble.classList.contains('whitespace-pre-wrap')).toBe(true);
  await screen.findByText('M');
});

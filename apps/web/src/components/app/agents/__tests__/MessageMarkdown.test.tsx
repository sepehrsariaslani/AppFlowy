import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { MessageMarkdown } from '../MessageMarkdown';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('renders lists, code and safe links without inserting HTML or remote images', () => {
  const { container } = render(<MessageMarkdown text={'# Notes\n\n- One\n- Two\n\n```js\nconst x = 1;\n```\n\n[Docs](https://example.com) ![photo](https://example.com/tracker.png)\n\n<script>alert(1)</script>'} />);

  expect(screen.getByRole('heading', { name:'Notes' })).toBeTruthy();
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(container.querySelector('pre code')?.textContent).toBe('const x = 1;');
  expect(screen.getByRole('link', { name:'Docs' }).getAttribute('href')).toBe('https://example.com/');
  expect(container.querySelector('script, img')).toBeNull();
});

it('does not make unsafe URLs clickable', () => {
  render(<MessageMarkdown text='[bad](javascript:alert%281%29) and [good](https://example.com)' />);
  expect(screen.queryByRole('link', { name:'bad' })).toBeNull();
  expect(screen.getByRole('link', { name:'good' })).toBeTruthy();
});

it('preserves code and copies the original text without interpreting HTML', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{ writeText } });
  const { container } = render(<MessageMarkdown text={'\x60\x60\x60javascript\n  const html = "<img src=x>";\n\x60\x60\x60'} />);

  expect(container.querySelector('code')?.textContent).toBe('  const html = "<img src=x>";');
  expect(container.querySelector('img')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name:'agentStudio.copyCode' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('  const html = "<img src=x>";'));
  expect(await screen.findByRole('button', { name:'agentStudio.messageCopied' })).toBeTruthy();
});

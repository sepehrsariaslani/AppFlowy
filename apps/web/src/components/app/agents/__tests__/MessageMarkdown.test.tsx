import { render, screen } from '@testing-library/react';

import { MessageMarkdown } from '../MessageMarkdown';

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

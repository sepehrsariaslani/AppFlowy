import { render, screen } from '@testing-library/react';

import { Text } from '../Text';

jest.mock('slate-react', () => ({
  useSlateStatic: () => ({
    isEmpty: (node: { children?: Array<{ text?: string }> }) => !node.children?.some((child) => child.text),
  }),
}));

jest.mock('../StartIcon.hooks', () => ({
  useStartIcon: () => ({ hasStartIcon: false, renderIcon: () => null }),
}));

jest.mock('../Placeholder', () => () => null);

it('lets English editor text choose its own direction and leaves empty text inherited', () => {
  const { rerender } = render(
    <Text node={{ children: [{ text: 'English paragraph' }] } as never}>
      English paragraph
    </Text>
  );

  expect(screen.getByText('English paragraph').closest('.text-content')?.getAttribute('dir')).toBe('auto');

  rerender(<Text node={{ children: [{ text: '' }] } as never}>{''}</Text>);
  expect(document.querySelector('.text-content')?.getAttribute('dir')).toBeNull();
});

import { fireEvent, render, screen } from '@testing-library/react';

import IconItem from '../IconItem';
import { TooltipGroupProvider } from '@/components/ui/tooltip';
import { IconColors } from '@/utils/color';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, values?: { number?: number }) => `${key}:${values?.number ?? ''}` }),
}));

it('lets the user choose a color and sends it with the original icon', async () => {
  const onSelect = jest.fn();
  const icon = { id: 'group/star', name: 'star', content: '<svg />', cleanSvg: '<svg></svg>' };

  render(<TooltipGroupProvider><IconItem icon={icon} onSelect={onSelect} /></TooltipGroupProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'star' }));
  const color = await screen.findByRole('button', { name: 'emoji.chooseIconColor:1' });

  expect(color.querySelector('svg')).toBeTruthy();
  expect(color.querySelector('div')?.style.color).toBeTruthy();
  fireEvent.click(color);
  expect(onSelect).toHaveBeenCalledWith({ value: icon.id, color: IconColors[0], content: icon.content });
});

it('offers the default icon color', async () => {
  const onSelect = jest.fn();
  const icon = { id: 'group/star', name: 'star', content: '<svg />', cleanSvg: '<svg></svg>' };

  render(<TooltipGroupProvider><IconItem icon={icon} onSelect={onSelect} /></TooltipGroupProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'star' }));
  fireEvent.click(await screen.findByRole('button', { name: 'emoji.defaultIconColor:' }));
  expect(onSelect).toHaveBeenCalledWith({ value: icon.id, color: '', content: icon.content });
});

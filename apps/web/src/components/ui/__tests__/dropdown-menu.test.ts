import { dropdownMenuItemVariants } from '@/components/ui/dropdown-menu';

describe('dropdownMenuItemVariants', () => {
  it('keeps inset logical and enlarges targets for coarse pointers', () => {
    expect(dropdownMenuItemVariants().split(' ')).toEqual(expect.arrayContaining([
      'data-[inset]:ps-8',
      'min-h-[32px]',
      '[@media(pointer:coarse)]:min-h-[44px]',
    ]));
  });

  it('renders destructive actions in the error color before hover', () => {
    const className = dropdownMenuItemVariants({ variant: 'destructive' });

    expect(className.split(' ')).toEqual(expect.arrayContaining(['text-text-error', '[&_svg]:text-text-error']));
  });
});

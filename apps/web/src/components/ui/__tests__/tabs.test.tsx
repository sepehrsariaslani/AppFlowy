import { fireEvent, render, screen } from '@testing-library/react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../tabs';

describe('shared tabs', () => {
  it('keeps focus and touch affordances and switches the actual panel', () => {
    render(<Tabs defaultValue='one' dir='rtl'>
      <TabsList><TabsTrigger value='one'>اول</TabsTrigger><TabsTrigger value='two'>دوم</TabsTrigger></TabsList>
      <TabsContent value='one'>Panel one</TabsContent>
      <TabsContent value='two'>Panel two</TabsContent>
    </Tabs>);
    const tab = screen.getByRole('tab', { name: 'دوم' });
    expect(tab.className).toContain('focus-visible:ring-2');
    expect(tab.className).toContain('[@media(pointer:coarse)]:min-h-[44px]');
    fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toBe('Panel two');
  });
});

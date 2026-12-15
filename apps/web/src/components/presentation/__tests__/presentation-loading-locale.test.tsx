import { fireEvent, render, screen, within } from '@testing-library/react';

import PresentationLoading, { MindMapLoading } from '../PresentationLoading';
import MindMapStylePicker from '../MindMapStylePicker';
import MindMapToolbar from '../MindMapToolbar';
import SlideCountDropdown from '../SlideCountDropdown';

jest.mock('react-zoom-pan-pinch', () => ({
  useTransformComponent: (select: (context: { state: { scale: number } }) => unknown) => select({ state: { scale: 1.25 } }),
}));

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({
    i18n: { resolvedLanguage: 'fa' },
    t: (key: string, values?: { value?: string; defaultValue?: string }) => {
      const locale = jest.requireActual('@/@types/translations/fa.json');

      const template = (locale.presentationSurface[key.split('.')[1]] as string | undefined) ?? values?.defaultValue ?? key;

      return template.replace('{{value}}', values?.value ?? '');
    },
  }),
}));

test('keeps the existing close action available with a Persian label during loading', () => {
  const close = jest.fn();
  const { rerender } = render(<PresentationLoading message='وضعیت بارگیری' onClose={close} />);

  expect(screen.getByRole('status').textContent).toBe('وضعیت بارگیری');
  fireEvent.click(screen.getByRole('button', { name: 'بازگشت به صفحه' }));
  expect(close).toHaveBeenCalledTimes(1);

  rerender(<MindMapLoading onClose={close} />);
  expect(screen.getByRole('status').textContent?.trim()).toBe('در حال بارگیری نقشهٔ ذهنی…');
  const back = screen.getByRole('button', { name: 'بازگشت به صفحه' });

  expect(back.getAttribute('title')).toBe('بستن (Esc)');
  fireEvent.click(back);
  expect(close).toHaveBeenCalledTimes(2);
});

test('labels the custom slide count in Persian without changing the numeric selection', () => {
  const change = jest.fn();
  const { rerender } = render(<SlideCountDropdown disabled={false} maxCount={3} onValueChange={change} />);

  fireEvent.keyDown(screen.getByRole('button', { name: 'تعداد دلخواه' }), { key: 'ArrowDown' });
  expect(screen.getByRole('group', { name: 'تعداد دلخواه اسلایدها' })).toBeTruthy();
  fireEvent.click(screen.getByRole('menuitemradio', { name: '۲' }));
  expect(change).toHaveBeenCalledWith(2);

  rerender(<SlideCountDropdown disabled value={2} maxCount={3} onValueChange={change} />);
  const trigger = screen.getByRole('button', { name: 'تعداد دلخواه · ۲' });
  expect((trigger as HTMLButtonElement).disabled).toBe(true);
  expect(trigger.getAttribute('aria-pressed')).toBe('true');
});

test('localizes mind map tools and zoom without changing their callbacks or shortcuts', () => {
  const zoomIn = jest.fn();
  const toggle = jest.fn();
  const noop = jest.fn();

  render(<MindMapToolbar container={null} minZoom={10} focused canDrill={false}
    fullscreen={{ active: true, pending: false, error: '', toggle, isActive: () => true }}
    structure='right' branchLine='curved' onStructure={noop} onBranchLine={noop}
    onZoomOut={noop} onZoomIn={zoomIn} onReset={noop} onFit={noop}
    onCollapse={noop} onExpand={noop} onDrill={noop} onParent={noop} onShowAll={noop} />);

  expect(screen.getByRole('group', { name: 'ابزارهای نقشهٔ ذهنی' })).toBeTruthy();
  expect(screen.getByText(/^بزرگ‌نمایی فعلی: .*۱۲۵/u)).toBeTruthy();
  const drill = screen.getByRole('button', { name: 'باز کردن شاخهٔ گرهٔ انتخاب‌شده' });
  expect((drill as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'جا دادن نقشه در صفحه' }).getAttribute('aria-keyshortcuts')).toBe('F 0');
  fireEvent.click(screen.getByRole('button', { name: 'بزرگ‌نمایی' }));
  fireEvent.click(screen.getByRole('button', { name: 'خروج از تمام‌صفحه' }));
  expect(zoomIn).toHaveBeenCalledTimes(1);
  expect(toggle).toHaveBeenCalledTimes(1);
});

test('localizes mind map styles while preserving checked options and callback values', () => {
  const changeStructure = jest.fn();
  const changeLine = jest.fn();

  render(<MindMapStylePicker container={null} structure='right' branchLine='curved'
    onStructure={changeStructure} onBranchLine={changeLine} />);
  const trigger = screen.getByRole('button', { name: 'سبک نقشهٔ ذهنی' });

  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: 'سبک نقشهٔ ذهنی' });
  const structure = within(dialog).getByRole('group', { name: 'چیدمان' });
  const lines = within(dialog).getByRole('group', { name: 'خط شاخه' });

  expect(trigger.getAttribute('aria-controls')).toBe(dialog.id);
  expect(within(structure).getByRole('radio', { name: 'درخت رو به راست', checked: true })).toBeTruthy();
  expect(within(lines).getByRole('radio', { name: 'شاخه‌های منحنی', checked: true })).toBeTruthy();
  fireEvent.click(within(structure).getByRole('radio', { name: 'نقشهٔ ذهنی دوسویه' }));
  fireEvent.click(within(lines).getByRole('radio', { name: 'شاخه‌های گوشه‌گرد' }));
  expect(changeStructure).toHaveBeenCalledWith('balanced');
  expect(changeLine).toHaveBeenCalledWith('rounded');
});

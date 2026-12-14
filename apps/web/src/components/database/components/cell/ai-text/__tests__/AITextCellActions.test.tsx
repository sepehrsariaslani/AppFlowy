import { act, fireEvent, render, screen } from '@testing-library/react';

import { FieldType } from '@/application/database-yjs/database.type';
import { YjsDatabaseKey } from '@/application/types';
import RowPropertyCell from '@/components/database/components/database-row/RowPropertyCell';

import { AITextCell } from '../AITextCell';

const mockSummary = jest.fn();
const mockTranslate = jest.fn();
const mockUpdate = jest.fn();
const mockCopyText = jest.fn();
const mockToastSuccess = jest.fn();
const mockToastError = jest.fn();
let mockType = FieldType.Summary;
let mockHasSummary = true;
let mockHasTranslate = false;
let mockLanguage = 0;
let mockReadOnly = false;
const mockTargetField = {
  get: (key: string) => key === YjsDatabaseKey.type ? mockType : key === YjsDatabaseKey.name ? 'سلول خروجی AI' : undefined,
};
const mockSourceField = {
  get: (key: string) => key === YjsDatabaseKey.type ? FieldType.RichText : key === YjsDatabaseKey.name ? 'عنوان کار' : undefined,
};
const mockFields = new Map<string, { get: (key: string) => string | number | undefined }>([
  ['field-1', mockTargetField], ['field-source', mockSourceField],
]);
const mockCells = new Map<string, Map<string, string>>();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { value?: string }) => key === 'grid.aiCellMatchingSourcesCount' ? `${key}:${values?.value}` : key,
  }),
}));
jest.mock('@/utils/copy', () => ({ copyTextToClipboard: (text: string) => mockCopyText(text) }));
jest.mock('sonner', () => ({
  toast: {
    success: (message: string) => mockToastSuccess(message),
    error: (message: string) => mockToastError(message),
  },
}));
jest.mock('@/application/database-yjs', () => ({
  ...jest.requireActual('@/application/database-yjs/database.type'),
  useFieldSelector: () => ({ field: mockTargetField, clock: 0 }),
  useDatabase: () => ({ get: () => mockFields }),
  useCellSelector: () => undefined,
  useReadOnly: () => mockReadOnly,
  useRowData: () => ({ get: () => mockCells }),
  useDatabaseContext: () => ({
    generateAISummaryForRow: mockHasSummary ? mockSummary : undefined,
    generateAITranslateForRow: mockHasTranslate ? mockTranslate : undefined,
  }),
}));
jest.mock('src/components/database/components/cell/Cell', () => ({
  __esModule: true,
  default: (props: React.ComponentProps<typeof AITextCell>) => {
    const { AITextCell: ActualAITextCell } = jest.requireActual<typeof import('../AITextCell')>('../AITextCell');

    return <ActualAITextCell {...props} />;
  },
}));
jest.mock('@/components/database/components/database-row/checklist/ChecklistCell', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/database/components/database-row/file-media/FileMediaCell', () => ({ __esModule: true, default: () => null }));
jest.mock('@/application/database-yjs/cell.parse', () => ({
  getCellDataText: (cell: Map<string, string>) => cell.get(YjsDatabaseKey.data) ?? '',
}));
jest.mock('@/application/database-yjs/dispatch', () => ({ useUpdateCellDispatch: () => mockUpdate }));
jest.mock('@/application/database-yjs/fields/ai-translate', () => ({
  languageTexts: [{ value: 0, label: 'English' }, { value: 1, label: 'French' }],
  parseAITranslateTypeOption: () => ({ language: mockLanguage }),
}));
jest.mock('@/components/app/app.hooks', () => ({ useAIEnabled: () => true }));
jest.mock('@/components/main/app.hooks', () => ({ useCurrentUser: () => ({}) }));
jest.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
}));

const cell = (isHovering: boolean, readOnly = false) => (
  <AITextCell rowId='row-1' fieldId='field-1' wrap={false} isHovering={isHovering} readOnly={readOnly} />
);
const generate = () => screen.getByRole('button', { name: 'tooltip.aiGenerate' }) as HTMLButtonElement;

beforeEach(() => {
  jest.clearAllMocks();
  mockSummary.mockReset();
  mockTranslate.mockReset();
  mockUpdate.mockResolvedValue('written');
  mockType = FieldType.Summary;
  mockHasSummary = true;
  mockHasTranslate = false;
  mockLanguage = 0;
  mockReadOnly = false;
  mockCells.clear();
  mockCells.set('field-source', new Map<string, string>([[YjsDatabaseKey.data, 'کار واقعی']]));
  mockFields.clear();
  mockFields.set('field-1', mockTargetField);
  mockFields.set('field-source', mockSourceField);
});

it('opens row-page input review from keyboard focus without hovering or generating', () => {
  const page = <RowPropertyCell rowId='row-1' fieldId='field-1' />;
  const { rerender } = render(page);
  const property = screen.getByRole('group', { name: 'سلول خروجی AI' });

  expect(property.tabIndex).toBe(0);
  expect(screen.queryByRole('button', { name: 'grid.aiCellReviewSources' })).toBeNull();
  act(() => property.focus());
  const review = screen.getByRole('button', { name: 'grid.aiCellReviewSources' });

  act(() => review.focus());
  expect(document.activeElement).toBe(review);
  fireEvent.click(review);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();

  mockReadOnly = true;
  rerender(<RowPropertyCell rowId='row-1' fieldId='field-1' />);
  expect(screen.queryByRole('group', { name: 'سلول خروجی AI' })).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('reviews only effective input names without sending or saving, even after hover ends', async () => {
  const view = render(cell(true));

  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByText('عنوان کار')).toBeTruthy();
  expect(screen.queryByText('سلول خروجی AI')).toBeNull();
  expect(screen.queryByText('کار واقعی')).toBeNull();
  view.rerender(cell(false));
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'button.close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockTranslate).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
});

it.each([FieldType.Summary, FieldType.Translate])('sends only explicitly selected input fields for type %s', async (type) => {
  mockType = type;
  mockHasTranslate = true;
  mockFields.set('excluded', {
    get: (key) => key === YjsDatabaseKey.type ? FieldType.RichText : key === YjsDatabaseKey.name ? 'ستون دیگر' : undefined,
  });
  mockCells.set('excluded', new Map([[YjsDatabaseKey.data, 'مقدار انتخاب‌نشده']]));
  mockSummary.mockResolvedValueOnce('نتیجه');
  mockTranslate.mockResolvedValueOnce('نتیجه');
  if (type === FieldType.Summary) {
    mockCells.set('field-1', new Map([[YjsDatabaseKey.data, 'مقدار قبلی مقصد']]));
  }
  render(cell(true));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  const submit = screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' }) as HTMLButtonElement;
  const clear = screen.getByRole('button', { name: 'grid.aiCellClearSources' });
  const selectAll = screen.getByRole('button', { name: 'grid.aiCellSelectAllSources' });

  clear.focus();
  fireEvent.click(clear);
  expect(clear.getAttribute('aria-disabled')).toBe('true');
  expect(document.activeElement).toBe(clear);
  expect(submit.disabled).toBe(true);
  expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((input) => !input.checked)).toBe(true);
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockTranslate).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
  fireEvent.click(selectAll);
  expect(clear.getAttribute('aria-disabled')).toBeNull();
  expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((input) => input.checked)).toBe(true);
  expect(screen.getByText('grid.aiCellSelectedSourceCount')).toBeTruthy();
  const search = screen.getByRole<HTMLInputElement>('searchbox', { name: 'grid.aiCellSearchSources' });

  fireEvent.change(search, { target: { value: 'ستون ديگر' } });
  expect(screen.queryByRole('checkbox', { name: 'عنوان کار' })).toBeNull();
  const stats = screen.getByRole('status');

  expect(stats.textContent).toContain('grid.aiCellMatchingSourcesCount:1');
  expect(screen.getByText('grid.aiCellSelectedOutsideSearch')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellSelectOnlyMatchingSources' }));
  expect(screen.queryByText('grid.aiCellSelectedOutsideSearch')).toBeNull();
  fireEvent.change(search, { target: { value: 'بدون تطابق' } });
  const selectMatching = screen.getByRole('button', { name: 'grid.aiCellSelectOnlyMatchingSources' });

  selectMatching.focus();
  expect(selectMatching.getAttribute('aria-disabled')).toBe('true');
  expect(stats.textContent).toContain('grid.aiCellNoSourceMatches');
  fireEvent.click(selectMatching);
  expect(document.activeElement).toBe(selectMatching);
  expect(screen.getByText('grid.aiCellSelectedOutsideSearch')).toBeTruthy();
  fireEvent.change(search, { target: { value: 'ستون ديگر' } });
  search.focus();
  fireEvent.keyDown(search, { key: 'Escape', isComposing: true });
  expect(search.value).toBe('ستون ديگر');
  fireEvent.keyDown(search, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(search.value).toBe('');
  expect(document.activeElement).toBe(search);
  expect((screen.getByRole<HTMLInputElement>('checkbox', { name: 'عنوان کار' })).checked).toBe(false);
  fireEvent.change(search, { target: { value: 'عنوان کار' } });
  const clearSearch = screen.getByRole('button', { name: 'grid.aiCellClearSourceSearch' });

  clearSearch.focus();
  fireEvent.click(clearSearch);
  expect(search.value).toBe('');
  expect(document.activeElement).toBe(search);
  expect(screen.queryByRole('button', { name: 'grid.aiCellClearSourceSearch' })).toBeNull();
  expect(stats.textContent).not.toContain('grid.aiCellMatchingSourcesCount');
  expect(stats.textContent).not.toContain('grid.aiCellNoSourceMatches');
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'ستون دیگر' }).checked).toBe(true);
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'عنوان کار' }).checked).toBe(false);
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockTranslate).not.toHaveBeenCalled();

  fireEvent.click(selectAll);
  fireEvent.click(screen.getByRole('checkbox', { name: 'ستون دیگر' }));

  fireEvent.click(screen.getByRole('checkbox', { name: 'عنوان کار' }));
  expect(submit.disabled).toBe(true);
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockTranslate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'عنوان کار' }));
  await act(async () => { fireEvent.click(submit); });

  if (type === FieldType.Summary) {
    expect(mockSummary).toHaveBeenCalledWith({ Content: { 'عنوان کار': 'کار واقعی' } });
  } else {
    expect(mockTranslate).toHaveBeenCalledWith({
      cells: [{ title: 'عنوان کار', content: 'کار واقعی' }], language: 'English', include_header: false,
    });
  }
  expect(mockSummary.mock.calls.length + mockTranslate.mock.calls.length).toBe(1);
  expect(screen.getByText('نتیجه')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'grid.aiCellPreviewSuggestedValue' })).toBeTruthy();
  expect(screen.getByText(type === FieldType.Summary ? 'مقدار قبلی مقصد' : 'grid.aiCellPreviewEmptyValue')).toBeTruthy();
  expect(JSON.stringify([...mockSummary.mock.calls, ...mockTranslate.mock.calls])).not.toContain('مقدار قبلی مقصد');
  expect(mockUpdate).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellApplyResult' })); });
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('copies only the proposed text without applying it or making a second request', async () => {
  mockCells.set('field-1', new Map([[YjsDatabaseKey.data, 'مقدار قبلی مقصد']]));
  mockSummary.mockResolvedValueOnce('فقط متن پیشنهادی');
  mockCopyText.mockResolvedValueOnce(undefined);
  render(cell(true));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' })); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellCopyPreview' })); });

  expect(mockCopyText).toHaveBeenCalledTimes(1);
  expect(mockCopyText).toHaveBeenCalledWith('فقط متن پیشنهادی');
  expect(mockToastSuccess).toHaveBeenCalledWith('grid.aiCellPreviewCopied');
  expect(mockSummary).toHaveBeenCalledTimes(1);
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it.each(['source', 'destination'])('does not start a write if %s changed while a draft was visible', async (changed) => {
  const destination = new Map<string, string>([[YjsDatabaseKey.data, 'مقدار قبلی']]);
  mockCells.set('field-1', destination);
  mockSummary.mockResolvedValueOnce('پیشنهاد');
  render(cell(true));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' })); });

  (changed === 'source' ? mockCells.get('field-source') : destination)?.set(YjsDatabaseKey.data, 'مقدار تازه');
  const apply = screen.getByRole('button', { name: 'grid.aiCellApplyResult' });

  apply.focus();
  await act(async () => { fireEvent.click(apply); });
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'grid.aiCellReviewSources' }));
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(mockSummary).toHaveBeenCalledTimes(1);
  expect(mockToastError).toHaveBeenCalledWith('grid.aiCellChangedBeforeResult');
  expect(screen.queryByRole('button', { name: 'grid.aiCellApplyResult' })).toBeNull();
});

it.each([false, true])('focuses the result heading only if the user did not move to Cancel (%s)', async (moved) => {
  let resolve: (value: string) => void = () => undefined;
  mockSummary.mockReturnValueOnce(new Promise<string>((done) => { resolve = done; }));
  render(cell(true));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  const submit = screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' });

  submit.focus();
  fireEvent.click(submit);
  const cancel = screen.getByRole('button', { name: 'button.cancel' });
  if (moved) cancel.focus();
  await act(async () => { resolve('پیشنهاد تازه'); });

  expect(document.activeElement).toBe(moved ? cancel : screen.getByRole('heading', { name: 'grid.aiCellPreviewResult' }));
  expect(mockUpdate).not.toHaveBeenCalled();
});

it('returns from preview to the existing selection without sending or saving again', async () => {
  mockFields.set('alternate', {
    get: (key) => key === YjsDatabaseKey.type ? FieldType.RichText : key === YjsDatabaseKey.name ? 'ستون دیگر' : undefined,
  });
  mockCells.set('alternate', new Map([[YjsDatabaseKey.data, 'محتوای ستون دیگر']]));
  mockSummary.mockResolvedValueOnce('پیشنهاد اول').mockResolvedValueOnce('پیشنهاد دوم');
  render(cell(true));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  const generateDraft = () => screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' });

  fireEvent.click(screen.getByRole('checkbox', { name: 'ستون دیگر' }));
  await act(async () => { fireEvent.click(generateDraft()); });
  expect(screen.getByText('پیشنهاد اول')).toBeTruthy();
  const firstSources = screen.getByText('grid.aiCellPreviewSourceFields').closest('details');

  expect(firstSources?.querySelector('li bdi')?.textContent).toBe('عنوان کار');
  expect(firstSources?.querySelectorAll('li')).toHaveLength(1);
  expect(firstSources?.textContent).not.toContain('ستون دیگر');
  expect(firstSources?.textContent).not.toContain('کار واقعی');
  const back = screen.getByRole('button', { name: 'grid.aiCellReturnToSources' });

  back.focus();
  fireEvent.click(back);
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'grid.aiCellReviewSources' }));
  expect(screen.queryByText('پیشنهاد اول')).toBeNull();
  expect(screen.queryByRole('button', { name: 'grid.aiCellApplyResult' })).toBeNull();
  expect((screen.getByRole('checkbox', { name: 'ستون دیگر' }) as HTMLInputElement).checked).toBe(false);
  expect(mockSummary).toHaveBeenCalledTimes(1);
  expect(mockUpdate).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('checkbox', { name: 'عنوان کار' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'ستون دیگر' }));
  await act(async () => { fireEvent.click(generateDraft()); });
  expect(mockSummary).toHaveBeenLastCalledWith({ Content: { 'ستون دیگر': 'محتوای ستون دیگر' } });
  expect(screen.getByText('پیشنهاد دوم')).toBeTruthy();
  const secondSources = screen.getByText('grid.aiCellPreviewSourceFields').closest('details');

  expect(secondSources?.querySelector('li bdi')?.textContent).toBe('ستون دیگر');
  expect(secondSources?.querySelectorAll('li')).toHaveLength(1);
  expect(secondSources?.textContent).not.toContain('عنوان کار');
  expect(secondSources?.textContent).not.toContain('محتوای ستون دیگر');
  expect(mockSummary).toHaveBeenCalledTimes(2);
  expect(mockUpdate).not.toHaveBeenCalled();
});

it('discards a late draft after closing the review without writing the cell', async () => {
  let finish!: (value: string) => void;

  mockSummary.mockReturnValueOnce(new Promise<string>((resolve) => { finish = resolve; }));
  render(cell(true));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' }));
  fireEvent.click(screen.getByRole('button', { name: 'button.cancel' }));
  await act(async () => finish('نتیجهٔ دیررس'));

  expect(mockSummary).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(mockUpdate).not.toHaveBeenCalled();
});

it('ignores a late failure after closing the review and restores the generate control', async () => {
  let fail!: (reason: Error) => void;

  mockSummary.mockReturnValueOnce(new Promise<string>((_, reject) => { fail = reject; }));
  render(cell(true));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' }));
  fireEvent.click(screen.getByRole('button', { name: 'button.cancel' }));
  await act(async () => fail(new Error('late test failure')));

  expect(mockSummary).toHaveBeenCalledTimes(1);
  expect(mockToastError).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(generate().disabled).toBe(false);
});

it('does not submit if a selected column is renamed after review', async () => {
  render(cell(true));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  mockFields.set('field-source', {
    get: (key) => key === YjsDatabaseKey.type ? FieldType.RichText : key === YjsDatabaseKey.name ? 'عنوان جدید' : undefined,
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' }));
  });
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(mockToastError).toHaveBeenCalledWith('grid.aiCellReviewSourcesChanged');
});

it('does not send a second request if the pending actions disappear and reappear on hover', async () => {
  let finish!: (value: string) => void;

  mockSummary.mockReturnValueOnce(new Promise<string>((resolve) => { finish = resolve; }));
  const view = render(cell(true));

  fireEvent.click(generate());
  view.rerender(cell(false));
  expect(screen.queryByRole('button', { name: 'tooltip.aiGenerate' })).toBeNull();
  view.rerender(cell(true));
  expect(generate().disabled).toBe(true);
  expect(generate().getAttribute('aria-busy')).toBe('true');
  fireEvent.click(generate());
  expect(mockSummary).toHaveBeenCalledTimes(1);
  expect(mockUpdate).not.toHaveBeenCalled();

  await act(async () => finish('آزمایشی'));
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  expect(mockUpdate).toHaveBeenCalledWith('آزمایشی', undefined, { policy: 'skip', shouldWrite: expect.any(Function) });
  expect(mockUpdate.mock.calls[0][2].shouldWrite(undefined)).toBe(true);
  expect(generate().disabled).toBe(false);
});

it('only offers generation for a supported field with its own callback and in editable mode', () => {
  mockHasSummary = false;
  mockHasTranslate = true;
  const view = render(cell(true));

  expect(screen.queryByRole('button', { name: 'tooltip.aiGenerate' })).toBeNull();
  mockType = FieldType.Number;
  view.rerender(cell(true));
  expect(screen.queryByRole('button', { name: 'tooltip.aiGenerate' })).toBeNull();
  mockType = FieldType.Translate;
  view.rerender(cell(true, true));
  expect(screen.queryByRole('button', { name: 'tooltip.aiGenerate' })).toBeNull();
  view.rerender(cell(true));
  expect(generate().disabled).toBe(false);
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockTranslate).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
});

it('copies only the existing cell text and waits for clipboard success or rejection', async () => {
  let finish!: () => void;

  mockCopyText.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
  const view = render(cell(true));
  const copy = () => screen.getByRole('button', { name: 'settings.menu.clickToCopy' });

  expect(screen.queryByRole('button', { name: 'settings.menu.clickToCopy' })).toBeNull();
  view.rerender(
    <AITextCell rowId='row-1' fieldId='field-1' wrap={false} isHovering
      cell={{ fieldType: FieldType.Summary, data: 'متنِ نمایش‌داده‌شده', createdAt: 0, lastModified: 0 }} />
  );
  fireEvent.click(copy());
  expect(mockCopyText).toHaveBeenCalledWith('متنِ نمایش‌داده‌شده');
  expect(mockToastSuccess).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(mockToastSuccess).toHaveBeenCalledWith('grid.url.copiedNotification');

  mockCopyText.mockRejectedValueOnce(new Error('clipboard denied'));
  await act(async () => { fireEvent.click(copy()); });
  expect(mockToastError).toHaveBeenCalledWith('grid.aiCellCopyFailed');
  expect(mockToastSuccess).toHaveBeenCalledTimes(1);
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockTranslate).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
});

it.each([FieldType.Summary, FieldType.Translate])('does not replace a cell edited while waiting for field type %s', async (type) => {
  mockType = type;
  mockHasTranslate = true;
  const destination = new Map<string, string>([[YjsDatabaseKey.data, 'مقدار قبلی'], [YjsDatabaseKey.last_modified, '100']]);
  mockCells.set('field-1', destination);
  mockUpdate.mockImplementationOnce((value, _unused, options) => {
    const current = mockCells.get('field-1');
    if (!options.shouldWrite(current)) return Promise.resolve('cancelled');
    current?.set(YjsDatabaseKey.data, value);
    return Promise.resolve('written');
  });
  let finish!: (value: string) => void;

  (type === FieldType.Summary ? mockSummary : mockTranslate)
    .mockReturnValueOnce(new Promise<string>((resolve) => { finish = resolve; }));
  render(cell(true));
  fireEvent.click(generate());
  destination.set(YjsDatabaseKey.data, 'ویرایش تازه');
  await act(async () => finish('پاسخ دیررس'));

  expect(destination.get(YjsDatabaseKey.data)).toBe('ویرایش تازه');
  expect(mockToastError).toHaveBeenCalledWith('grid.aiCellChangedBeforeResult');
  expect(generate().disabled).toBe(false);
});

it.each([FieldType.Summary, FieldType.Translate])('does not save a result after the submitted source changes, for field type %s', async (type) => {
  mockType = type;
  mockHasTranslate = true;
  const destination = new Map<string, string>([[YjsDatabaseKey.data, 'مقدار قبلی']]);
  mockCells.set('field-1', destination);
  mockUpdate.mockImplementationOnce((value, _unused, options) => {
    if (!options.shouldWrite(destination)) return Promise.resolve('cancelled');
    destination.set(YjsDatabaseKey.data, value);
    return Promise.resolve('written');
  });
  let finish!: (value: string) => void;

  (type === FieldType.Summary ? mockSummary : mockTranslate)
    .mockReturnValueOnce(new Promise<string>((resolve) => { finish = resolve; }));
  render(cell(true));
  fireEvent.click(generate());
  mockCells.get('field-source')?.set(YjsDatabaseKey.data, 'ورودی تازه');
  await act(async () => finish('پاسخ با ورودی قدیمی'));

  expect(destination.get(YjsDatabaseKey.data)).toBe('مقدار قبلی');
  expect(mockToastError).toHaveBeenLastCalledWith('grid.aiCellChangedBeforeResult');
  expect(generate().disabled).toBe(false);
  expect(mockSummary.mock.calls.length + mockTranslate.mock.calls.length).toBe(1);
});

it.each([FieldType.Summary, FieldType.Translate])('does not send an empty row for field type %s', async (type) => {
  mockType = type;
  mockHasTranslate = true;
  mockCells.get('field-source')?.set(YjsDatabaseKey.data, '  ');
  render(cell(true));

  await act(async () => { fireEvent.click(generate()); });

  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockTranslate).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(mockToastError).toHaveBeenCalledWith('grid.aiCellNoSourceText');
  expect(generate().disabled).toBe(false);
});

it('reports failed generation and blank replies without saving or showing provider details', async () => {
  render(cell(true));
  mockSummary.mockRejectedValueOnce(new Error('Synthetic provider diagnostic'));
  await act(async () => { fireEvent.click(generate()); });
  expect(mockToastError).toHaveBeenLastCalledWith('grid.aiCellGenerationFailed');
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(generate().disabled).toBe(false);

  mockSummary.mockResolvedValueOnce('  ');
  await act(async () => { fireEvent.click(generate()); });
  expect(mockToastError).toHaveBeenLastCalledWith('grid.aiCellNoGeneratedText');
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(generate().disabled).toBe(false);
  expect(mockSummary).toHaveBeenCalledTimes(2);
});

it('tells the user when a generated result was not written', async () => {
  mockSummary.mockResolvedValueOnce('پاسخ آزمایشی');
  mockUpdate.mockResolvedValueOnce(undefined);
  render(cell(true));

  await act(async () => { fireEvent.click(generate()); });
  expect(mockToastError).toHaveBeenLastCalledWith('grid.aiCellResultNotSaved');
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  expect(generate().disabled).toBe(false);
});

it.each([FieldType.Summary, FieldType.Translate])('omits empty and AI output field names from generation type %s', async (type) => {
  mockType = type;
  mockHasTranslate = true;
  mockFields.set('field-empty', {
    get: (key) => key === YjsDatabaseKey.type ? FieldType.RichText : key === YjsDatabaseKey.name ? 'ستون خالی' : undefined,
  });
  mockCells.set('field-empty', new Map<string, string>([[YjsDatabaseKey.data, '  ']]));
  mockCells.set('field-1', new Map<string, string>([[YjsDatabaseKey.data, 'خروجی قدیمی']]));
  mockSummary.mockResolvedValueOnce('نتیجه');
  mockTranslate.mockResolvedValueOnce('نتیجه');
  render(cell(true));

  await act(async () => { fireEvent.click(generate()); });
  if (type === FieldType.Summary) {
    expect(mockSummary).toHaveBeenCalledWith({ Content: { 'عنوان کار': 'کار واقعی' } });
  } else {
    expect(mockTranslate).toHaveBeenCalledWith({
      cells: [{ title: 'عنوان کار', content: 'کار واقعی' }], language: 'English', include_header: false,
    });
  }
});

it('does not send an earlier value masked by an empty duplicate name', async () => {
  mockFields.set('duplicate', mockSourceField);
  render(cell(true));

  await act(async () => { fireEvent.click(generate()); });
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(mockToastError).toHaveBeenCalledWith('grid.aiCellNoSourceText');
});

it.each(['direct-pending', 'preview-pending', 'preview-before-apply'])(
  'discards a translation when the target language changes: %s',
  async (stage) => {
    mockType = FieldType.Translate;
    mockHasTranslate = true;
    let finish!: (value: string) => void;

    mockTranslate.mockReturnValueOnce(new Promise<string>((resolve) => { finish = resolve; }));
    render(cell(true));
    if (stage === 'direct-pending') {
      fireEvent.click(generate());
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
      fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' }));
    }

    expect(mockTranslate).toHaveBeenCalledWith(expect.objectContaining({ language: 'English' }));
    if (stage === 'preview-before-apply') {
      await act(async () => finish('Old translation'));
      mockLanguage = 1;
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellApplyResult' }));
      });
    } else {
      mockLanguage = 1;
      await act(async () => finish('Old translation'));
    }

    expect(screen.queryByText('Old translation')).toBeNull();
    expect(mockTranslate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockToastError).toHaveBeenCalledWith('grid.aiCellTranslateLanguageChanged');
  }
);

it('shows the reviewed translation language and refuses a different language before sending', async () => {
  mockType = FieldType.Translate;
  mockHasTranslate = true;
  render(cell(true));

  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  expect(screen.getByText('grid.aiCellTargetLanguages.english')).toBeTruthy();
  mockLanguage = 1;
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellGenerateFromSelection' })); });

  expect(mockTranslate).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(mockToastError).toHaveBeenCalledWith('grid.aiCellReviewLanguageChanged');
  fireEvent.click(screen.getByRole('button', { name: 'button.cancel' }));
  fireEvent.click(screen.getByRole('button', { name: 'grid.aiCellReviewSources' }));
  expect(screen.getByText('grid.aiCellTargetLanguages.french')).toBeTruthy();
});

it.each(['hover', 'row', 'readonly', 'unmount'] as const)('scopes delayed cell copy to its original cell: %s', async (change) => {
  let finish!: () => void;

  mockCopyText.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
  const withText = (rowId: string, isHovering: boolean, readOnly = false) => (
    <AITextCell rowId={rowId} fieldId='field-1' wrap={false} isHovering={isHovering} readOnly={readOnly}
      cell={{ fieldType: FieldType.Summary, data: 'متن آزمون', createdAt: 0, lastModified: 0 }} />
  );
  const view = render(withText('row-1', true));

  fireEvent.click(screen.getByRole('button', { name: 'settings.menu.clickToCopy' }));
  expect(mockCopyText).toHaveBeenCalledWith('متن آزمون');
  if (change === 'unmount') view.unmount();
  else view.rerender(withText(change === 'row' ? 'row-2' : 'row-1', change !== 'hover', change === 'readonly'));
  await act(async () => finish());

  expect(mockToastSuccess).toHaveBeenCalledTimes(change === 'hover' ? 1 : 0);
  expect(mockToastError).not.toHaveBeenCalled();
  expect(mockSummary).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
});

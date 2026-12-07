import { act, fireEvent, render, screen } from '@testing-library/react';

import { FieldType } from '@/application/database-yjs/database.type';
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

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/utils/copy', () => ({ copyTextToClipboard: (text: string) => mockCopyText(text) }));
jest.mock('sonner', () => ({
  toast: {
    success: (message: string) => mockToastSuccess(message),
    error: (message: string) => mockToastError(message),
  },
}));
jest.mock('@/application/database-yjs', () => ({
  ...jest.requireActual('@/application/database-yjs/database.type'),
  useFieldSelector: () => ({ field: { get: () => mockType }, clock: 0 }),
  useDatabase: () => ({ get: () => new Map() }),
  useRowData: () => ({ get: () => new Map() }),
  useDatabaseContext: () => ({
    generateAISummaryForRow: mockHasSummary ? mockSummary : undefined,
    generateAITranslateForRow: mockHasTranslate ? mockTranslate : undefined,
  }),
}));
jest.mock('@/application/database-yjs/cell.parse', () => ({ getCellDataText: jest.fn() }));
jest.mock('@/application/database-yjs/dispatch', () => ({ useUpdateCellDispatch: () => mockUpdate }));
jest.mock('@/application/database-yjs/fields/ai-translate', () => ({
  languageTexts: [{ value: 0, label: 'English' }],
  parseAITranslateTypeOption: () => ({ language: 0 }),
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
  mockType = FieldType.Summary;
  mockHasSummary = true;
  mockHasTranslate = false;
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
  expect(mockUpdate).toHaveBeenCalledWith('آزمایشی', undefined, { policy: 'skip' });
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

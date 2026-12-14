import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import * as ts from 'typescript';

import { RollupCell as RollupCellType } from '@/application/database-yjs/cell.type';
import { CalculationType, FieldType, RollupDisplayMode } from '@/application/database-yjs/database.type';
import { RollupShowAsType } from '@/application/database-yjs/fields/rollup/rollup.type';
import { RollupCell } from '@/components/database/components/cell/rollup/RollupCell';

let mockLanguage = 'en';
jest.mock('react-i18next', () => {
  const i18n = jest.requireActual('i18next').createInstance();

  i18n.init({
    lng: 'en', initImmediate: false,
    resources: {
      en: { translation: jest.requireActual('@/@types/translations/en.json') },
      fa: { translation: jest.requireActual('@/@types/translations/fa.json') },
    },
  });
  return { useTranslation: () => ({ t: i18n.getFixedT(mockLanguage), i18n: { language: mockLanguage } }) };
});

const mockNavigateToRow = jest.fn();
const mockDatabaseContext = {
  databasePageId: 'current-view',
  navigateToRow: mockNavigateToRow,
};

jest.mock('@/application/database-yjs/context', () => ({
  ...jest.requireActual('@/application/database-yjs/context'),
  useDatabaseContextOptional: () => mockDatabaseContext,
}));

function createCell(overrides: Partial<RollupCellType> = {}): RollupCellType {
  return {
    createdAt: 0,
    lastModified: 0,
    fieldType: FieldType.Rollup,
    data: 'EPC-013, EPC-014',
    ...overrides,
  };
}

describe('RollupCell list navigation', () => {
  beforeEach(() => {
    mockNavigateToRow.mockClear();
    mockLanguage = 'en';
  });

  it('opens each structured rollup item in its related database', () => {
    const onCellClick = jest.fn();
    const cell = createCell({
      list: ['EPC-013', 'EPC-014'],
      listItems: [
        { label: 'EPC-013', rowId: 'epic-row-13', viewId: 'epics-view' },
        { label: 'EPC-014', rowId: 'epic-row-14', viewId: 'epics-view' },
      ],
    });

    render(
      <div onClick={onCellClick}>
        <RollupCell cell={cell} rowId={'project-row'} fieldId={'epics-rollup'} wrap={false} />
      </div>
    );

    fireEvent.click(screen.getByRole('button', { name: 'EPC-013' }));
    fireEvent.click(screen.getByRole('button', { name: 'EPC-014' }));

    const firstItem = screen.getByRole('button', { name: 'EPC-013' });

    expect(firstItem.className).not.toContain('underline');
    expect(firstItem.className).toContain('bg-fill-secondary');
    expect(mockNavigateToRow).toHaveBeenNthCalledWith(1, 'epic-row-13', 'epics-view');
    expect(mockNavigateToRow).toHaveBeenNthCalledWith(2, 'epic-row-14', 'epics-view');
    expect(onCellClick).not.toHaveBeenCalled();
  });

  it('shows a numeric error instead of a blank placeholder for invalid related values', () => {
    render(
      <RollupCell
        cell={createCell({ data: '', errorCode: 'invalid-number' })}
        rowId='project-row'
        fieldId='budget-rollup'
        placeholder='No value'
        wrap={false}
      />
    );

    expect(screen.getByTestId('rollup-invalid-number').textContent).toContain('Invalid number');
    expect(screen.queryByText('No value')).toBeNull();
  });

  it('keeps legacy text-only list values readable without making them false links', () => {
    render(
      <RollupCell
        cell={createCell({ list: ['EPC-013', 'EPC-014'] })}
        rowId={'project-row'}
        fieldId={'epics-rollup'}
        wrap={false}
      />
    );

    expect(screen.getByText('EPC-013')).toBeTruthy();
    expect(screen.getByText('EPC-014')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it.each(['0', '40'])('keeps calculated value %s visible without a bar or ring setting', (data) => {
    render(
      <RollupCell
        cell={createCell({
          data,
          rawNumeric: Number(data),
          calculationType: CalculationType.Sum,
          showAs: RollupDisplayMode.Calculated,
        })}
        rowId='row'
        fieldId='rollup'
        placeholder='No value'
        wrap={false}
      />
    );

    expect(screen.getByText(data)).toBeTruthy();
    expect(screen.queryByText('No value')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('renders the Desktop bar visualization using the configured divisor', () => {
    render(
      <RollupCell
        cell={createCell({
          data: '40',
          rawNumeric: 40,
          targetFieldType: FieldType.Number,
          calculationType: CalculationType.Sum,
          showAs: RollupDisplayMode.Calculated,
          visualization: { type: RollupShowAsType.Bar, color: 'fill-default', divisor: 80, showNumber: false },
        })}
        rowId={'project-row'}
        fieldId={'budget-rollup'}
        wrap={false}
      />
    );

    const bar = screen.getByTestId('rollup-bar-visualization');

    expect(bar.textContent).toBe('');
    expect(screen.getByRole('progressbar', { name: '40' })).toBe(bar);
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(bar.getAttribute('aria-valuetext')).toBe('40');
    expect(bar.querySelector<HTMLElement>('[style]')?.style.width).toBe('50%');
  });

  it('renders a ring with its number when Show number is enabled', () => {
    render(
      <RollupCell
        cell={createCell({
          data: '25',
          rawNumeric: 25,
          targetFieldType: FieldType.Number,
          calculationType: CalculationType.Sum,
          showAs: RollupDisplayMode.Calculated,
          visualization: { type: RollupShowAsType.Ring, color: 'text-color-2', divisor: 100, showNumber: true },
        })}
        rowId={'project-row'}
        fieldId={'budget-rollup'}
        wrap={false}
      />
    );

    expect(screen.getByTestId('rollup-ring-visualization').textContent).toBe('25');
    expect(screen.getByRole('img', { name: 'Value: 25; 25% of scale' })).toBeTruthy();
  });

  it('announces the exact rollup value separately from the normalized ring ratio in Persian', () => {
    mockLanguage = 'fa';
    render(
      <RollupCell
        cell={createCell({
          data: '۴۰',
          rawNumeric: 40,
          calculationType: CalculationType.Sum,
          showAs: RollupDisplayMode.Calculated,
          visualization: { type: RollupShowAsType.Ring, color: 'fill-default', divisor: 80, showNumber: false },
        })}
        rowId='row'
        fieldId='rollup'
        wrap={false}
      />
    );

    const ring = screen.getByRole('img', { name: 'مقدار: ۴۰؛ ۵۰٪ از مقیاس' });

    expect(ring).toBeTruthy();
    expect(screen.getByTestId('rollup-ring-visualization').textContent).toBe('');
  });

  it.each([FieldType.DateTime, FieldType.Person, FieldType.RichText])(
    'visualizes numeric Count results from source type %s',
    (targetFieldType) => {
      render(
        <RollupCell
          cell={createCell({
            data: '2',
            rawNumeric: 2,
            targetFieldType,
            calculationType: CalculationType.Count,
            showAs: RollupDisplayMode.Calculated,
            visualization: { type: RollupShowAsType.Bar, color: 'fill-default', divisor: 4, showNumber: true },
          })}
          rowId='row'
          fieldId='rollup'
          wrap={false}
        />
      );
      expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50');
    }
  );

  it('keeps calculated date results textual even when imported visualization settings exist', () => {
    render(
      <RollupCell
        cell={createCell({
          data: '2 days',
          targetFieldType: FieldType.DateTime,
          calculationType: CalculationType.DateRange,
          showAs: RollupDisplayMode.Calculated,
          visualization: { type: RollupShowAsType.Bar, color: 'fill-default', divisor: 4, showNumber: true },
        })}
        rowId='row'
        fieldId='rollup'
        wrap={false}
      />
    );
    expect(screen.getByText('2 days')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});

describe('Rollup property picker compilation', () => {
  it('parses the actual TSX menu, including search and empty-state branches', () => {
    const fileName = require.resolve('@/components/database/components/property/rollup/RollupPropertyMenuContent');
    const { diagnostics = [] } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
      fileName,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX },
      reportDiagnostics: true,
    });

    expect(diagnostics.filter(({ category }) => category === ts.DiagnosticCategory.Error)
      .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'))).toEqual([]);
  });
});

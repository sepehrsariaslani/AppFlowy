import { fireEvent, render, screen } from '@testing-library/react';

import DatabasePrintTemplatesDialog from '@/components/database/print/DatabasePrintTemplatesDialog';

jest.mock('@/application/database-yjs', () => ({
  useDatabaseContext: () => ({ workspaceId: 'workspace', databasePageId: 'database' }),
  useDatabase: () => undefined,
  usePropertiesSelector: () => ({ properties: [] }),
}));

jest.mock('@/components/main/app.hooks', () => ({
  useCurrentUserOptional: () => ({ uid: 'user' }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('DatabasePrintTemplatesDialog editor layout', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('uses the full viewport and gives the designer all remaining height', () => {
    render(<DatabasePrintTemplatesDialog open onOpenChange={jest.fn()} />);

    expect(screen.getByText('databasePrint.settingsTitle')).toBeTruthy();
    expect(screen.getByTestId('database-print-templates-dialog').className).toContain('sm:max-w-[900px]');

    fireEvent.click(screen.getByTestId('database-print-template-create'));

    const dialog = screen.getByTestId('database-print-templates-dialog');
    const designer = screen.getByTestId('database-print-designer-frame');

    expect(dialog.className).toContain('inset-0');
    expect(dialog.className).toContain('h-auto');
    expect(dialog.className).toContain('w-auto');
    expect(dialog.className).toContain('!max-h-none');
    expect(dialog.className).toContain('sm:max-w-none');
    expect(dialog.className).not.toContain('sm:max-w-lg');
    expect(designer.className).toContain('min-h-0');
    expect(designer.className).not.toContain('min-h-[420px]');
  });
});

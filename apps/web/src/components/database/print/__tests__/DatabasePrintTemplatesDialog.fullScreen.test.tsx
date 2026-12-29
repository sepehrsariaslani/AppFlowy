import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import DatabasePrintTemplatesDialog from '@/components/database/print/DatabasePrintTemplatesDialog';

const mockDesignerLabels = { cancel: 'لغو', 'schemas.color': 'رنگ' };

jest.mock('@/application/database-yjs', () => ({
  useDatabaseContext: () => ({ workspaceId: 'workspace', databasePageId: 'database' }),
  useDatabase: () => undefined,
  usePropertiesSelector: () => ({ properties: [] }),
}));

jest.mock('@/components/main/app.hooks', () => ({
  useCurrentUserOptional: () => ({ uid: 'user' }),
}));

jest.mock('@/application/database-print-template-api', () => ({
  listRemoteDatabasePrintTemplates: () => Promise.resolve([]),
  mergeDatabasePrintTemplateRecords: (local: unknown[]) => local,
  getRemoteDatabasePrintTemplate: jest.fn(),
  createRemoteDatabasePrintTemplate: jest.fn(),
  updateRemoteDatabasePrintTemplate: jest.fn(),
  deleteRemoteDatabasePrintTemplate: jest.fn(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key === 'databasePrint.designerLabels' ? mockDesignerLabels : key,
    i18n: { language: 'fa-IR', resolvedLanguage: 'fa-IR' },
  }),
}));

describe('DatabasePrintTemplatesDialog editor layout', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('uses the full viewport and gives the designer all remaining height', async () => {
    render(<DatabasePrintTemplatesDialog open onOpenChange={jest.fn()} />);

    expect(screen.getByText('databasePrint.settingsTitle')).toBeTruthy();
    expect(screen.getByTestId('database-print-templates-dialog').className).toContain('sm:max-w-[900px]');
    await waitFor(() => expect(screen.getByTestId('database-print-template-create').disabled).toBe(false));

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

  it('opens the defaults tab, previews an invoice and opens the designer', async () => {
    render(<DatabasePrintTemplatesDialog open onOpenChange={jest.fn()} />);
    await waitFor(() => expect(screen.getByTestId('database-print-template-create').disabled).toBe(false));
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'databasePrint.presets.defaultsTab' }), { button: 0 });
    expect(screen.getByRole('img', { name: 'databasePrint.presets.labels.salesInvoice' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'databasePrint.presets.use' }));
    expect(screen.getByTestId('database-print-designer-frame')).toBeTruthy();
  });

  it('sends Persian labels and the selected app language to the isolated editor', async () => {
    render(<DatabasePrintTemplatesDialog open onOpenChange={jest.fn()} />);
    await waitFor(() => expect(screen.getByTestId('database-print-template-create').disabled).toBe(false));
    fireEvent.click(screen.getByTestId('database-print-template-create'));

    const frame = screen.getByTestId('database-print-designer-frame');

    if (!(frame instanceof HTMLIFrameElement) || !frame.contentWindow) throw new Error('Editor iframe is missing');

    const editorWindow = frame.contentWindow;
    const postMessage = jest.spyOn(editorWindow, 'postMessage').mockImplementation(() => undefined);

    window.dispatchEvent(new MessageEvent('message', {
      origin: window.location.origin,
      source: editorWindow,
      data: { type: 'astryx-print-ready' },
    }));

    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'astryx-print-init',
      language: 'fa',
      labels: mockDesignerLabels,
      chrome: expect.objectContaining({
        title: 'databasePrint.editorTitle',
        templateName: 'databasePrint.templateName',
        saveTemplate: 'databasePrint.saveTemplate',
        cancel: 'databasePrint.cancel',
      }),
      hostState: expect.objectContaining({
        name: 'databasePrint.defaultTemplateName',
        designerStatus: 'loading',
      }),
    }), window.location.origin);

    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        origin: window.location.origin,
        source: editorWindow,
        data: { type: 'astryx-print-name-change', name: 'قالب فاکتور' },
      }));
    });

    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
        type: 'astryx-print-host-state',
        hostState: expect.objectContaining({ name: 'قالب فاکتور' }),
      }), window.location.origin);
    });

    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        origin: window.location.origin,
        source: editorWindow,
        data: { type: 'astryx-print-cancel' },
      }));
    });

    await waitFor(() => expect(screen.queryByTestId('database-print-designer-frame')).toBeNull());
    postMessage.mockRestore();
  });
});

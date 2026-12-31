import {
  mergeDatabasePrintTemplateRecords,
  resolveDatabasePrintTemplateContent,
} from '@/application/database-print-template-api';
import type { DatabasePrintTemplate } from '@/application/database-print-templates';

const localTemplate = {
  basePdf: { width: 210, height: 297, padding: [12, 12, 12, 12] },
  schemas: [[{ name: 'title', type: 'text', position: { x: 10, y: 10 }, width: 80, height: 12 }]],
} as unknown as DatabasePrintTemplate['template'];

describe('database print template account records', () => {
  it('merges account templates with local cached template content and prefers remote revisions', () => {
    const local: DatabasePrintTemplate[] = [
      { id: 'template-1', name: 'Old name', template: localTemplate, revision: 3, createdAt: 1, updatedAt: 1 },
      { id: 'stale-cache', name: 'Old stale copy', template: localTemplate, revision: 2, createdAt: 1, updatedAt: 1 },
      { id: 'local-only', name: 'Local only', template: localTemplate, createdAt: 2, updatedAt: 2 },
      {
        id: 'deleted-remotely',
        name: 'Deleted',
        template: localTemplate,
        revision: 1,
        createdAt: 3,
        updatedAt: 3,
      } as DatabasePrintTemplate,
    ];
    const remote = [
      { id: 'template-1', name: 'Current name', revision: 3, createdAt: 1, updatedAt: 4 },
      { id: 'stale-cache', name: 'Updated elsewhere', revision: 3, createdAt: 1, updatedAt: 5 },
    ];

    expect(mergeDatabasePrintTemplateRecords(local, remote)).toEqual([
      remote[1],
      { ...remote[0], template: localTemplate },
      local[2],
    ]);
  });

  it('prints a cached template without waiting for the account service', async () => {
    const loadRemote = jest.fn(async () => localTemplate);
    const record = {
      id: 'template-1',
      name: 'Current name',
      revision: 3,
      template: localTemplate,
      createdAt: 1,
      updatedAt: 4,
    };

    await expect(resolveDatabasePrintTemplateContent(record, loadRemote)).resolves.toBe(localTemplate);
    expect(loadRemote).not.toHaveBeenCalled();
  });

  it('loads an uncached account template and rejects records without content', async () => {
    const loadRemote = jest.fn(async () => localTemplate);
    const record = { id: 'template-1', name: 'Remote', revision: 3, createdAt: 1, updatedAt: 4 };

    await expect(resolveDatabasePrintTemplateContent(record, loadRemote)).resolves.toBe(localTemplate);
    expect(loadRemote).toHaveBeenCalledTimes(1);
    await expect(
      resolveDatabasePrintTemplateContent({ id: 'missing', name: 'Missing', createdAt: 1, updatedAt: 1 }, loadRemote)
    ).rejects.toThrow('print_template_content_missing');
  });
});

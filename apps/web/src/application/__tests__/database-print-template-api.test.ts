import { mergeDatabasePrintTemplateRecords } from '@/application/database-print-template-api';
import type { DatabasePrintTemplate } from '@/application/database-print-templates';

const localTemplate = {
  basePdf: { width: 210, height: 297, padding: [12, 12, 12, 12] },
  schemas: [[{ name: 'title', type: 'text', position: { x: 10, y: 10 }, width: 80, height: 12 }]],
} as unknown as DatabasePrintTemplate['template'];

describe('database print template account records', () => {
  it('merges account templates with local cached template content and prefers remote revisions', () => {
    const local: DatabasePrintTemplate[] = [
      { id: 'template-1', name: 'Old name', template: localTemplate, createdAt: 1, updatedAt: 1 },
      { id: 'local-only', name: 'Local only', template: localTemplate, createdAt: 2, updatedAt: 2 },
      { id: 'deleted-remotely', name: 'Deleted', template: localTemplate, revision: 1, createdAt: 3, updatedAt: 3 } as DatabasePrintTemplate,
    ];
    const remote = [{ id: 'template-1', name: 'Current name', revision: 3, createdAt: 1, updatedAt: 4 }];

    expect(mergeDatabasePrintTemplateRecords(local, remote)).toEqual([
      { ...remote[0], template: localTemplate },
      local[1],
    ]);
  });
});

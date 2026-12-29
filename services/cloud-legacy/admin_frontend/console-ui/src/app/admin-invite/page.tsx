import { useEffect, useMemo } from 'react';

import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading } from '@astryxdesign/core/Text';
import { Table, proportional } from '@astryxdesign/core/Table';
import type { TableColumn } from '@astryxdesign/core/Table';

export type AdminInviteCell = { html: string };
export type AdminInviteRow = { id: string; cells: AdminInviteCell[] };
export type AdminInviteTable = { id: string; title: string; headers: string[]; rows: AdminInviteRow[] };
export type AdminInviteModel = {
  title: string;
  formHtml: string;
  sharedTitle: string;
  sharedHtml: string;
  tables: AdminInviteTable[];
};
export type AdminInviteCopy = { noRecords: string };

export function readAdminInvite(section: HTMLElement): AdminInviteModel | null {
  if (section.dataset.consoleSection !== 'invite') return null;
  const heading = section.querySelector<HTMLElement>(':scope > h2');
  if (!heading) return null;
  const directHeadings = [...section.querySelectorAll<HTMLElement>(':scope > h3')];
  const sharedHeading = directHeadings[0];
  const sharedContainer = [...section.children].find((child) => child instanceof HTMLElement && child.hasAttribute('hx-get')) as HTMLElement | undefined;
  const tables = directHeadings.slice(1).map((title, index): AdminInviteTable => {
    let sibling = title.nextElementSibling;
    let tableElement: HTMLTableElement | null = null;
    while (sibling && sibling.tagName !== 'H3') {
      if (sibling instanceof HTMLTableElement) {
        tableElement = sibling;
        break;
      }
      sibling = sibling.nextElementSibling;
    }
    const headers = [...(tableElement?.tHead?.rows[0]?.cells ?? [])].map((cell) => cell.textContent?.trim() ?? '');
    const rows = [...(tableElement?.tBodies[0]?.rows ?? [])].map((row, rowIndex): AdminInviteRow => ({
      id: `admin-invite-${index}-${rowIndex}`,
      cells: [...row.cells].map((cell) => ({ html: cell.innerHTML })),
    }));
    return { id: `admin-invite-table-${index}`, title: title.textContent?.trim() ?? '', headers, rows };
  });

  return {
    title: heading.textContent?.trim() ?? '',
    formHtml: section.querySelector<HTMLFormElement>(':scope > form')?.outerHTML ?? '',
    sharedTitle: sharedHeading?.textContent?.trim() ?? '',
    sharedHtml: sharedContainer?.outerHTML ?? '',
    tables,
  };
}

function InviteTable({ copy, table }: { copy: AdminInviteCopy; table: AdminInviteTable }) {
  const columns = useMemo(() => table.headers.map((header, index): TableColumn<AdminInviteRow> => ({
    key: `column-${index}`,
    header,
    width: proportional(index === table.headers.length - 1 ? 1 : 2, { minWidth: index === table.headers.length - 1 ? 160 : 180 }),
    renderCell: (row) => <span dangerouslySetInnerHTML={{ __html: row.cells[index]?.html ?? '' }} />,
  })), [table.headers]);

  return table.rows.length ? (
    <Table columns={columns} data={table.rows} density="compact" dividers="rows" hasHover idKey="id" textOverflow="wrap" />
  ) : (
    <EmptyState headingLevel={4} isCompact title={copy.noRecords} />
  );
}

export function AdminInvite({ copy, model }: { copy: AdminInviteCopy; model: AdminInviteModel }) {
  useEffect(() => {
    const root = document.getElementById('admin-invite-page');
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    if (root) htmx?.process(root);
  }, [model]);

  return (
    <section aria-labelledby="admin-invite-heading" className="console-invite" data-console-section="invite" id="admin-invite-page">
      <VStack gap={4}>
        <Heading accessibilityLevel={1} id="admin-invite-heading" level={2}>{model.title}</Heading>
        {model.formHtml && <Card className="console-invite-form" padding={4}><div className="console-server-form-content" dangerouslySetInnerHTML={{ __html: model.formHtml }} /></Card>}
        {model.sharedTitle && (
          <section aria-labelledby="admin-invite-shared-heading" className="console-invite-shared-section">
            <Heading id="admin-invite-shared-heading" level={3}>{model.sharedTitle}</Heading>
            <Card className="console-invite-shared" padding={4}>
              <div dangerouslySetInnerHTML={{ __html: model.sharedHtml }} />
            </Card>
          </section>
        )}
        <div className="console-invite-tables">
          {model.tables.map((table) => (
            <Card className="console-invite-table-card" key={table.id} padding={4}>
              <VStack gap={3}>
                <Heading level={3}>{table.title}</Heading>
                <InviteTable copy={copy} table={table} />
              </VStack>
            </Card>
          ))}
        </div>
      </VStack>
    </section>
  );
}

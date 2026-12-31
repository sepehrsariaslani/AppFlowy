import { useEffect, useMemo, useState } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Table, proportional } from '@astryxdesign/core/Table';
import { TextInput } from '@astryxdesign/core/TextInput';
import type { TableColumn } from '@astryxdesign/core/Table';
import { MailPlus } from 'lucide-react';

import { AdminI18n } from '../admin-i18n';

import type { AdminGlobalInviteCopy, AdminInviteCopy, AdminInviteModel, AdminInviteRow, AdminInviteTable } from './model';
export { readAdminInvite } from './model';
export type { AdminInviteCell, AdminInviteCopy, AdminInviteModel, AdminInviteRow, AdminInviteTable } from './model';

export function AdminGlobalInvite({ copy }: { copy: AdminGlobalInviteCopy }) {
  const [email, setEmail] = useState('');

  useEffect(() => {
    const root = document.getElementById('admin-global-invite-page');
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    const emailInput = root?.querySelector<HTMLInputElement>('input[name="email"]');
    emailInput?.setAttribute('required', '');
    if (root) htmx?.process(root);
  }, []);

  return (
    <AdminI18n requiredText={copy.requiredText}>
      <section aria-labelledby="admin-global-invite-heading" className="console-invite" data-console-section="invite" id="admin-global-invite-page">
        <VStack gap={4}>
          <div>
            <Heading accessibilityLevel={1} id="admin-global-invite-heading" level={2}>{copy.title}</Heading>
            <Text>{copy.description}</Text>
          </div>
          <Card className="console-invite-form" padding={4}>
            <form
              {...{ 'hx-post': '../web-api/invite', 'hx-target': '#none' }}
              className="console-global-invite-form"
            >
              <VStack gap={3}>
                <TextInput
                  autoComplete="email"
                  htmlName="email"
                  isRequired
                  label={copy.emailLabel}
                  onChange={setEmail}
                  type="email"
                  value={email}
                />
                <div>
                  <Button icon={<MailPlus aria-hidden="true" size={16} />} label={copy.sendLink} type="submit" variant="primary" />
                </div>
              </VStack>
            </form>
          </Card>
          <Card className="console-invite-workspace-status" padding={4}>
            <VStack gap={2}>
              <Heading level={3}>{copy.workspaceUnavailableTitle}</Heading>
              <Text>{copy.workspaceUnavailableDescription}</Text>
            </VStack>
          </Card>
        </VStack>
      </section>
    </AdminI18n>
  );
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

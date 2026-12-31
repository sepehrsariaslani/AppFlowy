import { useEffect, useMemo, useState } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Table, proportional, useTableSortable, useTableSortableState } from '@astryxdesign/core/Table';
import type { TableColumn } from '@astryxdesign/core/Table';
import { Eye, MailPlus, Trash2, UserRound, UserRoundPlus, X } from 'lucide-react';

import { enhanceLegacyActionIcons } from '../legacy-actions';

import type { AdminDirectoryAction, AdminDirectoryCopy, AdminDirectoryModel, AdminDirectoryRow } from './model';
export { readAdminDirectory } from './model';
export type { AdminDirectoryAction, AdminDirectoryCell, AdminDirectoryCopy, AdminDirectoryModel, AdminDirectoryRow } from './model';

type AdminDirectoryProps = { copy: AdminDirectoryCopy; model: AdminDirectoryModel };

function hiddenActionAttributes(action: AdminDirectoryAction): Record<string, string | undefined> {
  const method = `hx-${action.kind}`;
  return {
    [method]: action.url,
    'hx-target': action.target || undefined,
    'hx-swap': action.swap || undefined,
    'hx-confirm': action.confirmation || undefined,
    'data-console-refresh-nav': action.refreshSection || undefined,
    'data-console-refresh-control': action.refreshControlId || undefined,
    'data-console-return': action.returnSection || undefined,
    'data-console-member-action': action.memberActionId || undefined,
  };
}

function ActionControl({ action, copy }: { action: AdminDirectoryAction; copy: AdminDirectoryCopy }) {
  const controlId = `console-directory-action-${action.id}`;
  const actionUrl = action.url.toLocaleLowerCase();
  const icon = actionUrl.includes('/cancel')
    ? <X aria-hidden="true" size={16} />
    : actionUrl.endsWith('/invite')
      ? <MailPlus aria-hidden="true" size={16} />
      : actionUrl.includes('/promote')
        ? <UserRoundPlus aria-hidden="true" size={16} />
        : actionUrl.includes('/demote') || actionUrl.includes('/remove')
          ? <UserRound aria-hidden="true" size={16} />
          : action.kind === 'delete'
            ? <Trash2 aria-hidden="true" size={16} />
            : <Eye aria-hidden="true" size={16} />;
  return (
    <>
      <button hidden id={controlId} type="button" {...hiddenActionAttributes(action)} />
      <span data-console-member-action={action.memberActionId || undefined}>
        <Button
          icon={icon}
          label={action.accessibleLabel || action.label || copy.actions}
          onClick={() => document.getElementById(controlId)?.click()}
          size="sm"
          variant={action.kind === 'delete' ? 'destructive' : 'secondary'}
        >
          {action.label || action.accessibleLabel || copy.actions}
        </Button>
      </span>
    </>
  );
}

export function AdminDirectory({ copy, model }: AdminDirectoryProps) {
  const [query, setQuery] = useState('');
  const directoryColumnsAreSortable = ['users', 'sso'].includes(model.section) && model.rows.length > 1;
  const columns = useMemo(() => model.headers.map((header, index): TableColumn<AdminDirectoryRow> => ({
    key: index < model.headers.length ? `column-${index}` : 'actions',
    header,
    width: proportional(index === model.actionIndex ? 1 : 2, { minWidth: index === model.actionIndex ? 160 : 180 }),
    sortable: directoryColumnsAreSortable && index < 2,
    renderCell: (row) => index === model.actionIndex
      ? <HStack gap={1} wrap="wrap">{row.actions.map((action) => <ActionControl action={action} copy={copy} key={action.id} />)}</HStack>
      : <span dangerouslySetInnerHTML={{ __html: row.cells[index]?.html ?? '' }} />,
  })), [copy, model.actionIndex, model.headers, directoryColumnsAreSortable]);
  const matchingRows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return needle ? model.rows.filter((row) => row.searchText.toLocaleLowerCase().includes(needle)) : model.rows;
  }, [model.rows, query]);
  const comparators = useMemo(() => ({
    'column-0': (a: AdminDirectoryRow, b: AdminDirectoryRow) => String(a['column-0'] ?? '').localeCompare(String(b['column-0'] ?? ''), undefined, { numeric: true, sensitivity: 'base' }),
    'column-1': (a: AdminDirectoryRow, b: AdminDirectoryRow) => {
      const first = a['column-1'];
      const second = b['column-1'];
      if (first === null || first === undefined) return second === null || second === undefined ? 0 : 1;
      if (second === null || second === undefined) return -1;
      return Number(first) - Number(second);
    },
  }), []);
  const { sortedData, sortConfig } = useTableSortableState<AdminDirectoryRow>({ data: matchingRows, comparators });
  const sortPlugin = useTableSortable<AdminDirectoryRow>(sortConfig);

  useEffect(() => {
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    const root = document.getElementById(model.id);
    if (!root) return;
    htmx?.process(root);
    return enhanceLegacyActionIcons(root.closest<HTMLElement>('section.console-directory-page') ?? root);
  }, [model]);

  const rootProps = model.section === 'users'
    ? { id: model.id, className: 'console-directory console-directory-users', role: 'region' as const, tabIndex: 0 }
    : { id: model.id, className: 'console-directory' };
  return (
    <section aria-labelledby={`${model.id}-heading`} className="console-directory-page" data-console-section={model.section}>
      <VStack gap={4}>
        <div className="console-directory-header">
          <div>
            <Heading accessibilityLevel={1} id={`${model.id}-heading`} level={2}>{model.title}</Heading>
            {model.description && <Text color="secondary" type="body">{model.description}</Text>}
            {model.summaryHtml && <Text color="secondary" type="supporting"><span dangerouslySetInnerHTML={{ __html: model.summaryHtml }} /></Text>}
          </div>
          {model.headerActions.length > 0 && <HStack gap={2}>{model.headerActions.map((action) => <ActionControl action={action} copy={copy} key={action.id} />)}</HStack>}
        </div>
        {model.formHtml && (
          <Card className="console-directory-form-card" padding={4}>
            <div className="console-directory-form" dangerouslySetInnerHTML={{ __html: model.formHtml }} />
          </Card>
        )}
        <div {...rootProps}>
          {model.refreshUrl && <button hidden id={`${model.id}-refresh`} type="button" hx-get={model.refreshUrl} hx-target="#sidebar-content" hx-swap="innerHTML" />}
          {model.section !== 'user-usage' && (
            <div className="console-directory-search">
              <TextInput
                autoComplete="off"
                enterKeyHint="search"
                label={copy.search}
                onChange={setQuery}
                size="md"
                type="search"
                value={query}
                width="100%"
              />
              <Text color="secondary" size="sm" type="supporting">{model.searchHint || copy.searchHint}</Text>
              {query && <Button icon={<X aria-hidden="true" size={16} />} label={copy.clearSearch} onClick={() => setQuery('')} size="sm" variant="ghost" />}
            </div>
          )}
          {sortedData.length ? (
            <Table
              columns={columns}
              data={sortedData}
              density="balanced"
              dividers="rows"
              hasHover
              idKey="id"
              plugins={directoryColumnsAreSortable ? { sort: sortPlugin } : undefined}
              textOverflow="wrap"
            />
          ) : (
            <EmptyState
              headingLevel={3}
              isCompact
              title={model.rows.length ? copy.noResults : model.emptyMessage || copy.noResults}
            />
          )}
          {model.pagination.length > 0 && (
            <nav aria-label={model.paginationLabel} className="console-directory-pagination">
              {model.paginationText && <Text color="secondary" size="sm" type="supporting">{model.paginationText}</Text>}
              <HStack gap={2}>
                {model.pagination.map((action) => <ActionControl action={action} copy={copy} key={action.id} />)}
              </HStack>
            </nav>
          )}
        </div>
      </VStack>
    </section>
  );
}

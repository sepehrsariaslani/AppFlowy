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

export type AdminDirectoryCopy = {
  actions: string;
  search: string;
  searchHint: string;
  clearSearch: string;
  noResults: string;
};

export type AdminDirectoryAction = {
  id: string;
  label: string;
  accessibleLabel: string;
  kind: string;
  url: string;
  target: string;
  swap: string;
  confirmation: string;
  refreshSection: string;
  refreshControlId: string;
  returnSection: string;
  memberActionId: string;
};

export type AdminDirectoryCell = { html: string; value: string | number | null };

export type AdminDirectoryRow = Record<string, unknown> & {
  id: string;
  cells: AdminDirectoryCell[];
  actions: AdminDirectoryAction[];
  searchText: string;
};

export type AdminDirectoryModel = {
  id: string;
  section: string;
  title: string;
  description: string;
  summaryHtml: string;
  headers: string[];
  rows: AdminDirectoryRow[];
  hasActions: boolean;
  actionIndex: number;
  formHtml: string;
  refreshUrl: string;
  headerActions: AdminDirectoryAction[];
  emptyMessage: string;
  paginationLabel: string;
  paginationText: string;
  pagination: AdminDirectoryAction[];
  searchHint: string;
};

type AdminDirectoryProps = { copy: AdminDirectoryCopy; model: AdminDirectoryModel };

const actionMethods = ['hx-get', 'hx-post', 'hx-put', 'hx-patch', 'hx-delete'] as const;

function parseAction(button: HTMLButtonElement, section: string, id: string, pagination = false, refreshControlId = ''): AdminDirectoryAction | null {
  const method = actionMethods.find((name) => button.hasAttribute(name));
  const url = method ? button.getAttribute(method) ?? '' : '';
  if (!method || !url) return null;

  const target = button.getAttribute('hx-target') ?? '';
  const returnsToSection = method === 'hx-get' && target !== '#none';
  const removesDirectoryRecord = ['users', 'sso'].includes(section) && method === 'hx-delete';
  const describedBy = (button.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  const sectionRoot = button.closest<HTMLElement>('[data-console-section]');
  const description = describedBy
    .map((id) => [...(sectionRoot?.querySelectorAll<HTMLElement>('[id]') ?? [])].find((element) => element.id === id)?.textContent?.trim())
    .filter((text): text is string => Boolean(text));
  const accessibleLabel = [button.getAttribute('aria-label') || button.title || button.textContent?.trim() || '', ...description]
    .filter(Boolean)
    .join(' ');
  return {
    id,
    label: button.textContent?.trim() ?? '',
    accessibleLabel,
    kind: method.slice(3),
    url,
    target: returnsToSection ? '#sidebar-content' : removesDirectoryRecord ? '#none' : target,
    swap: removesDirectoryRecord ? 'none' : button.getAttribute('hx-swap') ?? '',
    confirmation: button.getAttribute('hx-confirm') ?? '',
    refreshSection: method !== 'hx-get' && ['users', 'invitations', 'guests', 'sso'].includes(section) ? section : '',
    refreshControlId: method !== 'hx-get' ? refreshControlId : '',
    returnSection: pagination || returnsToSection
      ? section === 'workspace-members' && method === 'hx-get' && !url.includes('/members') ? 'workspaces' : section
      : '',
    memberActionId: button.dataset.consoleMemberAction ?? '',
  };
}

function dateSortValue(cell: Element): number | null {
  const time = cell.querySelector<HTMLTimeElement>('time[datetime]');
  if (!time) return null;
  const value = Number(time.dataset.consoleSortTime ?? Date.parse(time.dateTime));
  return Number.isFinite(value) ? value : null;
}

export function readAdminDirectory(sectionElement: HTMLElement, actionHeader: string): AdminDirectoryModel | null {
  const section = sectionElement.dataset.consoleSection;
  if (!section) return null;
  const id = section === 'users' ? 'admin-users' : `admin-${section}`;
  const table = sectionElement.querySelector<HTMLTableElement>('table');
  if (!table) return null;

  const count = sectionElement.querySelector<HTMLElement>('.admin-users-count');
  const heading = sectionElement.querySelector<HTMLElement>(':scope > h2');
  const title = table.querySelector('caption')?.textContent?.trim() || heading?.textContent?.trim() || sectionElement.getAttribute('aria-label')?.trim() || '';
  const description = [...sectionElement.children]
    .find((child) => child.tagName === 'P' && !child.classList.contains('admin-users-count'))?.textContent?.trim() ?? '';
  const searchHint = sectionElement.querySelector<HTMLElement>('[data-console-user-filter] small')?.textContent?.trim() ?? '';
  const form = sectionElement.querySelector<HTMLFormElement>('form');
  const refreshUrl = sectionElement.dataset.refreshUrl ?? '';
  const refreshControlId = section === 'workspace-members' && refreshUrl ? `${id}-refresh` : '';
  const headers = [...(table.tHead?.rows[0]?.cells ?? [])].map((cell) => cell.textContent?.trim() ?? '');
  const tableRows = [...(table.tBodies[0]?.rows ?? [])];
  const emptyRow = section === 'sso'
    ? tableRows.find((row) => row.cells.length === 1 && row.cells[0]?.colSpan > 1)
    : undefined;
  const rows = tableRows.filter((row) => row !== emptyRow).map((row, rowIndex): AdminDirectoryRow => {
    const actions = [...row.querySelectorAll<HTMLButtonElement>('button')]
      .map((button, actionIndex) => parseAction(button, section, `${section}-${rowIndex}-${actionIndex}`, false, refreshControlId))
      .filter((action): action is AdminDirectoryAction => Boolean(action));
    const cells = [...row.cells].map((cell, cellIndex): AdminDirectoryCell => {
      const clone = cell.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('button').forEach((button) => button.remove());
      const value = ['users', 'sso'].includes(section) && cellIndex === 1
        ? dateSortValue(cell)
        : cell.querySelector('bdi')?.textContent?.trim() || cell.textContent?.trim() || '';
      return { html: clone.innerHTML, value };
    });
    const email = row.querySelector<HTMLElement>('td[data-console-user-email]')?.textContent?.trim();
    const searchText = section === 'users' ? email ?? '' : [...row.cells].map((cell) => cell.textContent?.trim() ?? '').join(' ');
    const record: AdminDirectoryRow = {
      id: `${section}-${rowIndex}`,
      cells,
      actions,
      searchText,
    };
    cells.forEach((cell, index) => {
      record[`column-${index}`] = cell.value;
    });
    return record;
  });

  const actionCell = [...(table.tBodies[0]?.rows ?? [])]
    .map((row) => [...row.cells].findIndex((cell) => Boolean(cell.querySelector('button[hx-get],button[hx-post],button[hx-put],button[hx-patch],button[hx-delete]'))))
    .find((index) => index !== undefined && index >= 0) ?? -1;
  const hasActions = rows.some((row) => row.actions.length > 0) || actionCell >= 0;
  const normalizedActionHeader = actionHeader.trim().toLocaleLowerCase();
  const headerAtActionCell = headers[actionCell]?.trim().toLocaleLowerCase();
  const hasExistingActionHeader = actionCell >= 0
    && (headerAtActionCell === normalizedActionHeader || headerAtActionCell === 'عملیات'
      || headerAtActionCell === 'اقدام' || headerAtActionCell === 'اقدام‌ها'
      || headerAtActionCell === 'action' || headerAtActionCell === 'actions');
  const actionIndex = hasActions ? hasExistingActionHeader ? actionCell : headers.length : -1;
  if (hasActions && !hasExistingActionHeader) headers.push(actionHeader);

  const paginationNav = sectionElement.querySelector<HTMLElement>('.admin-workspace-pagination');
  const pagination = [...(paginationNav?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
    .map((button, index) => parseAction(button, section, `${section}-page-${index}`, true))
    .filter((action): action is AdminDirectoryAction => Boolean(action));
  const headerActions = [...sectionElement.querySelectorAll<HTMLButtonElement>('button')]
    .filter((button) => !table.contains(button) && !form?.contains(button) && !button.closest('.admin-workspace-pagination'))
    .map((button, index) => parseAction(button, section, `${section}-header-${index}`))
    .filter((action): action is AdminDirectoryAction => Boolean(action));
  const paginationText = [...(paginationNav?.children ?? [])]
    .find((child) => child.tagName !== 'BUTTON')?.textContent?.trim() ?? '';
  const emptyHelp = sectionElement.querySelector<HTMLElement>('[data-console-users-empty-help]');
  const emptyMessage = emptyRow?.querySelector('p')?.textContent?.trim()
    || emptyHelp?.previousElementSibling?.textContent?.trim()
    || [...sectionElement.children]
      .filter((child) => child.tagName === 'P' && !child.classList.contains('admin-users-count'))
      .at(-1)?.textContent?.trim()
    || '';

  return {
    id,
    section,
    title,
    description,
    summaryHtml: count?.innerHTML ?? '',
    headers,
    rows,
    hasActions,
    actionIndex,
    formHtml: form?.outerHTML ?? '',
    refreshUrl,
    headerActions,
    emptyMessage,
    paginationLabel: paginationNav?.getAttribute('aria-label') ?? '',
    paginationText,
    pagination,
    searchHint,
  };
}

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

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

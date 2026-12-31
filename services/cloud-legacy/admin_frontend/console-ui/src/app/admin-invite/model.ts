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
export type AdminGlobalInviteCopy = {
  title: string;
  description: string;
  emailLabel: string;
  requiredText: string;
  sendLink: string;
  workspaceUnavailableTitle: string;
  workspaceUnavailableDescription: string;
};
export type AdminInviteCopy = { noRecords: string; global: AdminGlobalInviteCopy };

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

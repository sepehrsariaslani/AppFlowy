export type AdminCommerceMetric = { id: string; label: string; value: string };
export type AdminCommerceCell = { html: string; text: string };
export type AdminCommerceRow = { id: string; cells: AdminCommerceCell[]; searchText: string };
export type AdminCommerceTable = { id: string; title: string; emptyMessage: string; headers: string[]; rows: AdminCommerceRow[]; paginationHtml: string };

export type AdminCommerceModel = {
  title: string;
  description: string;
  checkoutNotice: string;
  overviewUnavailable: string;
  refreshUrl: string;
  metrics: AdminCommerceMetric[];
  formsHtml: string;
  tables: AdminCommerceTable[];
};

export type AdminCommerceCapability = { title: string; description: string };
export type AdminCommerceCopy = {
  search: string;
  searchHint: string;
  clearSearch: string;
  noResults: string;
  missingFeesMetricLabel: string;
  missingFeesWarning: string;
  capabilitiesTitle: string;
  capabilitiesStatus: string;
  retry: string;
  capabilities: AdminCommerceCapability[];
};
type AdminCommerceProps = { copy: AdminCommerceCopy; model: AdminCommerceModel };

export function readAdminCommerce(section: HTMLElement): AdminCommerceModel | null {
  if (section.dataset.consoleSection !== 'commerce') return null;
  const heading = section.querySelector<HTMLElement>(':scope > h2');
  if (!heading) return null;

  const metrics = [...section.querySelectorAll<HTMLElement>('.admin-commerce-metrics .admin-dashboard-metric')]
    .map((metric, index): AdminCommerceMetric => ({
      id: `commerce-metric-${index}`,
      label: metric.querySelector('dt')?.textContent?.trim() ?? '',
      value: metric.querySelector('dd')?.textContent?.trim() ?? '',
    }));
  const formsHtml = section.querySelector<HTMLElement>('.admin-commerce-forms')?.innerHTML ?? '';
  const directHeadings = [...section.querySelectorAll<HTMLElement>(':scope > h3')];
  const tables = directHeadings.map((title, index): AdminCommerceTable => {
    const siblings: Element[] = [];
    let sibling = title.nextElementSibling;
    while (sibling && sibling.tagName !== 'H3') {
      siblings.push(sibling);
      sibling = sibling.nextElementSibling;
    }
    const tableElement = siblings.flatMap((element) => [...element.querySelectorAll<HTMLTableElement>('table')])[0];
    const headers = [...(tableElement?.tHead?.rows[0]?.cells ?? [])].map((cell) => cell.textContent?.trim() ?? '');
    const rows = [...(tableElement?.tBodies[0]?.rows ?? [])].map((row, rowIndex): AdminCommerceRow => {
      const cells = [...row.cells].map((cell): AdminCommerceCell => ({ html: cell.innerHTML, text: cell.textContent?.trim() ?? '' }));
      return { id: `commerce-${index}-${rowIndex}`, cells, searchText: cells.map((cell) => cell.text).join(' ') };
    });
    const emptyMessage = siblings.find((element) => element.tagName === 'P')?.textContent?.trim() ?? '';
    const paginationHtml = siblings.find((element) => element.matches('nav.admin-workspace-pagination'))?.outerHTML ?? '';
    return { id: `commerce-table-${index}`, title: title.textContent?.trim() ?? '', emptyMessage, headers, rows, paginationHtml };
  });

  return {
    title: heading.textContent?.trim() ?? '',
    description: [...section.children].find((child) => child.tagName === 'P')?.textContent?.trim() ?? '',
    checkoutNotice: section.querySelector<HTMLElement>('.admin-commerce-notice')?.textContent?.trim() ?? '',
    overviewUnavailable: section.querySelector<HTMLElement>('.admin-commerce-overview-unavailable')?.textContent?.trim() ?? '',
    refreshUrl: section.getAttribute('hx-get') ?? '',
    metrics,
    formsHtml,
    tables,
  };
}

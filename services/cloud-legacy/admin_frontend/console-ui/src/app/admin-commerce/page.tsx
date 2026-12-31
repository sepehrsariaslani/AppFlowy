import { useEffect, useMemo, useState } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Table, proportional } from '@astryxdesign/core/Table';
import type { TableColumn } from '@astryxdesign/core/Table';
import { RefreshCw, X } from 'lucide-react';

import { enhanceLegacyActionIcons } from '../legacy-actions';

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

function CommerceTable({ copy, table }: { copy: AdminCommerceCopy; table: AdminCommerceTable }) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase();
  const visibleRows = useMemo(() => needle
    ? table.rows.filter((row) => row.searchText.toLocaleLowerCase().includes(needle))
    : table.rows, [needle, table.rows]);
  const columns = useMemo(() => table.headers.map((header, index): TableColumn<AdminCommerceRow> => ({
    key: `column-${index}`,
    header,
    width: proportional(index === 0 ? 1 : 2, { minWidth: index === 0 ? 180 : 160 }),
    renderCell: (row) => <span dangerouslySetInnerHTML={{ __html: row.cells[index]?.html ?? '' }} />,
  })), [table.headers]);

  return (
    <section aria-labelledby={`${table.id}-heading`} className="console-commerce-table-section">
      <div className="console-commerce-section-heading">
        <Heading id={`${table.id}-heading`} level={3}>{table.title}</Heading>
        <div className="console-commerce-search">
          <TextInput autoComplete="off" enterKeyHint="search" label={copy.search} onChange={setQuery} size="sm" type="search" value={query} width="100%" />
          {query && <Button icon={<X aria-hidden="true" size={16} />} label={copy.clearSearch} onClick={() => setQuery('')} size="sm" variant="ghost" />}
        </div>
      </div>
      {visibleRows.length ? (
        <Table columns={columns} data={visibleRows} density="compact" dividers="rows" hasHover idKey="id" textOverflow="wrap" />
      ) : (
        <EmptyState headingLevel={4} isCompact title={table.rows.length ? copy.noResults : table.emptyMessage || copy.noResults} />
      )}
      {table.paginationHtml && <div className="console-commerce-pagination" dangerouslySetInnerHTML={{ __html: table.paginationHtml }} />}
    </section>
  );
}

export function AdminCommerce({ copy, model }: AdminCommerceProps) {
  useEffect(() => {
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    const root = document.querySelector<HTMLElement>('[data-console-section="commerce"]');
    if (!root) return;
    htmx?.process(root);
    return enhanceLegacyActionIcons(root);
  }, [model]);

  const missingFeesMetric = model.metrics.find((metric) => metric.label === copy.missingFeesMetricLabel);
  const missingFeesCount = missingFeesMetric ? Number(missingFeesMetric.value.replace(/[\u066c,]/g, '')) : 0;
  const showMissingFeesWarning = Number.isSafeInteger(missingFeesCount) && missingFeesCount > 0;
  const numberLocale = document.documentElement.lang === 'en' ? 'en-US' : 'fa-IR';

  return (
    <section
      aria-labelledby="admin-commerce-heading"
      className="console-commerce"
      data-console-section="commerce"
      hx-get={model.refreshUrl}
      hx-target="#sidebar-content"
      hx-swap="innerHTML"
      hx-trigger="adminCommerceUpdated from:body"
    >
      <VStack gap={5}>
        <div className="console-commerce-intro">
          <Heading accessibilityLevel={1} id="admin-commerce-heading" level={2}>{model.title}</Heading>
          {model.description && <Text color="secondary" type="body">{model.description}</Text>}
          {model.checkoutNotice && <Text aria-live="polite" color="secondary" type="supporting">{model.checkoutNotice}</Text>}
          {model.overviewUnavailable && (
            <div className="console-commerce-overview-unavailable">
              <Text role="status" type="body">{model.overviewUnavailable}</Text>
              <Button
                icon={<RefreshCw aria-hidden="true" size={16} />}
                label={copy.retry}
                onClick={() => document.getElementById('console-legacy-nav-commerce')?.click()}
                size="sm"
                variant="secondary"
              />
            </div>
          )}
        </div>
        {model.metrics.length > 0 && (
          <div aria-label={model.title} className="console-commerce-metrics" role="group">
            {model.metrics.map((metric) => (
              <Card className="console-commerce-metric" key={metric.id} padding={4}>
                <VStack gap={2}>
                  <Text color="secondary" type="supporting">{metric.label}</Text>
                  <Heading className="console-commerce-metric-value" level={3}>{metric.value}</Heading>
                </VStack>
              </Card>
            ))}
          </div>
        )}
        {showMissingFeesWarning && (
          <Card className="console-commerce-warning" padding={3}>
            <Text role="status" type="body">
              {copy.missingFeesWarning.replace('{count}', new Intl.NumberFormat(numberLocale).format(missingFeesCount))}
            </Text>
          </Card>
        )}
        {model.formsHtml && (
          <Card className="console-commerce-forms-card" padding={4}>
            <div className="console-commerce-forms" dangerouslySetInnerHTML={{ __html: model.formsHtml }} />
          </Card>
        )}
        <section aria-labelledby="admin-commerce-capabilities-heading" className="console-commerce-capabilities">
          <div className="console-commerce-section-heading">
            <Heading id="admin-commerce-capabilities-heading" level={3}>{copy.capabilitiesTitle}</Heading>
            <Text color="secondary" type="supporting">{copy.capabilitiesStatus}</Text>
          </div>
          <div className="console-dashboard-service-grid">
            {copy.capabilities.map((capability) => (
              <Card className="console-dashboard-service" key={capability.title} padding={4}>
                <VStack gap={2}>
                  <Heading level={4}>{capability.title}</Heading>
                  <Text color="secondary" type="body">{capability.description}</Text>
                </VStack>
              </Card>
            ))}
          </div>
        </section>
        <VStack gap={5}>
          {model.tables.map((table) => <CommerceTable copy={copy} key={table.id} table={table} />)}
        </VStack>
      </VStack>
    </section>
  );
}

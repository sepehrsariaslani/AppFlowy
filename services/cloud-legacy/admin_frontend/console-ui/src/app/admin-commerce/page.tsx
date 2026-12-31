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

import type { AdminCommerceCopy, AdminCommerceModel, AdminCommerceRow, AdminCommerceTable } from './model';
export { readAdminCommerce } from './model';
export type { AdminCommerceCapability, AdminCommerceCell, AdminCommerceCopy, AdminCommerceMetric, AdminCommerceModel, AdminCommerceRow, AdminCommerceTable } from './model';

type AdminCommerceProps = { copy: AdminCommerceCopy; model: AdminCommerceModel };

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

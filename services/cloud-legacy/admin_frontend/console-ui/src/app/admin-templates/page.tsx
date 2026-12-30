import { useMemo, useState } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Table, proportional } from '@astryxdesign/core/Table';
import type { TableColumn } from '@astryxdesign/core/Table';
import { ExternalLink, Eye, Pencil, X } from 'lucide-react';

export type AdminTemplateRow = {
  id: string;
  name: string;
  description: string;
  descriptionMissing: boolean;
  previewUrl: string;
  editUrl: string;
};

export type AdminTemplatesCopy = {
  title: string;
  description: string;
  addHint: string;
  openApp: string;
  name: string;
  descriptionColumn: string;
  actions: string;
  search: string;
  preview: string;
  edit: string;
  none: string;
  noResults: string;
  clearSearch: string;
  totalLabel: string;
  describedLabel: string;
  needsDescriptionLabel: string;
  describedGroup: string;
  needsDescriptionGroup: string;
  readOnlyHint: string;
};

type AdminTemplatesProps = {
  addUrl: string;
  canManage: boolean;
  copy: AdminTemplatesCopy;
  rows: AdminTemplateRow[];
};

export function AdminTemplates({ addUrl, canManage, copy, rows }: AdminTemplatesProps) {
  const [query, setQuery] = useState('');
  const visibleRows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => `${row.name}\n${row.description}`.toLocaleLowerCase().includes(needle));
  }, [query, rows]);
  const describedRows = visibleRows.filter((row) => !row.descriptionMissing);
  const needsDescriptionRows = visibleRows.filter((row) => row.descriptionMissing);

  const columns: TableColumn<AdminTemplateRow>[] = [
    {
      key: 'name',
      header: copy.name,
      width: proportional(1, { minWidth: 180 }),
      renderCell: (row) => <Text weight="semibold">{row.name}</Text>,
    },
    {
      key: 'description',
      header: copy.descriptionColumn,
      width: proportional(2, { minWidth: 240 }),
      renderCell: (row) => <Text color="secondary">{row.description}</Text>,
    },
    {
      key: 'id',
      header: copy.actions,
      width: proportional(1, { minWidth: 208 }),
      renderCell: (row) => (
        <HStack gap={1} wrap="wrap">
          {row.previewUrl && (
            <Button
              href={row.previewUrl}
              icon={<Eye aria-hidden="true" size={16} />}
              label={copy.preview}
              rel="noopener noreferrer"
              size="sm"
              target="_blank"
              variant="secondary"
            />
          )}
          {canManage && row.editUrl && (
            <Button
              href={row.editUrl}
              icon={<Pencil aria-hidden="true" size={16} />}
              label={copy.edit}
              rel="noopener noreferrer"
              size="sm"
              target="_blank"
              variant="ghost"
            />
          )}
        </HStack>
      ),
    },
  ];

  return (
    <section aria-labelledby="admin-templates-heading" className="console-templates" data-console-section="templates">
      <VStack gap={4}>
        <div className="console-templates-header">
          <div>
            <Heading accessibilityLevel={1} id="admin-templates-heading" level={2}>{copy.title}</Heading>
            <Text color="secondary" type="body">{copy.description}</Text>
            <Text color="secondary" size="sm" type="supporting">{canManage ? copy.addHint : copy.readOnlyHint}</Text>
          </div>
          {canManage && <Button href={addUrl} icon={<ExternalLink aria-hidden="true" size={16} />} label={copy.openApp} rel="noopener noreferrer" size="md" target="_blank" variant="primary" />}
        </div>

        <div className="console-templates-search">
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
          {query && <Button icon={<X aria-hidden="true" size={16} />} label={copy.clearSearch} onClick={() => setQuery('')} size="sm" variant="secondary" />}
        </div>

        {rows.length > 0 && (
          <div aria-label={copy.title} className="console-templates-metrics" role="group">
            <Card className="console-templates-metric" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.totalLabel}</Text>
                <Heading className="console-templates-metric-value" level={2}>{rows.length}</Heading>
              </VStack>
            </Card>
            <Card className="console-templates-metric" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.describedLabel}</Text>
                <Heading className="console-templates-metric-value" level={2}>{rows.filter((row) => !row.descriptionMissing).length}</Heading>
              </VStack>
            </Card>
            <Card className="console-templates-metric" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.needsDescriptionLabel}</Text>
                <Heading className="console-templates-metric-value" level={2}>{rows.filter((row) => row.descriptionMissing).length}</Heading>
              </VStack>
            </Card>
          </div>
        )}

        {visibleRows.length === 0 ? (
          <EmptyState
            description={query ? undefined : canManage ? copy.addHint : copy.readOnlyHint}
            headingLevel={3}
            isCompact
            title={query ? copy.noResults : copy.none}
          />
        ) : (
          <div className="console-template-groups">
            {describedRows.length > 0 && (
              <section aria-labelledby="admin-templates-described-heading" className="console-template-group">
                <div className="console-template-group-heading">
                  <Heading id="admin-templates-described-heading" level={3}>{copy.describedGroup}</Heading>
                  <Text color="secondary" size="sm" type="supporting">{describedRows.length}</Text>
                </div>
                <Table columns={columns} data={describedRows} density="balanced" dividers="rows" hasHover idKey="id" textOverflow="wrap" />
              </section>
            )}
            {needsDescriptionRows.length > 0 && (
              <section aria-labelledby="admin-templates-needs-description-heading" className="console-template-group">
                <div className="console-template-group-heading">
                  <Heading id="admin-templates-needs-description-heading" level={3}>{copy.needsDescriptionGroup}</Heading>
                  <Text color="secondary" size="sm" type="supporting">{needsDescriptionRows.length}</Text>
                </div>
                <Table columns={columns} data={needsDescriptionRows} density="balanced" dividers="rows" hasHover idKey="id" textOverflow="wrap" />
              </section>
            )}
          </div>
        )}
      </VStack>
    </section>
  );
}

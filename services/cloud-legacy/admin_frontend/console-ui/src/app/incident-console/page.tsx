import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Layout, LayoutContent, LayoutHeader, LayoutPanel } from '@astryxdesign/core/Layout';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useMediaQuery } from '@astryxdesign/core/hooks';

export type AdminModuleId = 'support' | 'analytics' | 'communications';

export type AdminModuleCardCopy = {
  title: string;
  description: string;
  detail: string;
};

export type AdminModulePageCopy = {
  title: string;
  description: string;
  status: string;
  emptyTitle: string;
  unavailableDescription: string;
  filterLabel: string;
  allStatuses: string;
  activeStatus: string;
  resolvedStatus: string;
  createIncident: string;
  detailsHeading: string;
  cards: AdminModuleCardCopy[];
};

type AdminModuleStatusProps = {
  copy: AdminModulePageCopy;
  section: AdminModuleId;
};

/** Honest module shells for capabilities that still need a real authorized API. */
export function AdminModuleStatus({ copy, section }: AdminModuleStatusProps) {
  const isNarrow = useMediaQuery('(max-width: 1024px)');

  if (section === 'support') {
    const supportDetails = (
      <VStack gap={4}>
        <Heading level={3}>{copy.detailsHeading}</Heading>
        {copy.cards.map((card) => (
          <Card key={card.title} padding={3}>
            <VStack gap={2}>
              <Heading level={4}>{card.title}</Heading>
              <Text color="secondary" type="supporting">{card.description}</Text>
              <Text color="secondary" type="body">{card.detail}</Text>
            </VStack>
          </Card>
        ))}
      </VStack>
    );

    return (
      <section aria-labelledby={`admin-module-${section}-heading`} className="console-dashboard" data-console-section={section}>
        <Layout
          height="auto"
          header={(
            <LayoutHeader hasDivider>
              <VStack gap={3}>
                <HStack align="start" gap={3}>
                  <VStack gap={1}>
                    <Heading accessibilityLevel={1} id={`admin-module-${section}-heading`} level={2}>{copy.title}</Heading>
                    <Text color="secondary" type="body">{copy.description}</Text>
                  </VStack>
                  <StatusDot label={copy.status} variant="warning" />
                </HStack>
                <HStack align="center" gap={3} wrap="wrap">
                  <SegmentedControl
                    disabledMessage={copy.status}
                    isDisabled
                    label={copy.filterLabel}
                    onChange={() => undefined}
                    size="sm"
                    value="all"
                  >
                    <SegmentedControlItem label={copy.allStatuses} value="all" />
                    <SegmentedControlItem label={copy.activeStatus} value="active" />
                    <SegmentedControlItem label={copy.resolvedStatus} value="resolved" />
                  </SegmentedControl>
                  <Button isDisabled label={copy.createIncident} size="sm" tooltip={copy.status} />
                </HStack>
              </VStack>
            </LayoutHeader>
          )}
          content={(
            <LayoutContent padding={4} role="main">
              <VStack gap={5}>
                <EmptyState
                  description={copy.unavailableDescription}
                  headingLevel={2}
                  title={copy.emptyTitle}
                />
                {isNarrow && supportDetails}
              </VStack>
            </LayoutContent>
          )}
          end={isNarrow ? undefined : (
            <LayoutPanel label={copy.detailsHeading} padding={4} role="complementary">
              {supportDetails}
            </LayoutPanel>
          )}
        />
      </section>
    );
  }

  return (
    <section aria-labelledby={`admin-module-${section}-heading`} className="console-dashboard" data-console-section={section}>
      <VStack gap={5}>
        <div className="console-dashboard-intro">
          <Heading accessibilityLevel={1} id={`admin-module-${section}-heading`} level={2}>{copy.title}</Heading>
          <Text color="secondary" type="body">{copy.description}</Text>
        </div>
        <div className="console-dashboard-service-grid">
          {copy.cards.map((card) => (
            <Card className="console-dashboard-service" key={card.title} padding={4}>
              <VStack gap={3}>
                <Text color="secondary" type="label">{copy.status}</Text>
                <Heading level={3}>{card.title}</Heading>
                <Text color="secondary" type="body">{card.description}</Text>
                <EmptyState description={card.detail} headingLevel={4} isCompact title={copy.emptyTitle} />
              </VStack>
            </Card>
          ))}
        </div>
      </VStack>
    </section>
  );
}

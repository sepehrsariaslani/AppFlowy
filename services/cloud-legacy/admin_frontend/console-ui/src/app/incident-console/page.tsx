import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Layout, LayoutContent, LayoutHeader, LayoutPanel } from '@astryxdesign/core/Layout';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { Plus } from 'lucide-react';

export type AdminModuleId = 'support' | 'analytics' | 'communications';

export type AdminModuleCardCopy = {
  title: string;
  description: string;
  detail: string;
};

export type AdminSupportConsoleCopy = {
  unavailableDescription: string;
  filterLabel: string;
  allStatuses: string;
  activeStatus: string;
  resolvedStatus: string;
  createIncident: string;
  detailsHeading: string;
};

export type AdminAnalyticsEventCopy = {
  name: string;
  description: string;
};

export type AdminAnalyticsConsoleCopy = {
  rangeLabel: string;
  last7Days: string;
  last30Days: string;
  last90Days: string;
  groupLabel: string;
  groupRoute: string;
  groupPlacement: string;
  groupControl: string;
  groupEvent: string;
  pendingValue: string;
  privacyTitle: string;
  privacyDescription: string;
  eventsTitle: string;
  events: AdminAnalyticsEventCopy[];
};

export type AdminCommunicationsConsoleCopy = {
  unavailableDescription: string;
  channelLabel: string;
  smsChannel: string;
  emailChannel: string;
  outboxChannel: string;
  addProvider: string;
  detailsHeading: string;
};

export type AdminModulePageCopy = {
  title: string;
  description: string;
  status: string;
  emptyTitle: string;
  cards: AdminModuleCardCopy[];
  support?: AdminSupportConsoleCopy;
  analytics?: AdminAnalyticsConsoleCopy;
  communications?: AdminCommunicationsConsoleCopy;
};

type AdminModuleStatusProps = {
  copy: AdminModulePageCopy;
  section: AdminModuleId;
};

/** Honest module shells for capabilities that still need a real authorized API. */
export function AdminModuleStatus({ copy, section }: AdminModuleStatusProps) {
  const isNarrow = useMediaQuery('(max-width: 1024px)');

  if (section === 'support' && copy.support) {
    const supportCopy = copy.support;
    const supportDetails = (
      <VStack gap={4}>
        <Heading level={3}>{supportCopy.detailsHeading}</Heading>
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
                    label={supportCopy.filterLabel}
                    onChange={() => undefined}
                    size="sm"
                    value="all"
                  >
                    <SegmentedControlItem label={supportCopy.allStatuses} value="all" />
                    <SegmentedControlItem label={supportCopy.activeStatus} value="active" />
                    <SegmentedControlItem label={supportCopy.resolvedStatus} value="resolved" />
                  </SegmentedControl>
                  <Button icon={<Plus aria-hidden="true" size={16} />} isDisabled label={supportCopy.createIncident} size="sm" tooltip={copy.status} />
                </HStack>
              </VStack>
            </LayoutHeader>
          )}
          content={(
            <LayoutContent padding={4} role="main">
              <VStack gap={5}>
                <EmptyState
                  description={supportCopy.unavailableDescription}
                  headingLevel={2}
                  title={copy.emptyTitle}
                />
                {isNarrow && supportDetails}
              </VStack>
            </LayoutContent>
          )}
          end={isNarrow ? undefined : (
            <LayoutPanel label={supportCopy.detailsHeading} padding={4} role="complementary">
              {supportDetails}
            </LayoutPanel>
          )}
        />
      </section>
    );
  }

  if (section === 'analytics' && copy.analytics) {
    const analyticsCopy = copy.analytics;
    const privacyDetails = (
      <VStack gap={4}>
        <VStack gap={2}>
          <Heading level={3}>{analyticsCopy.privacyTitle}</Heading>
          <Text color="secondary" type="body">{analyticsCopy.privacyDescription}</Text>
        </VStack>
        <VStack gap={2}>
          <Heading level={4}>{analyticsCopy.eventsTitle}</Heading>
          {analyticsCopy.events.map((event) => (
            <Card key={event.name} padding={3}>
              <VStack gap={1}>
                <Text type="label"><code dir="ltr">{event.name}</code></Text>
                <Text color="secondary" type="supporting">{event.description}</Text>
              </VStack>
            </Card>
          ))}
        </VStack>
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
                    label={analyticsCopy.rangeLabel}
                    onChange={() => undefined}
                    size="sm"
                    value="30d"
                  >
                    <SegmentedControlItem label={analyticsCopy.last7Days} value="7d" />
                    <SegmentedControlItem label={analyticsCopy.last30Days} value="30d" />
                    <SegmentedControlItem label={analyticsCopy.last90Days} value="90d" />
                  </SegmentedControl>
                  <SegmentedControl
                    disabledMessage={copy.status}
                    isDisabled
                    label={analyticsCopy.groupLabel}
                    onChange={() => undefined}
                    size="sm"
                    value="route"
                  >
                    <SegmentedControlItem label={analyticsCopy.groupRoute} value="route" />
                    <SegmentedControlItem label={analyticsCopy.groupPlacement} value="placement" />
                    <SegmentedControlItem label={analyticsCopy.groupControl} value="control" />
                    <SegmentedControlItem label={analyticsCopy.groupEvent} value="event" />
                  </SegmentedControl>
                </HStack>
              </VStack>
            </LayoutHeader>
          )}
          content={(
            <LayoutContent padding={4} role="main">
              <VStack gap={5}>
                <div aria-label={copy.title} className="console-dashboard-metrics" role="group">
                  {copy.cards.map((card) => (
                    <Card className="console-dashboard-metric" key={card.title} padding={4}>
                      <VStack gap={2}>
                        <Text color="secondary" type="supporting">{card.title}</Text>
                        <Heading className="console-dashboard-metric-value" level={3}>{analyticsCopy.pendingValue}</Heading>
                        <Text color="secondary" type="supporting">{card.description}</Text>
                      </VStack>
                    </Card>
                  ))}
                </div>
                <EmptyState description={copy.cards.map((card) => card.detail).join(' ')} headingLevel={2} title={copy.emptyTitle} />
                {isNarrow && privacyDetails}
              </VStack>
            </LayoutContent>
          )}
          end={isNarrow ? undefined : (
            <LayoutPanel label={analyticsCopy.privacyTitle} padding={4} role="complementary">
              {privacyDetails}
            </LayoutPanel>
          )}
        />
      </section>
    );
  }

  if (section === 'communications' && copy.communications) {
    const communicationsCopy = copy.communications;
    const channelDetails = (
      <VStack gap={4}>
        <Heading level={3}>{communicationsCopy.detailsHeading}</Heading>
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
                    label={communicationsCopy.channelLabel}
                    onChange={() => undefined}
                    size="sm"
                    value="email"
                  >
                    <SegmentedControlItem label={communicationsCopy.smsChannel} value="sms" />
                    <SegmentedControlItem label={communicationsCopy.emailChannel} value="email" />
                    <SegmentedControlItem label={communicationsCopy.outboxChannel} value="outbox" />
                  </SegmentedControl>
                  <Button icon={<Plus aria-hidden="true" size={16} />} isDisabled label={communicationsCopy.addProvider} size="sm" tooltip={copy.status} />
                </HStack>
              </VStack>
            </LayoutHeader>
          )}
          content={(
            <LayoutContent padding={4} role="main">
              <VStack gap={5}>
                <EmptyState
                  description={communicationsCopy.unavailableDescription}
                  headingLevel={2}
                  title={copy.emptyTitle}
                />
                {isNarrow && channelDetails}
              </VStack>
            </LayoutContent>
          )}
          end={isNarrow ? undefined : (
            <LayoutPanel label={communicationsCopy.detailsHeading} padding={4} role="complementary">
              {channelDetails}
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

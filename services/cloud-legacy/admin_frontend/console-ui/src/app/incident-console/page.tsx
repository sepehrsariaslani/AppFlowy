import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/Stack';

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
  cards: AdminModuleCardCopy[];
};

type AdminModuleStatusProps = {
  copy: AdminModulePageCopy;
  section: AdminModuleId;
};

/** Honest module shells for capabilities that still need a real authorized API. */
export function AdminModuleStatus({ copy, section }: AdminModuleStatusProps) {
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

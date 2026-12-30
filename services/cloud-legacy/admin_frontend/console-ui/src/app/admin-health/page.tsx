import { useEffect } from 'react';

import { Card } from '@astryxdesign/core/Card';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';

export type AdminHealthCheck = {
  id: string;
  name: string;
  status: string;
  detail: string;
  responseTimeHtml: string;
  actionsHtml?: string;
  isHealthy: boolean;
};

export type AdminHealthModel = {
  title: string;
  description: string;
  checks: AdminHealthCheck[];
};

export type AdminHealthCopy = {
  available: string;
  needsAttention: string;
  checked: string;
  unavailableTitle: string;
  unavailableStatus: string;
  hostMetricsTitle: string;
  hostMetricsDescription: string;
  auditTitle: string;
  auditDescription: string;
  servicesTitle: string;
  servicesDescription: string;
  backupsTitle: string;
  backupsDescription: string;
};

export function readAdminHealth(section: HTMLElement): AdminHealthModel | null {
  if (section.dataset.consoleSection !== 'health') return null;
  const heading = section.querySelector<HTMLElement>(':scope > h2');
  if (!heading) return null;
  const description = [...section.children]
    .find((child) => child.tagName === 'P')?.textContent?.trim() ?? '';
  const checks = [...section.querySelectorAll<HTMLLIElement>('.admin-health-list > li')]
    .map((item, index): AdminHealthCheck => ({
      id: `health-${index}`,
      name: item.querySelector('.admin-health-heading h3')?.textContent?.trim() ?? '',
      status: item.querySelector('.admin-health-status')?.textContent?.trim() ?? '',
      detail: [...item.querySelectorAll('p')].find((paragraph) => !paragraph.classList.contains('admin-health-latency'))?.textContent?.trim() ?? '',
      responseTimeHtml: item.querySelector('.admin-health-latency')?.innerHTML ?? '',
      actionsHtml: [item.querySelector('.admin-user-form'), item.querySelector('#admin-email-test-result')]
        .filter((element): element is HTMLElement => element instanceof HTMLElement)
        .map((element) => element.outerHTML)
        .join(''),
      isHealthy: item.dataset.healthState === 'healthy',
    }));
  return { title: heading.textContent?.trim() ?? '', description, checks };
}

export function AdminHealth({ copy, model }: { copy: AdminHealthCopy; model: AdminHealthModel }) {
  useEffect(() => {
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    const root = document.querySelector<HTMLElement>('[data-console-section="health"]');
    if (root) htmx?.process(root);
  }, [model]);

  const availableCount = model.checks.filter((check) => check.isHealthy).length;
  const needsAttentionCount = model.checks.length - availableCount;

  return (
    <section aria-labelledby="admin-health-heading" className="console-health" data-console-section="health">
      <VStack gap={5}>
        <div className="console-health-intro">
          <Heading accessibilityLevel={1} id="admin-health-heading" level={2}>{model.title}</Heading>
          {model.description && <Text color="secondary" type="body">{model.description}</Text>}
        </div>
        {model.checks.length > 0 && (
          <div aria-label={model.title} className="console-health-summary" role="group">
            <Card className="console-health-summary-card" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.available}</Text>
                <Heading className="console-health-summary-value" level={2}>{availableCount}</Heading>
              </VStack>
            </Card>
            <Card className="console-health-summary-card" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.needsAttention}</Text>
                <Heading className="console-health-summary-value" level={2}>{needsAttentionCount}</Heading>
              </VStack>
            </Card>
            <Card className="console-health-summary-card" padding={4}>
              <VStack gap={2}>
                <Text color="secondary" type="supporting">{copy.checked}</Text>
                <Heading className="console-health-summary-value" level={2}>{model.checks.length}</Heading>
              </VStack>
            </Card>
          </div>
        )}
        <div aria-label={model.title} className="console-health-grid" role="list">
          {model.checks.map((check) => (
            <Card className="console-health-card" key={check.id} padding={4}>
              <VStack gap={3}>
                <HStack align="start" gap={2}>
                  <StatusDot label={check.status} variant={check.isHealthy ? 'success' : 'error'} />
                  <div className="console-health-card-heading">
                    <Heading level={3}>{check.name}</Heading>
                    <Text color="secondary" type="supporting">{check.status}</Text>
                  </div>
                </HStack>
                {check.detail && <Text color="secondary" type="body">{check.detail}</Text>}
                {check.responseTimeHtml && (
                  <Text color="secondary" size="sm" type="supporting">
                    <span dangerouslySetInnerHTML={{ __html: check.responseTimeHtml }} />
                  </Text>
                )}
                {check.actionsHtml && <div dangerouslySetInnerHTML={{ __html: check.actionsHtml }} />}
              </VStack>
            </Card>
          ))}
        </div>
        <section aria-labelledby="admin-health-unavailable-heading" className="console-health-limitations">
          <div className="console-health-intro">
            <Heading id="admin-health-unavailable-heading" level={3}>{copy.unavailableTitle}</Heading>
            <Text color="secondary" type="body">{copy.unavailableStatus}</Text>
          </div>
          <div className="console-health-grid" role="list">
            <Card className="console-health-card" padding={4} role="listitem">
              <VStack gap={2}>
                <Heading level={4}>{copy.hostMetricsTitle}</Heading>
                <Text color="secondary" type="body">{copy.hostMetricsDescription}</Text>
              </VStack>
            </Card>
            <Card className="console-health-card" padding={4} role="listitem">
              <VStack gap={2}>
                <Heading level={4}>{copy.auditTitle}</Heading>
                <Text color="secondary" type="body">{copy.auditDescription}</Text>
              </VStack>
            </Card>
            <Card className="console-health-card" padding={4} role="listitem">
              <VStack gap={2}>
                <Heading level={4}>{copy.servicesTitle}</Heading>
                <Text color="secondary" type="body">{copy.servicesDescription}</Text>
              </VStack>
            </Card>
            <Card className="console-health-card" padding={4} role="listitem">
              <VStack gap={2}>
                <Heading level={4}>{copy.backupsTitle}</Heading>
                <Text color="secondary" type="body">{copy.backupsDescription}</Text>
              </VStack>
            </Card>
          </div>
        </section>
      </VStack>
    </section>
  );
}

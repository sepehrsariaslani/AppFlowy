import { useEffect, useState } from 'react';

import { Card } from '@astryxdesign/core/Card';
import { Button } from '@astryxdesign/core/Button';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/Stack';
import { ExternalLink } from 'lucide-react';

export type AdminMetric = { id: string; label: string; value: string };
export type AdminService = { id: string; name: string; description: string; href: string; action: string };
export type AdminDashboardAnalyticsCopy = {
  title: string;
  description: string;
  pageViews: string;
  impressions: string;
  clicks: string;
  loading: string;
  unavailable: string;
  retry: string;
  details: string;
};

export type AdminDashboardProps = {
  section: string;
  title: string;
  description: string;
  metrics: AdminMetric[];
  serviceHeading: string;
  serviceDescription: string;
  services: AdminService[];
  analyticsUrl: string;
  analyticsCopy: AdminDashboardAnalyticsCopy;
  onOpenAnalytics: () => void;
};

type AnalyticsTotals = { page_views: number; impressions: number; clicks: number };

function isAnalyticsTotals(value: unknown): value is AnalyticsTotals {
  if (!value || typeof value !== 'object') return false;
  const totals = value as Record<string, unknown>;
  return ['page_views', 'impressions', 'clicks'].every((key) => (
    typeof totals[key] === 'number' && Number.isFinite(totals[key]) && (totals[key] as number) >= 0
  ));
}

function analyticsEndpoint(url: string) {
  return `${url}${url.includes('?') ? '&' : '?'}days=7&group=event`;
}

function AdminDashboardAnalytics({ analyticsUrl, copy, onOpenAnalytics }: {
  analyticsUrl: string;
  copy: AdminDashboardAnalyticsCopy;
  onOpenAnalytics: () => void;
}) {
  const [totals, setTotals] = useState<AnalyticsTotals | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12_000);
    let active = true;
    setStatus('loading');

    void fetch(analyticsEndpoint(analyticsUrl), {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Analytics request failed (${response.status})`);
        const payload = await response.json() as { data?: { totals?: unknown } };
        if (!isAnalyticsTotals(payload?.data?.totals)) throw new Error('Analytics response is incomplete');
        if (!controller.signal.aborted) {
          setTotals(payload.data.totals);
          setStatus('ready');
        }
      })
      .catch(() => {
        if (active) {
          setTotals(null);
          setStatus('unavailable');
        }
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [analyticsUrl, attempt]);

  const locale = document.documentElement.lang === 'en' ? 'en-US' : 'fa-IR';
  const formatter = new Intl.NumberFormat(locale);
  const values = [
    { label: copy.pageViews, value: totals?.page_views },
    { label: copy.impressions, value: totals?.impressions },
    { label: copy.clicks, value: totals?.clicks },
  ];

  return (
    <section aria-labelledby="admin-dashboard-analytics-heading" className="console-dashboard-analytics">
      <div className="console-dashboard-analytics-header">
        <div>
          <Heading id="admin-dashboard-analytics-heading" level={3}>{copy.title}</Heading>
          {copy.description && <Text color="secondary" size="sm" type="supporting">{copy.description}</Text>}
        </div>
        <Button label={copy.details} onClick={onOpenAnalytics} size="sm" variant="secondary" />
      </div>
      {status === 'unavailable' && <Text role="status" type="body">{copy.unavailable}</Text>}
      <div aria-label={copy.title} className="console-dashboard-metrics" role="group">
        {values.map((metric) => (
          <Card className="console-dashboard-metric" key={metric.label} padding={4}>
            <VStack gap={2}>
              <Text color="secondary" type="supporting">{metric.label}</Text>
              <Heading className="console-dashboard-metric-value" level={3}>
                {status === 'loading' ? '—' : status === 'unavailable' ? '—' : formatter.format(metric.value ?? 0)}
              </Heading>
            </VStack>
          </Card>
        ))}
      </div>
      {status === 'loading' && <Text color="secondary" role="status" type="supporting">{copy.loading}</Text>}
      {status === 'unavailable' && (
        <Button label={copy.retry} onClick={() => setAttempt((value) => value + 1)} size="sm" variant="secondary" />
      )}
    </section>
  );
}

export function AdminDashboard({
  section,
  title,
  description,
  metrics,
  serviceHeading,
  serviceDescription,
  services,
  analyticsUrl,
  analyticsCopy,
  onOpenAnalytics,
}: AdminDashboardProps) {
  return (
    <section aria-labelledby="admin-dashboard-heading" className="console-dashboard" data-console-section={section}>
      <VStack gap={5}>
        <div className="console-dashboard-intro">
          <Heading accessibilityLevel={1} id="admin-dashboard-heading" level={2}>{title}</Heading>
          {description && <Text color="secondary" type="body">{description}</Text>}
        </div>

        {metrics.length > 0 && (
          <div aria-label={title} className="console-dashboard-metrics" role="group">
            {metrics.map((metric) => (
              <Card className="console-dashboard-metric" key={metric.id} padding={4}>
                <VStack gap={2}>
                  <Text color="secondary" type="supporting">{metric.label}</Text>
                  <Heading className="console-dashboard-metric-value" level={2}>{metric.value}</Heading>
                </VStack>
              </Card>
            ))}
          </div>
        )}

        <AdminDashboardAnalytics analyticsUrl={analyticsUrl} copy={analyticsCopy} onOpenAnalytics={onOpenAnalytics} />

        {services.length > 0 && (
          <section aria-labelledby="admin-services-heading" className="console-dashboard-services">
            <div className="console-dashboard-subheading">
              <Heading id="admin-services-heading" level={3}>{serviceHeading}</Heading>
              {serviceDescription && <Text color="secondary" size="sm" type="supporting">{serviceDescription}</Text>}
            </div>
            <div className="console-dashboard-service-grid">
              {services.map((service) => (
                <Card className="console-dashboard-service" key={service.id} padding={4}>
                  <VStack gap={3}>
                    <VStack gap={1}>
                      <Heading level={4}>{service.name}</Heading>
                      <Text color="secondary" type="body">{service.description}</Text>
                    </VStack>
                    {service.href && <Button href={service.href} icon={<ExternalLink aria-hidden="true" size={16} />} label={service.action} size="sm" variant="secondary" />}
                  </VStack>
                </Card>
              ))}
            </div>
          </section>
        )}
      </VStack>
    </section>
  );
}

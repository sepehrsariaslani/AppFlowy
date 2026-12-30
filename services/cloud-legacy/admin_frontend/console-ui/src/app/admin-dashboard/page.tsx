import { Card } from '@astryxdesign/core/Card';
import { Button } from '@astryxdesign/core/Button';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/Stack';
import { ExternalLink } from 'lucide-react';

export type AdminMetric = { id: string; label: string; value: string };
export type AdminService = { id: string; name: string; description: string; href: string; action: string };

export type AdminDashboardProps = {
  section: string;
  title: string;
  description: string;
  metrics: AdminMetric[];
  serviceHeading: string;
  serviceDescription: string;
  services: AdminService[];
};

export function AdminDashboard({
  section,
  title,
  description,
  metrics,
  serviceHeading,
  serviceDescription,
  services,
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

import { useEffect, useState } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Layout, LayoutContent, LayoutHeader, LayoutPanel } from '@astryxdesign/core/Layout';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { TextArea } from '@astryxdesign/core/TextArea';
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
  emptyDescription: string;
  filterLabel: string;
  allStatuses: string;
  openStatus: string;
  inProgressStatus: string;
  resolvedStatus: string;
  closedStatus: string;
  detailsHeading: string;
  loading: string;
  failed: string;
  noTickets: string;
  selectTicket: string;
  requesterLabel: string;
  categoryLabel: string;
  categoryBug: string;
  categoryQuestion: string;
  categoryBilling: string;
  categoryOther: string;
  adminSender: string;
  updatedLabel: string;
  replyLabel: string;
  replyPlaceholder: string;
  sendReply: string;
  statusLabel: string;
  replyRequired: string;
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
  loading: string;
  failed: string;
  noRows: string;
  breakdownTitle: string;
  pageViewsLabel: string;
  impressionsLabel: string;
  clicksLabel: string;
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
  analyticsUrl: string;
  supportUrl: string;
};

/** Console modules use their real API when available and keep unavailable services explicit. */
export function AdminModuleStatus({ copy, section, analyticsUrl, supportUrl }: AdminModuleStatusProps) {
  const isNarrow = useMediaQuery('(max-width: 1024px)');

  if (section === 'support' && copy.support) {
    return <AdminSupportModule copy={copy} supportUrl={supportUrl} />;
  }

  if (section === 'analytics' && copy.analytics) {
    return <AdminAnalyticsModule analyticsUrl={analyticsUrl} copy={copy} />;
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

type SupportStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
type SupportTicket = {
  ticket_id: string;
  requester_email: string;
  requester_name?: string;
  category: string;
  subject: string;
  status: SupportStatus;
  created_at: string;
  updated_at: string;
  latest_message?: string;
};
type SupportMessage = {
  message_id: string;
  sender_type: 'user' | 'admin';
  sender_email: string;
  body: string;
  created_at: string;
};
type SupportTicketDetail = SupportTicket & { messages: SupportMessage[] };

function AdminSupportModule({ copy, supportUrl }: { copy: AdminModulePageCopy; supportUrl: string }) {
  const supportCopy = copy.support!;
  const isNarrow = useMediaQuery('(max-width: 1024px)');
  const [filter, setFilter] = useState<'all' | SupportStatus>('all');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<SupportTicketDetail | null>(null);
  const [reply, setReply] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setHasFailed(false);
    void fetch(`${supportUrl}?status=${filter}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('support_unavailable');
        const payload = await response.json() as { data?: SupportTicket[] };
        if (!Array.isArray(payload.data)) throw new Error('support_invalid_response');
        return payload.data;
      })
      .then((rows) => {
        if (!controller.signal.aborted) {
          setTickets(rows);
          setSelectedId((current) => rows.some((ticket) => ticket.ticket_id === current) ? current : rows[0]?.ticket_id ?? '');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setHasFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [filter, supportUrl]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    setDetail(null);
    void fetch(`${supportUrl}/${encodeURIComponent(selectedId)}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('support_ticket_unavailable');
        const payload = await response.json() as { data?: SupportTicketDetail };
        if (!payload.data || !Array.isArray(payload.data.messages)) throw new Error('support_ticket_invalid_response');
        return payload.data;
      })
      .then((ticket) => {
        if (!controller.signal.aborted) setDetail(ticket);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHasFailed(true);
      });
    return () => controller.abort();
  }, [selectedId, supportUrl]);

  const saveStatus = async (status: SupportStatus) => {
    if (!selectedId || isSaving) return;
    setIsSaving(true);
    setNotice('');
    try {
      const response = await fetch(`${supportUrl}/${encodeURIComponent(selectedId)}/status`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error('support_status_failed');
      const ticket = await response.json() as { data?: { status: SupportStatus } };
      if (!ticket.data?.status) throw new Error('support_status_invalid');
      setDetail((current) => current ? { ...current, status: ticket.data!.status } : current);
      setTickets((current) => current.map((item) => item.ticket_id === selectedId ? { ...item, status: ticket.data!.status } : item));
    } catch {
      setNotice(supportCopy.failed);
    } finally {
      setIsSaving(false);
    }
  };

  const sendReply = async () => {
    const message = reply.trim();
    if (!selectedId || message.length < 2 || isSaving) {
      setNotice(supportCopy.replyRequired);
      return;
    }
    setIsSaving(true);
    setNotice('');
    try {
      const response = await fetch(`${supportUrl}/${encodeURIComponent(selectedId)}/messages`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      if (!response.ok) throw new Error('support_reply_failed');
      setReply('');
      const refreshed = await fetch(`${supportUrl}/${encodeURIComponent(selectedId)}`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!refreshed.ok) throw new Error('support_ticket_unavailable');
      const payload = await refreshed.json() as { data?: SupportTicketDetail };
      if (!payload.data?.messages) throw new Error('support_ticket_invalid_response');
      setDetail(payload.data);
      setTickets((current) => current.map((item) => item.ticket_id === selectedId
        ? { ...item, status: payload.data!.status, updated_at: payload.data!.updated_at, latest_message: message }
        : item));
    } catch {
      setNotice(supportCopy.failed);
    } finally {
      setIsSaving(false);
    }
  };

  const statusLabel = (status: SupportStatus) => ({
    open: supportCopy.openStatus,
    in_progress: supportCopy.inProgressStatus,
    resolved: supportCopy.resolvedStatus,
    closed: supportCopy.closedStatus,
  })[status];
  const categoryLabel = (category: string) => ({
    bug: supportCopy.categoryBug,
    question: supportCopy.categoryQuestion,
    billing: supportCopy.categoryBilling,
    other: supportCopy.categoryOther,
  })[category as 'bug' | 'question' | 'billing' | 'other'] ?? supportCopy.categoryOther;
  const dateLabel = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(document.documentElement.lang === 'en' ? 'en-US' : 'fa-IR-u-ca-persian', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };
  const detailPanel = (
    <VStack gap={4}>
      {detail ? (
        <>
          <VStack gap={2}>
            <HStack align="start" justify="between" gap={2} wrap="wrap">
              <Heading level={3}>{detail.subject}</Heading>
              <StatusDot label={statusLabel(detail.status)} variant={detail.status === 'resolved' || detail.status === 'closed' ? 'success' : 'warning'} />
            </HStack>
            <Text color="secondary" type="supporting">{supportCopy.requesterLabel}: <bdi dir="ltr">{detail.requester_name || detail.requester_email}</bdi></Text>
            <Text color="secondary" type="supporting">{supportCopy.categoryLabel}: {categoryLabel(detail.category)}</Text>
          </VStack>
          <VStack gap={2}>
            <Text type="label">{supportCopy.statusLabel}</Text>
            <HStack gap={2} wrap="wrap">
              {(['open', 'in_progress', 'resolved', 'closed'] as const).map((status) => (
                <Button
                  isDisabled={isSaving || detail.status === status}
                  key={status}
                  label={statusLabel(status)}
                  onClick={() => void saveStatus(status)}
                  size="sm"
                  variant={detail.status === status ? 'primary' : 'secondary'}
                />
              ))}
            </HStack>
          </VStack>
          <VStack gap={3}>
            {detail.messages.map((message) => (
              <Card key={message.message_id} padding={3}>
                <VStack gap={2}>
                  <HStack align="start" justify="between" gap={2} wrap="wrap">
                    <Text type="label">{message.sender_type === 'admin' ? supportCopy.adminSender : supportCopy.requesterLabel}</Text>
                    <Text color="secondary" type="supporting">{dateLabel(message.created_at)}</Text>
                  </HStack>
                  <Text color="secondary" type="body"><span className="console-support-message">{message.body}</span></Text>
                </VStack>
              </Card>
            ))}
          </VStack>
          <VStack gap={2}>
            <TextArea
              isDisabled={isSaving}
              label={supportCopy.replyLabel}
              maxLength={8000}
              onChange={setReply}
              placeholder={supportCopy.replyPlaceholder}
              rows={4}
              value={reply}
            />
            {notice && <div role="status"><Text color="secondary" type="supporting">{notice}</Text></div>}
            <Button isDisabled={isSaving || reply.trim().length < 2} isLoading={isSaving} label={supportCopy.sendReply} onClick={() => void sendReply()} size="sm" />
          </VStack>
        </>
      ) : <Text color="secondary" type="body">{isLoading ? supportCopy.loading : supportCopy.selectTicket}</Text>}
      {copy.cards[1] && (
        <Card padding={3}>
          <VStack gap={2}>
            <Heading level={4}>{copy.cards[1].title}</Heading>
            <Text color="secondary" type="supporting">{copy.cards[1].description}</Text>
            <Text color="secondary" type="body">{copy.cards[1].detail}</Text>
          </VStack>
        </Card>
      )}
    </VStack>
  );

  return (
    <section aria-labelledby="admin-module-support-heading" className="console-dashboard" data-console-section="support">
      <Layout
        height="auto"
        header={(
          <LayoutHeader hasDivider>
            <VStack gap={3}>
              <HStack align="start" gap={3}>
                <VStack gap={1}>
                  <Heading accessibilityLevel={1} id="admin-module-support-heading" level={2}>{copy.title}</Heading>
                  <Text color="secondary" type="body">{copy.description}</Text>
                </VStack>
                <StatusDot label={hasFailed ? supportCopy.failed : copy.status} variant={hasFailed ? 'error' : isLoading ? 'warning' : 'success'} />
              </HStack>
              <div role="group" aria-label={supportCopy.filterLabel}>
                <HStack align="center" gap={2} wrap="wrap">
                  {([
                    ['all', supportCopy.allStatuses],
                    ['open', supportCopy.openStatus],
                    ['in_progress', supportCopy.inProgressStatus],
                    ['resolved', supportCopy.resolvedStatus],
                    ['closed', supportCopy.closedStatus],
                  ] as const).map(([value, label]) => (
                    <Button key={value} label={label} onClick={() => setFilter(value)} size="sm" variant={filter === value ? 'primary' : 'secondary'} />
                  ))}
                </HStack>
              </div>
            </VStack>
          </LayoutHeader>
        )}
        content={(
          <LayoutContent padding={4} role="main">
            {hasFailed ? <EmptyState description={supportCopy.unavailableDescription} headingLevel={2} title={supportCopy.failed} />
              : !tickets.length && !isLoading ? <EmptyState description={supportCopy.emptyDescription} headingLevel={2} title={supportCopy.noTickets} />
                : <VStack gap={3}>
                  {tickets.map((ticket) => (
                    <button
                      aria-current={selectedId === ticket.ticket_id ? 'true' : undefined}
                      className="console-support-ticket"
                      key={ticket.ticket_id}
                      onClick={() => { setSelectedId(ticket.ticket_id); setNotice(''); }}
                      type="button"
                    >
                      <Card padding={3}>
                        <VStack gap={2}>
                          <HStack align="start" justify="between" gap={3} wrap="wrap">
                            <Heading level={4}>{ticket.subject}</Heading>
                            <StatusDot label={statusLabel(ticket.status)} variant={ticket.status === 'resolved' || ticket.status === 'closed' ? 'success' : 'warning'} />
                          </HStack>
                          <Text color="secondary" type="supporting"><bdi dir="ltr">{ticket.requester_email}</bdi></Text>
                          <Text color="secondary" type="supporting">{supportCopy.updatedLabel}: {dateLabel(ticket.updated_at)}</Text>
                          {ticket.latest_message && <Text color="secondary" type="body">{ticket.latest_message}</Text>}
                        </VStack>
                      </Card>
                    </button>
                  ))}
                </VStack>}
          </LayoutContent>
        )}
        end={isNarrow ? undefined : (
          <LayoutPanel label={supportCopy.detailsHeading} padding={4} role="complementary">
            {detailPanel}
          </LayoutPanel>
        )}
      />
      {isNarrow && detail && <div className="console-support-detail-narrow">{detailPanel}</div>}
    </section>
  );
}

type AnalyticsGroup = 'route' | 'placement' | 'control' | 'event';
type AnalyticsRow = { key: string; page_views: string; impressions: string; clicks: string };
type AnalyticsSummary = {
  totals: { page_views: string; impressions: string; clicks: string };
  rows: AnalyticsRow[];
};

function safeCount(value: unknown): string {
  const count = Number(value);
  if (!Number.isFinite(count) || count < 0) return '0';
  if (!Number.isSafeInteger(count) && typeof value === 'string' && /^\d+$/.test(value)) return value;
  return new Intl.NumberFormat(document.documentElement.lang === 'en' ? 'en-US' : 'fa-IR').format(count);
}

function AdminAnalyticsModule({
  analyticsUrl,
  copy,
}: {
  analyticsUrl: string;
  copy: AdminModulePageCopy;
}) {
  const analyticsCopy = copy.analytics!;
  const isNarrow = useMediaQuery('(max-width: 1024px)');
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [group, setGroup] = useState<AnalyticsGroup>('route');
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setHasFailed(false);
    setSummary(null);
    void fetch(`${analyticsUrl}?days=${days}&group=${group}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('analytics_unavailable');
        const payload = await response.json() as { data?: AnalyticsSummary };
        if (!payload.data?.totals || !Array.isArray(payload.data.rows)) throw new Error('analytics_invalid_response');
        return payload.data;
      })
      .then((data) => {
        if (!controller.signal.aborted) setSummary(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHasFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [analyticsUrl, days, group]);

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
  const metrics = [
    { title: analyticsCopy.pageViewsLabel, value: summary?.totals.page_views },
    { title: analyticsCopy.impressionsLabel, value: summary?.totals.impressions },
    { title: analyticsCopy.clicksLabel, value: summary?.totals.clicks },
  ];
  const statusLabel = hasFailed ? analyticsCopy.failed : copy.status;
  const statusVariant = hasFailed ? 'error' as const : isLoading ? 'warning' as const : 'success' as const;

  return (
    <section aria-labelledby="admin-module-analytics-heading" className="console-dashboard" data-console-section="analytics">
      <Layout
        height="auto"
        header={(
          <LayoutHeader hasDivider>
            <VStack gap={3}>
              <HStack align="start" gap={3}>
                <VStack gap={1}>
                  <Heading accessibilityLevel={1} id="admin-module-analytics-heading" level={2}>{copy.title}</Heading>
                  <Text color="secondary" type="body">{copy.description}</Text>
                </VStack>
                <StatusDot label={statusLabel} variant={statusVariant} />
              </HStack>
              <HStack align="center" gap={3} wrap="wrap">
                <SegmentedControl
                  label={analyticsCopy.rangeLabel}
                  onChange={(value) => setDays(Number(value.slice(0, -1)) as 7 | 30 | 90)}
                  size="sm"
                  value={`${days}d`}
                >
                  <SegmentedControlItem label={analyticsCopy.last7Days} value="7d" />
                  <SegmentedControlItem label={analyticsCopy.last30Days} value="30d" />
                  <SegmentedControlItem label={analyticsCopy.last90Days} value="90d" />
                </SegmentedControl>
                <SegmentedControl
                  label={analyticsCopy.groupLabel}
                  onChange={(value) => setGroup(value as AnalyticsGroup)}
                  size="sm"
                  value={group}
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
                {metrics.map((metric) => (
                  <Card className="console-dashboard-metric" key={metric.title} padding={4}>
                    <VStack gap={2}>
                      <Text color="secondary" type="supporting">{metric.title}</Text>
                      <Heading className="console-dashboard-metric-value" level={3}>
                        {isLoading ? analyticsCopy.loading : hasFailed ? analyticsCopy.pendingValue : safeCount(metric.value)}
                      </Heading>
                    </VStack>
                  </Card>
                ))}
              </div>
              {isLoading ? (
                <Text color="secondary" type="body">{analyticsCopy.loading}</Text>
              ) : hasFailed ? (
                <EmptyState description={analyticsCopy.failed} headingLevel={2} title={copy.emptyTitle} />
              ) : summary?.rows.length ? (
                <section aria-labelledby="admin-analytics-breakdown-heading" className="console-analytics-breakdown">
                  <Heading id="admin-analytics-breakdown-heading" level={3}>{analyticsCopy.breakdownTitle}</Heading>
                  <div className="console-analytics-rows" role="list">
                    {summary.rows.map((row) => (
                      <Card key={`${group}-${row.key}`} padding={3} role="listitem">
                        <VStack gap={3}>
                          <Text type="label"><code dir="ltr">{row.key}</code></Text>
                          <HStack gap={3} wrap="wrap">
                            <Text color="secondary" type="supporting">{analyticsCopy.pageViewsLabel}: {safeCount(row.page_views)}</Text>
                            <Text color="secondary" type="supporting">{analyticsCopy.impressionsLabel}: {safeCount(row.impressions)}</Text>
                            <Text color="secondary" type="supporting">{analyticsCopy.clicksLabel}: {safeCount(row.clicks)}</Text>
                          </HStack>
                        </VStack>
                      </Card>
                    ))}
                  </div>
                </section>
              ) : (
                <EmptyState description={analyticsCopy.noRows} headingLevel={2} title={copy.emptyTitle} />
              )}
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

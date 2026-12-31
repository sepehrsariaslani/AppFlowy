import { useEffect, useState, type FormEvent } from 'react';

import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Layout, LayoutContent, LayoutHeader, LayoutPanel } from '@astryxdesign/core/Layout';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { MailCheck, Plus } from 'lucide-react';

export type AdminModuleId = 'support' | 'incidents' | 'analytics' | 'communications';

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
  priorityLabel: string;
  priorityLow: string;
  priorityNormal: string;
  priorityHigh: string;
  priorityUrgent: string;
  savePriority: string;
  updated: string;
  assigneeLabel: string;
  unassigned: string;
  assignToMe: string;
  historyLabel: string;
  searchLabel: string;
  searchPlaceholder: string;
  searchButton: string;
  noSearchResults: string;
  previousPage: string;
  nextPage: string;
  pageLabel: string;
  pageOf: string;
  adminSender: string;
  updatedLabel: string;
  replyLabel: string;
  replyPlaceholder: string;
  sendReply: string;
  statusLabel: string;
  replyRequired: string;
};

export type AdminIncidentConsoleCopy = {
  manualNotice: string;
  allStatuses: string;
  emptyTitle: string;
  create: string;
  createTitle: string;
  titleLabel: string;
  descriptionLabel: string;
  severityLabel: string;
  severityMinor: string;
  severityMajor: string;
  severityCritical: string;
  servicesLabel: string;
  services: Record<string, string>;
  filterStatus: string;
  filterSeverity: string;
  allSeverities: string;
  statusInvestigating: string;
  statusIdentified: string;
  statusMonitoring: string;
  statusResolved: string;
  loading: string;
  failed: string;
  createFailed: string;
  created: string;
  updated: string;
  updatedAt: string;
  noItems: string;
  selectIncident: string;
  details: string;
  statusLabel: string;
  assignedTo: string;
  createdBy: string;
  affectedServices: string;
  assignToMe: string;
  saveSeverity: string;
  updateMessageLabel: string;
  updateMessagePlaceholder: string;
  addUpdate: string;
  timeline: string;
  timelineCreated: string;
  timelineUpdate: string;
  timelineAssignment: string;
  createRequired: string;
  updateRequired: string;
  cancel: string;
};

export type AdminAnalyticsEventCopy = {
  name: string;
  description: string;
};

export type AdminAnalyticsLabelCopy = {
  key: string;
  label: string;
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
  groupTarget: string;
  groupRouteTarget: string;
  routeLabels: AdminAnalyticsLabelCopy[];
  targetLabels: AdminAnalyticsLabelCopy[];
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
  emailStatusAction: string;
  detailsHeading: string;
};

export type AdminModulePageCopy = {
  title: string;
  description: string;
  status: string;
  emptyTitle: string;
  cards: AdminModuleCardCopy[];
  support?: AdminSupportConsoleCopy;
  incidents?: AdminIncidentConsoleCopy;
  analytics?: AdminAnalyticsConsoleCopy;
  communications?: AdminCommunicationsConsoleCopy;
};

type AdminModuleStatusProps = {
  copy: AdminModulePageCopy;
  section: AdminModuleId;
  analyticsUrl: string;
  supportUrl: string;
  incidentsUrl: string;
};

/** Console modules use their real API when available and keep unavailable services explicit. */
export function AdminModuleStatus({ copy, section, analyticsUrl, supportUrl, incidentsUrl }: AdminModuleStatusProps) {
  const isNarrow = useMediaQuery('(max-width: 1024px)');

  if (section === 'support' && copy.support) {
    return <AdminSupportModule copy={copy} supportUrl={supportUrl} />;
  }

  if (section === 'incidents' && copy.incidents) {
    return <AdminIncidentModule copy={copy} incidentsUrl={incidentsUrl} />;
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
                  <Button
                    icon={<MailCheck aria-hidden="true" size={16} />}
                    label={communicationsCopy.emailStatusAction}
                    onClick={() => document.getElementById('console-legacy-nav-health')?.click()}
                    size="sm"
                    variant="secondary"
                  />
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
type SupportPriority = 'low' | 'normal' | 'high' | 'urgent';
type SupportTicket = {
  ticket_id: string;
  requester_email: string;
  requester_name?: string;
  category: string;
  subject: string;
  status: SupportStatus;
  priority: SupportPriority;
  assigned_to: string | null;
  assigned_email: string | null;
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
type SupportTicketUpdate = {
  update_id: string;
  update_type: 'status' | 'priority' | 'assignment';
  actor_email: string;
  old_value: string;
  new_value: string;
  created_at: string;
};
type SupportTicketDetail = SupportTicket & { messages: SupportMessage[]; updates: SupportTicketUpdate[] };

function AdminSupportModule({ copy, supportUrl }: { copy: AdminModulePageCopy; supportUrl: string }) {
  const supportCopy = copy.support!;
  const isNarrow = useMediaQuery('(max-width: 1024px)');
  const [filter, setFilter] = useState<'all' | SupportStatus>('all');
  const [page, setPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [totalPages, setTotalPages] = useState(1);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<SupportTicketDetail | null>(null);
  const [reply, setReply] = useState('');
  const [draftPriority, setDraftPriority] = useState<SupportPriority>('normal');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [detailFailed, setDetailFailed] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setHasFailed(false);
    const params = new URLSearchParams({ status: filter, page: String(page), q: search });
    void fetch(`${supportUrl}?${params.toString()}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('support_unavailable');
        const payload = await response.json() as { data?: { tickets?: SupportTicket[]; page?: number; total_pages?: number } };
        if (!Array.isArray(payload.data?.tickets)
          || !Number.isInteger(payload.data.page)
          || !Number.isInteger(payload.data.total_pages)
          || (payload.data.total_pages ?? 0) < 1) throw new Error('support_invalid_response');
        return payload.data;
      })
      .then((result) => {
        if (!controller.signal.aborted) {
          setTickets(result.tickets!);
          setPage(result.page!);
          setTotalPages(result.total_pages!);
          setSelectedId((current) => result.tickets!.some((ticket) => ticket.ticket_id === current) ? current : result.tickets![0]?.ticket_id ?? '');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setHasFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [filter, page, search, supportUrl]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    setDetail(null);
    setDetailFailed(false);
    void fetch(`${supportUrl}/${encodeURIComponent(selectedId)}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('support_ticket_unavailable');
        const payload = await response.json() as { data?: SupportTicketDetail };
        if (!payload.data || !Array.isArray(payload.data.messages) || !Array.isArray(payload.data.updates)) throw new Error('support_ticket_invalid_response');
        return payload.data;
      })
      .then((ticket) => {
        if (!controller.signal.aborted) {
          setDetail(ticket);
          setDetailFailed(false);
          setDraftPriority(ticket.priority);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setDetailFailed(true);
      });
    return () => controller.abort();
  }, [selectedId, supportUrl]);

  const refreshTicket = async (ticketId: string) => {
    const response = await fetch(`${supportUrl}/${encodeURIComponent(ticketId)}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('support_ticket_unavailable');
    const payload = await response.json() as { data?: SupportTicketDetail };
    if (!payload.data || !Array.isArray(payload.data.messages) || !Array.isArray(payload.data.updates)) throw new Error('support_ticket_invalid_response');
    setDetail(payload.data);
    setDraftPriority(payload.data.priority);
    setTickets((current) => current.map((item) => item.ticket_id === ticketId
      ? { ...item, ...payload.data!, latest_message: item.latest_message }
      : item));
    return payload.data;
  };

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
      await refreshTicket(selectedId);
    } catch {
      setNotice(supportCopy.failed);
    } finally {
      setIsSaving(false);
    }
  };

  const savePriority = async () => {
    if (!selectedId || !detail || isSaving || draftPriority === detail.priority) return;
    setIsSaving(true);
    setNotice('');
    try {
      const response = await fetch(`${supportUrl}/${encodeURIComponent(selectedId)}/priority`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ priority: draftPriority }),
      });
      if (!response.ok) throw new Error('support_priority_failed');
      await refreshTicket(selectedId);
      setNotice(supportCopy.updated);
    } catch {
      setNotice(supportCopy.failed);
    } finally {
      setIsSaving(false);
    }
  };

  const assignToMe = async () => {
    if (!selectedId || isSaving) return;
    setIsSaving(true);
    setNotice('');
    try {
      const response = await fetch(`${supportUrl}/${encodeURIComponent(selectedId)}/assign-to-me`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error('support_assignment_failed');
      await refreshTicket(selectedId);
      setNotice(supportCopy.updated);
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
      const refreshed = await refreshTicket(selectedId);
      setTickets((current) => current.map((item) => item.ticket_id === selectedId
        ? { ...item, latest_message: message, updated_at: refreshed.updated_at }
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
  const priorityLabel = (priority: SupportPriority) => ({
    low: supportCopy.priorityLow,
    normal: supportCopy.priorityNormal,
    high: supportCopy.priorityHigh,
    urgent: supportCopy.priorityUrgent,
  })[priority];
  const priorityOptions = [
    { value: 'low', label: supportCopy.priorityLow },
    { value: 'normal', label: supportCopy.priorityNormal },
    { value: 'high', label: supportCopy.priorityHigh },
    { value: 'urgent', label: supportCopy.priorityUrgent },
  ];
  const dateLabel = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(document.documentElement.lang === 'en' ? 'en-US' : 'fa-IR-u-ca-persian', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };
  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchDraft.trim());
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
            <Text color="secondary" type="supporting">{supportCopy.assigneeLabel}: <bdi dir="ltr">{detail.assigned_email || supportCopy.unassigned}</bdi></Text>
          </VStack>
          <HStack align="end" gap={2} wrap="wrap">
            <Selector
              label={supportCopy.priorityLabel}
              onChange={(value) => setDraftPriority((value ?? detail.priority) as SupportPriority)}
              options={priorityOptions}
              value={draftPriority}
            />
            <Button isDisabled={isSaving || draftPriority === detail.priority} isLoading={isSaving} label={supportCopy.savePriority} onClick={() => void savePriority()} size="sm" />
            <Button isDisabled={isSaving} isLoading={isSaving} label={supportCopy.assignToMe} onClick={() => void assignToMe()} size="sm" variant="secondary" />
          </HStack>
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
          <VStack gap={2}>
            <Heading level={4}>{supportCopy.historyLabel}</Heading>
            {detail.updates.map((update) => (
              <Card key={update.update_id} padding={3}>
                <VStack gap={1}>
                  <HStack align="start" justify="between" gap={2} wrap="wrap">
                    <Text type="label">{update.update_type === 'assignment' ? supportCopy.assigneeLabel : update.update_type === 'priority' ? supportCopy.priorityLabel : supportCopy.statusLabel}</Text>
                    <Text color="secondary" type="supporting">{dateLabel(update.created_at)}</Text>
                  </HStack>
                  <Text color="secondary" type="supporting"><bdi dir="ltr">{update.actor_email}</bdi></Text>
                  <Text color="secondary" type="supporting">
                    {update.update_type === 'status'
                      ? `${statusLabel(update.old_value as SupportStatus)} ← ${statusLabel(update.new_value as SupportStatus)}`
                      : update.update_type === 'priority'
                        ? `${priorityLabel(update.old_value as SupportPriority)} ← ${priorityLabel(update.new_value as SupportPriority)}`
                        : <><bdi dir="ltr">{update.old_value || supportCopy.unassigned}</bdi> ← <bdi dir="ltr">{update.new_value}</bdi></>}
                  </Text>
                </VStack>
              </Card>
            ))}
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
      ) : detailFailed ? (
        <div role="alert"><Text color="secondary" type="body">{supportCopy.failed}</Text></div>
      ) : <Text color="secondary" type="body">{isLoading ? supportCopy.loading : supportCopy.selectTicket}</Text>}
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
              <form aria-label={supportCopy.searchLabel} onSubmit={submitSearch} role="search">
                <HStack align="end" gap={2} wrap="wrap">
                  <TextInput
                    label={supportCopy.searchLabel}
                    onChange={setSearchDraft}
                    placeholder={supportCopy.searchPlaceholder}
                    value={searchDraft}
                  />
                  <Button isDisabled={isLoading} label={supportCopy.searchButton} size="sm" type="submit" />
                </HStack>
              </form>
              <div role="group" aria-label={supportCopy.filterLabel}>
                <HStack align="center" gap={2} wrap="wrap">
                  {([
                    ['all', supportCopy.allStatuses],
                    ['open', supportCopy.openStatus],
                    ['in_progress', supportCopy.inProgressStatus],
                    ['resolved', supportCopy.resolvedStatus],
                    ['closed', supportCopy.closedStatus],
                  ] as const).map(([value, label]) => (
                    <Button key={value} label={label} onClick={() => { setPage(1); setFilter(value); }} size="sm" variant={filter === value ? 'primary' : 'secondary'} />
                  ))}
                </HStack>
              </div>
            </VStack>
          </LayoutHeader>
        )}
        content={(
          <LayoutContent padding={4} role="main">
            {hasFailed ? <EmptyState description={supportCopy.unavailableDescription} headingLevel={2} title={supportCopy.failed} />
              : !tickets.length && !isLoading ? <EmptyState description={search ? supportCopy.noSearchResults : supportCopy.emptyDescription} headingLevel={2} title={supportCopy.noTickets} />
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
                          <Text color="secondary" type="supporting">{supportCopy.priorityLabel}: {priorityLabel(ticket.priority)}</Text>
                          <Text color="secondary" type="supporting">{supportCopy.assigneeLabel}: <bdi dir="ltr">{ticket.assigned_email || supportCopy.unassigned}</bdi></Text>
                          <Text color="secondary" type="supporting">{supportCopy.updatedLabel}: {dateLabel(ticket.updated_at)}</Text>
                          {ticket.latest_message && <Text color="secondary" type="body">{ticket.latest_message}</Text>}
                        </VStack>
                      </Card>
                    </button>
                  ))}
                  {totalPages > 1 && (
                    <HStack align="center" justify="between" gap={3} wrap="wrap">
                      <Button isDisabled={isLoading || page <= 1} label={supportCopy.previousPage} onClick={() => setPage((current) => Math.max(1, current - 1))} size="sm" variant="secondary" />
                      <Text color="secondary" type="supporting">{supportCopy.pageLabel} {page} {supportCopy.pageOf} {totalPages}</Text>
                      <Button isDisabled={isLoading || page >= totalPages} label={supportCopy.nextPage} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} size="sm" variant="secondary" />
                    </HStack>
                  )}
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

type IncidentStatus = 'investigating' | 'identified' | 'monitoring' | 'resolved';
type IncidentSeverity = 'minor' | 'major' | 'critical';
type AdminIncident = {
  incident_id: string;
  title: string;
  status: IncidentStatus;
  severity: IncidentSeverity;
  affected_services: string[];
  assigned_to: string;
  assigned_email: string;
  created_by: string;
  created_by_email: string;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  latest_update?: string | null;
};
type AdminIncidentUpdate = {
  update_id: string;
  update_type: 'created' | 'update' | 'assignment';
  actor_id: string;
  actor_email: string;
  message: string | null;
  status: IncidentStatus | null;
  severity: IncidentSeverity | null;
  assigned_to: string | null;
  assigned_email: string | null;
  created_at: string;
};
type AdminIncidentDetail = AdminIncident & { description: string; updates: AdminIncidentUpdate[] };

const incidentServiceIds = [
  'appflowy_web',
  'appflowy_cloud',
  'gotrue',
  'appflowy_agent',
  'hambaft_core',
  'minio',
  'console',
  'other',
] as const;

function AdminIncidentModule({ copy, incidentsUrl }: { copy: AdminModulePageCopy; incidentsUrl: string }) {
  const incidentCopy = copy.incidents!;
  const isNarrow = useMediaQuery('(max-width: 1024px)');
  const [statusFilter, setStatusFilter] = useState<'all' | IncidentStatus>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | IncidentSeverity>('all');
  const [incidents, setIncidents] = useState<AdminIncident[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<AdminIncidentDetail | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formSeverity, setFormSeverity] = useState<IncidentSeverity>('major');
  const [formServices, setFormServices] = useState<string[]>([]);
  const [draftSeverity, setDraftSeverity] = useState<IncidentSeverity>('major');
  const [updateMessage, setUpdateMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setHasFailed(false);
    const params = new URLSearchParams({ status: statusFilter, severity: severityFilter });
    void fetch(`${incidentsUrl}?${params.toString()}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('incidents_unavailable');
        const payload = await response.json() as { data?: AdminIncident[] };
        if (!Array.isArray(payload.data)) throw new Error('incidents_invalid_response');
        return payload.data;
      })
      .then((rows) => {
        if (controller.signal.aborted) return;
        setIncidents(rows);
        setSelectedId((current) => rows.some((incident) => incident.incident_id === current) ? current : rows[0]?.incident_id ?? '');
      })
      .catch(() => {
        if (!controller.signal.aborted) setHasFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [incidentsUrl, reloadKey, severityFilter, statusFilter]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    const controller = new AbortController();
    setDetail(null);
    void fetch(`${incidentsUrl}/${encodeURIComponent(selectedId)}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('incident_detail_unavailable');
        const payload = await response.json() as { data?: AdminIncidentDetail };
        if (!payload.data || !Array.isArray(payload.data.updates)) throw new Error('incident_detail_invalid_response');
        return payload.data;
      })
      .then((incident) => {
        if (!controller.signal.aborted) {
          setDetail(incident);
          setDraftSeverity(incident.severity);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setHasFailed(true);
      });
    return () => controller.abort();
  }, [incidentsUrl, selectedId]);

  const statusLabel = (status: IncidentStatus) => ({
    investigating: incidentCopy.statusInvestigating,
    identified: incidentCopy.statusIdentified,
    monitoring: incidentCopy.statusMonitoring,
    resolved: incidentCopy.statusResolved,
  })[status];
  const severityLabel = (severity: IncidentSeverity) => ({
    minor: incidentCopy.severityMinor,
    major: incidentCopy.severityMajor,
    critical: incidentCopy.severityCritical,
  })[severity];
  const serviceLabel = (service: string) => incidentCopy.services[service] ?? service;
  const dateLabel = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(document.documentElement.lang === 'en' ? 'en-US' : 'fa-IR-u-ca-persian', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  };
  const severityOptions = [
    { value: 'minor', label: incidentCopy.severityMinor },
    { value: 'major', label: incidentCopy.severityMajor },
    { value: 'critical', label: incidentCopy.severityCritical },
  ];
  const statusOptions = [
    { value: 'all', label: incidentCopy.allStatuses },
    { value: 'investigating', label: incidentCopy.statusInvestigating },
    { value: 'identified', label: incidentCopy.statusIdentified },
    { value: 'monitoring', label: incidentCopy.statusMonitoring },
    { value: 'resolved', label: incidentCopy.statusResolved },
  ];

  const saveUpdate = async (values: { status?: IncidentStatus; severity?: IncidentSeverity; message?: string }, successNotice = incidentCopy.updated) => {
    if (!selectedId || isSaving) return false;
    setIsSaving(true);
    setNotice('');
    setHasFailed(false);
    try {
      const response = await fetch(`${incidentsUrl}/${encodeURIComponent(selectedId)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (!response.ok) throw new Error('incident_update_failed');
      const payload = await response.json() as { data?: AdminIncidentDetail };
      if (!payload.data || !Array.isArray(payload.data.updates)) throw new Error('incident_update_invalid_response');
      setDetail(payload.data);
      setDraftSeverity(payload.data.severity);
      setUpdateMessage('');
      setNotice(successNotice);
      setReloadKey((current) => current + 1);
      return true;
    } catch {
      setHasFailed(true);
      setNotice(incidentCopy.failed);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const createIncident = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = formTitle.trim();
    const description = formDescription.trim();
    if (title.length < 3 || title.length > 160 || description.length < 10 || description.length > 8000 || formServices.length === 0 || isSaving) {
      setNotice(incidentCopy.createRequired);
      return;
    }
    setIsSaving(true);
    setNotice('');
    try {
      const response = await fetch(incidentsUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, description, severity: formSeverity, affected_services: formServices }),
      });
      if (!response.ok) throw new Error('incident_create_failed');
      const payload = await response.json() as { data?: AdminIncident };
      if (!payload.data?.incident_id) throw new Error('incident_create_invalid_response');
      setSelectedId(payload.data.incident_id);
      setFormTitle('');
      setFormDescription('');
      setFormServices([]);
      setDialogOpen(false);
      setNotice(incidentCopy.created);
      setReloadKey((current) => current + 1);
    } catch {
      setHasFailed(true);
      setNotice(incidentCopy.createFailed);
    } finally {
      setIsSaving(false);
    }
  };

  const assignToMe = async () => {
    if (!selectedId || isSaving) return;
    setIsSaving(true);
    setNotice('');
    try {
      const response = await fetch(`${incidentsUrl}/${encodeURIComponent(selectedId)}/assign-to-me`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error('incident_assignment_failed');
      const payload = await response.json() as { data?: AdminIncidentDetail };
      if (!payload.data || !Array.isArray(payload.data.updates)) throw new Error('incident_assignment_invalid_response');
      setHasFailed(false);
      setDetail(payload.data);
      setNotice(incidentCopy.updated);
      setReloadKey((current) => current + 1);
    } catch {
      setHasFailed(true);
      setNotice(incidentCopy.failed);
    } finally {
      setIsSaving(false);
    }
  };

  const detailPanel = (
    <VStack gap={4}>
      {detail ? (
        <>
          <VStack gap={2}>
            <HStack align="start" justify="between" gap={2} wrap="wrap">
              <Heading level={3}>{detail.title}</Heading>
              <StatusDot label={statusLabel(detail.status)} variant={detail.status === 'resolved' ? 'success' : detail.severity === 'critical' ? 'error' : 'warning'} />
            </HStack>
            <Text color="secondary" type="body"><span className="console-support-message">{detail.description}</span></Text>
            <Text color="secondary" type="supporting">{incidentCopy.createdBy}: <bdi dir="ltr">{detail.created_by_email}</bdi></Text>
            <Text color="secondary" type="supporting">{incidentCopy.assignedTo}: <bdi dir="ltr">{detail.assigned_email}</bdi></Text>
            <Text color="secondary" type="supporting">{incidentCopy.affectedServices}: {detail.affected_services.map(serviceLabel).join('، ')}</Text>
            <Text color="secondary" type="supporting">{incidentCopy.updatedAt}: {dateLabel(detail.updated_at)}</Text>
          </VStack>
          <VStack gap={2}>
            <Text type="label">{incidentCopy.statusLabel}</Text>
            <HStack gap={2} wrap="wrap">
              {(['investigating', 'identified', 'monitoring', 'resolved'] as const).map((status) => (
                <Button
                  isDisabled={isSaving || detail.status === status}
                  key={status}
                  label={statusLabel(status)}
                  onClick={() => void saveUpdate({ status })}
                  size="sm"
                  variant={detail.status === status ? 'primary' : 'secondary'}
                />
              ))}
            </HStack>
          </VStack>
          <HStack align="end" gap={2} wrap="wrap">
            <Selector
              label={incidentCopy.severityLabel}
              onChange={(value) => setDraftSeverity((value ?? detail.severity) as IncidentSeverity)}
              options={severityOptions}
              value={draftSeverity}
            />
            <Button isDisabled={isSaving || draftSeverity === detail.severity} isLoading={isSaving} label={incidentCopy.saveSeverity} onClick={() => void saveUpdate({ severity: draftSeverity })} size="sm" />
            <Button isDisabled={isSaving} isLoading={isSaving} label={incidentCopy.assignToMe} onClick={() => void assignToMe()} size="sm" variant="secondary" />
          </HStack>
          <VStack gap={2}>
            <TextArea
              isDisabled={isSaving}
              label={incidentCopy.updateMessageLabel}
              maxLength={8000}
              onChange={setUpdateMessage}
              placeholder={incidentCopy.updateMessagePlaceholder}
              rows={3}
              value={updateMessage}
            />
            <Button isDisabled={isSaving || updateMessage.trim().length < 2} isLoading={isSaving} label={incidentCopy.addUpdate} onClick={() => void saveUpdate({ message: updateMessage.trim() })} size="sm" />
          </VStack>
          <VStack gap={2}>
            <Heading level={4}>{incidentCopy.timeline}</Heading>
            {detail.updates.map((update) => (
              <Card key={update.update_id} padding={3}>
                <VStack gap={2}>
                  <HStack align="start" justify="between" gap={2} wrap="wrap">
                    <Text type="label">{update.update_type === 'created' ? incidentCopy.timelineCreated : update.update_type === 'assignment' ? incidentCopy.timelineAssignment : incidentCopy.timelineUpdate}</Text>
                    <Text color="secondary" type="supporting">{dateLabel(update.created_at)}</Text>
                  </HStack>
                  <Text color="secondary" type="supporting"><bdi dir="ltr">{update.actor_email}</bdi></Text>
                  {update.status && <Text color="secondary" type="supporting">{incidentCopy.statusLabel}: {statusLabel(update.status)}</Text>}
                  {update.severity && <Text color="secondary" type="supporting">{incidentCopy.severityLabel}: {severityLabel(update.severity)}</Text>}
                  {update.assigned_email && <Text color="secondary" type="supporting">{incidentCopy.assignedTo}: <bdi dir="ltr">{update.assigned_email}</bdi></Text>}
                  {update.message && <Text color="secondary" type="body"><span className="console-support-message">{update.message}</span></Text>}
                </VStack>
              </Card>
            ))}
          </VStack>
        </>
      ) : <Text color="secondary" type="body">{isLoading ? incidentCopy.loading : incidentCopy.selectIncident}</Text>}
    </VStack>
  );

  return (
    <section aria-labelledby="admin-module-incidents-heading" className="console-dashboard" data-console-section="incidents">
      <Layout
        height="auto"
        header={(
          <LayoutHeader hasDivider>
            <VStack gap={3}>
              <HStack align="start" gap={3}>
                <VStack gap={1}>
                  <Heading accessibilityLevel={1} id="admin-module-incidents-heading" level={2}>{copy.title}</Heading>
                  <Text color="secondary" type="body">{copy.description}</Text>
                </VStack>
                <StatusDot label={hasFailed ? incidentCopy.failed : isLoading ? incidentCopy.loading : copy.status} variant={hasFailed ? 'error' : isLoading ? 'warning' : 'success'} />
              </HStack>
              <HStack align="center" gap={2} wrap="wrap">
                <Selector label={incidentCopy.filterStatus} onChange={(value) => setStatusFilter((value ?? 'all') as 'all' | IncidentStatus)} options={statusOptions} value={statusFilter} />
                <Selector
                  label={incidentCopy.filterSeverity}
                  onChange={(value) => setSeverityFilter((value ?? 'all') as 'all' | IncidentSeverity)}
                  options={[{ value: 'all', label: incidentCopy.allSeverities }, ...severityOptions]}
                  value={severityFilter}
                />
                <Button icon={<Plus aria-hidden="true" size={16} />} label={incidentCopy.create} onClick={() => { setNotice(''); setHasFailed(false); setDialogOpen(true); }} size="sm" />
              </HStack>
            </VStack>
          </LayoutHeader>
        )}
        content={(
          <LayoutContent padding={4} role="main">
            <VStack gap={4}>
              <Card padding={3}><Text color="secondary" type="supporting">{incidentCopy.manualNotice}</Text></Card>
              {notice && <div role={hasFailed ? 'alert' : 'status'}><Text color="secondary" type="supporting">{notice}</Text></div>}
              {incidents.length === 0 && !isLoading ? (
                <EmptyState description={hasFailed ? incidentCopy.failed : incidentCopy.noItems} headingLevel={2} title={incidentCopy.emptyTitle} />
              ) : (
                <VStack gap={2}>
                  {incidents.map((incident) => (
                    <button aria-current={incident.incident_id === selectedId ? 'true' : undefined} className="console-support-ticket" key={incident.incident_id} onClick={() => setSelectedId(incident.incident_id)} type="button">
                      <Card padding={3}>
                        <VStack gap={2}>
                          <HStack align="start" justify="between" gap={2} wrap="wrap">
                            <Heading level={4}>{incident.title}</Heading>
                            <StatusDot label={severityLabel(incident.severity)} variant={incident.severity === 'critical' ? 'error' : incident.severity === 'major' ? 'warning' : 'neutral'} />
                          </HStack>
                          <Text color="secondary" type="supporting">{statusLabel(incident.status)} · {incident.affected_services.map(serviceLabel).join('، ')}</Text>
                          <Text color="secondary" type="supporting"><bdi dir="ltr">{incident.assigned_email}</bdi> · {dateLabel(incident.updated_at)}</Text>
                          {incident.latest_update && <Text color="secondary" type="body">{incident.latest_update}</Text>}
                        </VStack>
                      </Card>
                    </button>
                  ))}
                </VStack>
              )}
            </VStack>
          </LayoutContent>
        )}
        end={isNarrow ? undefined : (
          <LayoutPanel label={incidentCopy.details} padding={4} role="complementary">
            {detailPanel}
          </LayoutPanel>
        )}
      />
      {isNarrow && detail && <div className="console-support-detail-narrow">{detailPanel}</div>}
      {dialogOpen && (
        <Dialog isOpen onOpenChange={(open) => { if (!isSaving) setDialogOpen(open); }} purpose="form" width={640}>
          <DialogHeader onOpenChange={(open) => { if (!isSaving) setDialogOpen(open); }} subtitle={incidentCopy.manualNotice} title={incidentCopy.createTitle} />
          <form className="console-incident-create-form" onSubmit={(event) => void createIncident(event)}>
            <TextInput isRequired label={incidentCopy.titleLabel} onChange={setFormTitle} value={formTitle} />
            <TextArea isRequired label={incidentCopy.descriptionLabel} maxLength={8000} onChange={setFormDescription} rows={5} value={formDescription} />
            <Selector label={incidentCopy.severityLabel} onChange={(value) => setFormSeverity((value ?? 'major') as IncidentSeverity)} options={severityOptions} value={formSeverity} />
            <Text type="label">{incidentCopy.servicesLabel}</Text>
            <div className="console-incident-services">
              {incidentServiceIds.map((service) => (
                <CheckboxInput
                  key={service}
                  label={serviceLabel(service)}
                  onChange={(checked) => setFormServices((current) => checked ? [...current, service] : current.filter((value) => value !== service))}
                  value={formServices.includes(service)}
                />
              ))}
            </div>
            {notice && <div role={hasFailed ? 'alert' : 'status'}><Text color="secondary" type="supporting">{hasFailed ? incidentCopy.createFailed : notice}</Text></div>}
            <HStack gap={2} justify="end">
              <Button isDisabled={isSaving} label={incidentCopy.cancel} onClick={() => setDialogOpen(false)} variant="ghost" />
              <Button isDisabled={isSaving} isLoading={isSaving} label={incidentCopy.create} type="submit" />
            </HStack>
          </form>
        </Dialog>
      )}
    </section>
  );
}

type AnalyticsGroup = 'route' | 'placement' | 'control' | 'event' | 'target' | 'route-target';
type AnalyticsRow = {
  key?: string;
  route_key?: string;
  target_key?: string;
  page_views: string;
  impressions: string;
  clicks: string;
};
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
  const routeLabels = new Map(analyticsCopy.routeLabels.map(({ key, label }) => [key, label]));
  const targetLabels = new Map(analyticsCopy.targetLabels.map(({ key, label }) => [key, label]));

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
                  <SegmentedControlItem label={analyticsCopy.groupTarget} value="target" />
                  <SegmentedControlItem label={analyticsCopy.groupRouteTarget} value="route-target" />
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
                    {summary.rows.map((row) => {
                      const label = group === 'route'
                        ? routeLabels.get(row.key ?? '')
                        : group === 'target'
                          ? targetLabels.get(row.key ?? '')
                          : undefined;
                      const routeTarget = group === 'route-target'
                        ? {
                          route: routeLabels.get(row.route_key ?? '') ?? row.route_key,
                          target: targetLabels.get(row.target_key ?? '') ?? row.target_key,
                        }
                        : undefined;
                      const clicksOnly = group === 'target' || group === 'route-target';
                      return (
                        <Card key={`${group}-${row.route_key ?? row.key ?? ''}-${row.target_key ?? ''}`} padding={3} role="listitem">
                          <VStack gap={3}>
                            {routeTarget ? (
                              <VStack gap={1}>
                                <Text type="label">{routeTarget.target ?? <code dir="ltr">{row.target_key}</code>}</Text>
                                <Text color="secondary" type="supporting">{routeTarget.route ?? <code dir="ltr">{row.route_key}</code>}</Text>
                              </VStack>
                            ) : <Text type="label">{label ?? <code dir="ltr">{row.key}</code>}</Text>}
                            <HStack gap={3} wrap="wrap">
                              {!clicksOnly && <Text color="secondary" type="supporting">{analyticsCopy.pageViewsLabel}: {safeCount(row.page_views)}</Text>}
                              {!clicksOnly && <Text color="secondary" type="supporting">{analyticsCopy.impressionsLabel}: {safeCount(row.impressions)}</Text>}
                              <Text color="secondary" type="supporting">{analyticsCopy.clicksLabel}: {safeCount(row.clicks)}</Text>
                            </HStack>
                          </VStack>
                        </Card>
                      );
                    })}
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

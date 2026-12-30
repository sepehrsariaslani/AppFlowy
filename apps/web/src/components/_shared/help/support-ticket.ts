export type UserSupportTicket = {
  ticket_id: string;
  subject: string;
  category: 'bug' | 'question' | 'billing' | 'other';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  updated_at: string;
  latest_message?: string;
};

export type UserSupportTicketDetail = UserSupportTicket & {
  messages: Array<{
    message_id: string;
    sender_type: 'user' | 'admin';
    sender_email: string;
    body: string;
    created_at: string;
  }>;
};

async function supportRequest<T>(
  url: string,
  accessToken: string,
  init: RequestInit,
  fetchImpl: typeof fetch
): Promise<T> {
  const response = await fetchImpl(url, {
    ...init,
    credentials: 'omit',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...init.headers,
    },
  });
  const payload = await response.json() as { data?: T };
  if (!response.ok || payload.data === undefined) throw new Error('support_request_failed');
  return payload.data;
}

function ticketsEndpoint(baseUrl: string): string {
  if (!baseUrl) throw new Error('support_api_unavailable');
  return `${baseUrl.replace(/\/+$/, '')}/api/user/support/tickets`;
}

export async function submitBugReport(
  baseUrl: string,
  accessToken: string,
  subject: string,
  message: string,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const cleanSubject = subject.trim();
  const cleanMessage = message.trim();
  if (!baseUrl || !accessToken || cleanSubject.length < 3 || cleanSubject.length > 160 || cleanMessage.length < 10 || cleanMessage.length > 8000) {
    throw new Error('invalid_support_ticket');
  }
  const data = await supportRequest<{ ticket_id?: string }>(ticketsEndpoint(baseUrl), accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject: cleanSubject, category: 'bug', message: cleanMessage }),
  }, fetchImpl);
  if (typeof data.ticket_id !== 'string') throw new Error('support_ticket_failed');
  return data.ticket_id;
}

export function readMySupportTickets(
  baseUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<UserSupportTicket[]> {
  return supportRequest(ticketsEndpoint(baseUrl), accessToken, { method: 'GET' }, fetchImpl);
}

export function readMySupportTicket(
  baseUrl: string,
  accessToken: string,
  ticketId: string,
  fetchImpl: typeof fetch = fetch
): Promise<UserSupportTicketDetail> {
  return supportRequest(`${ticketsEndpoint(baseUrl)}/${encodeURIComponent(ticketId)}`, accessToken, { method: 'GET' }, fetchImpl);
}

export function replyToMySupportTicket(
  baseUrl: string,
  accessToken: string,
  ticketId: string,
  message: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ status: UserSupportTicket['status'] }> {
  const body = message.trim();
  if (body.length < 2 || body.length > 8000) throw new Error('invalid_support_message');
  return supportRequest(
    `${ticketsEndpoint(baseUrl)}/${encodeURIComponent(ticketId)}/messages`,
    accessToken,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: body }) },
    fetchImpl
  );
}

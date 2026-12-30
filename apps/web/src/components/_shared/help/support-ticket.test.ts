import { readMySupportTicket, readMySupportTickets, replyToMySupportTicket, submitBugReport } from './support-ticket';

describe('submitBugReport', () => {
  it('submits a trimmed bug report with the current access token and no ambient cookies', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { ticket_id: 'ticket-123' } }),
    });

    await expect(submitBugReport(
      '/hambaft-core/',
      'access-token',
      '  Page will not open  ',
      '  The page displays an error when I open it.  ',
      fetchImpl as unknown as typeof fetch
    )).resolves.toBe('ticket-123');

    expect(fetchImpl).toHaveBeenCalledWith('/hambaft-core/api/user/support/tickets', expect.objectContaining({
      method: 'POST',
      credentials: 'omit',
      headers: expect.objectContaining({ Authorization: 'Bearer access-token' }),
      body: JSON.stringify({
        subject: 'Page will not open',
        category: 'bug',
        message: 'The page displays an error when I open it.',
      }),
    }));
  });

  it('rejects invalid input and an unsuccessful service response', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ ok: false, json: async () => ({}) });
    await expect(submitBugReport('/hambaft-core', 'token', 'ab', 'too short', fetchImpl as unknown as typeof fetch))
      .rejects.toThrow('invalid_support_ticket');
    await expect(submitBugReport('/hambaft-core', 'token', 'Valid title', 'This is a long enough report.', fetchImpl as unknown as typeof fetch))
      .rejects.toThrow('support_request_failed');
  });

  it('scopes request listing, detail, and replies to the signed-in user token', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });
    await expect(readMySupportTickets('/hambaft-core', 'access-token', fetchImpl as unknown as typeof fetch)).resolves.toEqual([]);
    await expect(readMySupportTicket('/hambaft-core', 'access-token', 'ticket-1', fetchImpl as unknown as typeof fetch)).resolves.toEqual([]);
    await expect(replyToMySupportTicket('/hambaft-core', 'access-token', 'ticket-1', 'Here is another detail.', fetchImpl as unknown as typeof fetch)).resolves.toEqual([]);
    expect(fetchImpl.mock.calls.map(([url, init]) => [url, (init as RequestInit).method])).toEqual([
      ['/hambaft-core/api/user/support/tickets', 'GET'],
      ['/hambaft-core/api/user/support/tickets/ticket-1', 'GET'],
      ['/hambaft-core/api/user/support/tickets/ticket-1/messages', 'POST'],
    ]);
    expect((fetchImpl.mock.calls[2][1] as RequestInit).credentials).toBe('omit');
    expect((fetchImpl.mock.calls[2][1] as RequestInit).headers).toEqual(expect.objectContaining({ Authorization: 'Bearer access-token' }));
  });
});

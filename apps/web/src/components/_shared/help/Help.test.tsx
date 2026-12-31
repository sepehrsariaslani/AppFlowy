import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import Help from './Help';
import {
  readMySupportTicket,
  readMySupportTickets,
  replyToMySupportTicket,
  type UserSupportTicket,
  type UserSupportTicketDetail,
} from './support-ticket';

jest.mock('@mui/material', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    Button: ({ children, component, ...props }: any) => {
      const { startIcon: _startIcon, variant: _variant, color: _color, fullWidth: _fullWidth, ...nativeProps } = props;
      return React.createElement(
        component || 'button',
        { ...(component ? {} : { type: 'button' }), ...nativeProps },
        children
      );
    },
    Dialog: ({ open, children, dir }: any) =>
      open ? (
        <div role='dialog' dir={dir}>
          {children}
        </div>
      ) : null,
    DialogActions: ({ children }: any) => <div>{children}</div>,
    DialogContent: ({ children }: any) => <div>{children}</div>,
    DialogTitle: ({ children }: any) => <h2>{children}</h2>,
    Portal: ({ children }: any) => children,
    TextField: ({ label, value, onChange, multiline, ...props }: any) => {
      const {
        autoFocus: _autoFocus,
        fullWidth: _fullWidth,
        minRows: _minRows,
        required: _required,
        ...nativeProps
      } = props;
      return React.createElement(multiline ? 'textarea' : 'input', {
        'aria-label': label,
        value,
        onChange,
        ...nativeProps,
      });
    },
    Tooltip: ({ children }: any) => children,
  };
});

jest.mock('@mui/material/Box', () => ({
  __esModule: true,
  default: ({ children, ...props }: any) => <div {...props}>{children}</div>,
}));
jest.mock('@/components/_shared/popover', () => ({
  Popover: ({ open, children }: any) => (open ? <div>{children}</div> : null),
}));
jest.mock('@/components/_shared/notify', () => ({ notify: { success: jest.fn() } }));
jest.mock('@/components/main/app.hooks', () => ({ defaultConfig: { hambaftCoreBaseURL: '/hambaft-core' } }));
jest.mock('@/components/main/useAppThemeMode', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return { ThemeModeContext: React.createContext({ isDark: false, setDark: jest.fn() }) };
});
jest.mock('@/application/session/token', () => ({ getTokenParsed: () => ({ access_token: 'test-token' }) }));
jest.mock('@/utils/copy', () => ({ copyTextToClipboard: jest.fn() }));
jest.mock('@/components/_shared/help/support-ticket', () => ({
  readMySupportTicket: jest.fn(),
  readMySupportTickets: jest.fn(),
  replyToMySupportTicket: jest.fn(),
  submitBugReport: jest.fn(),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => 'ltr' } }),
}));

const ticket: UserSupportTicket = {
  ticket_id: 'ticket-1',
  subject: 'Login issue',
  category: 'bug',
  status: 'open',
  updated_at: '2026-12-31T00:00:00.000Z',
};

const ticketDetail: UserSupportTicketDetail = {
  ...ticket,
  messages: [
    {
      message_id: 'message-1',
      sender_type: 'admin',
      sender_email: 'support@example.test',
      body: 'We are looking into this.',
      created_at: '2026-12-31T00:00:00.000Z',
    },
  ],
};

function openMyRequests(container: HTMLElement) {
  const launcher = container.querySelector('.fixed')?.firstElementChild;
  if (!launcher) throw new Error('support launcher not found');
  fireEvent.click(launcher);
  fireEvent.click(screen.getByRole('button', { name: 'questionBubble.myReports' }));
}

describe('Help support request recovery', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('offers a working retry after the request list fails to load', async () => {
    jest.mocked(readMySupportTickets).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    const { container } = render(<Help />);

    openMyRequests(container);
    expect((await screen.findByRole('alert')).textContent).toBe('questionBubble.myReportsFailed');
    fireEvent.click(screen.getByRole('button', { name: 'button.tryAgain' }));

    await waitFor(() => expect(readMySupportTickets).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('questionBubble.myReportsEmpty')).toBeTruthy();
  });

  it('retries loading a ticket detail using the selected ticket id', async () => {
    jest.mocked(readMySupportTickets).mockResolvedValue([ticket]);
    jest.mocked(readMySupportTicket).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(ticketDetail);
    const { container } = render(<Help />);

    openMyRequests(container);
    fireEvent.click(await screen.findByRole('button', { name: /Login issue/ }));
    expect((await screen.findByRole('alert')).textContent).toBe('questionBubble.myReportsFailed');
    fireEvent.click(screen.getByRole('button', { name: 'button.tryAgain' }));

    expect(await screen.findByText('We are looking into this.')).toBeTruthy();
    expect(readMySupportTicket).toHaveBeenNthCalledWith(2, '/hambaft-core', 'test-token', 'ticket-1');
  });

  it('shows a reply failure separately and retries the retained reply', async () => {
    jest.mocked(readMySupportTickets).mockResolvedValue([ticket]);
    jest.mocked(readMySupportTicket).mockResolvedValue(ticketDetail);
    jest
      .mocked(replyToMySupportTicket)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ status: 'open' });
    const { container } = render(<Help />);

    openMyRequests(container);
    fireEvent.click(await screen.findByRole('button', { name: /Login issue/ }));
    const reply = await screen.findByLabelText('questionBubble.replyTitle');
    fireEvent.change(reply, { target: { value: 'Additional details' } });
    fireEvent.click(screen.getByRole('button', { name: 'questionBubble.replySend' }));

    expect((await screen.findByRole('alert')).textContent).toBe('questionBubble.replyFailed');
    expect(screen.queryByText('questionBubble.myReportsFailed')).toBeNull();
    expect((reply as HTMLTextAreaElement).value).toBe('Additional details');

    fireEvent.click(screen.getByRole('button', { name: 'button.tryAgain' }));
    await waitFor(() => expect(replyToMySupportTicket).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(readMySupportTicket).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('questionBubble.replyFailed')).toBeNull();
  });

  it('does not resend a reply when refreshing the ticket after a successful send fails', async () => {
    jest.mocked(readMySupportTickets).mockResolvedValueOnce([ticket]).mockRejectedValueOnce(new Error('offline'));
    jest.mocked(readMySupportTicket).mockResolvedValue(ticketDetail);
    jest.mocked(replyToMySupportTicket).mockResolvedValue({ status: 'open' });
    const { container } = render(<Help />);

    openMyRequests(container);
    fireEvent.click(await screen.findByRole('button', { name: /Login issue/ }));
    fireEvent.change(await screen.findByLabelText('questionBubble.replyTitle'), {
      target: { value: 'Additional details' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'questionBubble.replySend' }));

    expect((await screen.findByRole('alert')).textContent).toBe('questionBubble.myReportsFailed');
    expect(replyToMySupportTicket).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('questionBubble.replyFailed')).toBeNull();
  });
});

import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';

import type { McpScope } from '@/application/mcp/setup';
import type { McpClientInfo, McpMemberStatus } from '@/application/services/domains/mcp';
import { Role, type Workspace } from '@/application/types';

import { McpConsentView, type McpConsentViewProps } from '../McpConsentView';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('../McpConsentAccount', () => ({ McpConsentAccount: () => null }));
jest.mock('../McpConsentWorkspacePicker', () => ({ McpConsentWorkspacePicker: () => null }));
jest.mock('../McpConsentDetails', () => ({ McpConsentDetails: () => null }));
jest.mock('@/components/mcp/McpClientAvatar', () => ({ McpClientAvatar: () => null }));

const workspace: Workspace = {
  id: 'ws', name: 'تیم طراحی / Design', role: Role.Member, icon: '',
  memberCount: 1, databaseStorageId: '', createdAt: '',
};

const client: McpClientInfo = {
  client_id: 'client',
  client_kind: 'dcr',
  redirect_hosts: ['client.example.invalid'],
  loopback_only: false,
  app_id: null,
  app_name: null,
  verified_app: false,
  identity_verified: true,
};

const status: McpMemberStatus = {
  workspace_id: 'ws', endpoint: 'https://mcp.example.invalid/mcp',
  role: 'member', eligible: true, ineligible_reason: null,
  requires_approval: false, approval_mode: 'approved_only',
  client: null, approved_apps: [], enabled: true,
};

function props(overrides: Partial<McpConsentViewProps> = {}): McpConsentViewProps {
  return {
    client, name: 'Test client', redirectUri: 'https://client.example.invalid/callback',
    requestedScope: 'read write', workspaces: [workspace], workspaceId: 'ws', status,
    statusLoading: false, statusError: null, busy: null, actionError: null,
    scopes: ['read', 'write'],
    onSelectWorkspace: jest.fn(), onRetryStatus: jest.fn(), onToggleScope: jest.fn(),
    onSwitchAccount: jest.fn(), onAllow: jest.fn(), onApproveAndAllow: jest.fn(),
    onRequestApproval: jest.fn(), onDeny: jest.fn(),
    ...overrides,
  };
}

it('shows the verified workspace and tracks selected permission changes before an explicit decision', () => {
  const onAllow = jest.fn();

  function Fixture() {
    const [scopes, setScopes] = useState<McpScope[]>(['read', 'write']);

    return <McpConsentView {...props({
      scopes, onAllow,
      onToggleScope: (scope, checked) => setScopes((old) => checked ? [...old, scope] : old.filter((item) => item !== scope)),
    })} />;
  }

  render(<Fixture />);
  const summary = screen.getByTestId('mcp-consent-decision-summary');
  expect(summary.querySelector('bdi')?.textContent).toBe(workspace.name);
  expect(within(summary).getByText('mcp.consent.scopeReadTitle')).toBeTruthy();
  expect(within(summary).getByText('mcp.consent.scopeWriteTitle')).toBeTruthy();
  const allow = screen.getByTestId('mcp-consent-allow');
  expect(allow.getAttribute('aria-describedby')).toBe(summary.id);
  fireEvent.click(screen.getByTestId('mcp-consent-scope-write'));
  expect(within(summary).queryByText('mcp.consent.scopeWriteTitle')).toBeNull();
  expect(onAllow).not.toHaveBeenCalled();
  expect((allow as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByTestId('mcp-consent-acknowledge'));
  fireEvent.click(allow);
  expect(onAllow).toHaveBeenCalledTimes(1);
});

it('distinguishes an approval request from granting access and omits stale workspace status', () => {
  const pending = {
    ...status,
    requires_approval: true,
    client: { ...client, known: true, blocked: false, approved: false, request_pending: false, connected: false },
  };
  const viewProps = props({ status: pending });
  const { rerender } = render(<McpConsentView {...viewProps} />);
  const summary = screen.getByTestId('mcp-consent-decision-summary');
  expect(within(summary).getByText('mcp.consent.decisionRequestOnly')).toBeTruthy();
  expect(screen.getByTestId('mcp-consent-request-approval').getAttribute('aria-describedby')).toBe(summary.id);
  expect(screen.queryByTestId('mcp-consent-allow')).toBeNull();

  rerender(<McpConsentView {...viewProps} status={{ ...pending, workspace_id: 'other' }} />);
  expect(screen.queryByTestId('mcp-consent-decision-summary')).toBeNull();
  expect(viewProps.onRequestApproval).not.toHaveBeenCalled();
});

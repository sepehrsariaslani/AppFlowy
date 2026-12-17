import { fireEvent, render, screen } from '@testing-library/react';

import { UIVariant } from '@/application/types';
import ListSettings from '@/components/database/components/settings/ListSettings';

let mockDatabaseContext: Record<string, unknown> = {
  workspaceId: 'workspace',
  databasePageId: 'database',
  variant: UIVariant.App,
};

jest.mock('@/application/database-yjs', () => ({
  useDatabaseContextOptional: () => mockDatabaseContext,
}));

jest.mock('@/components/database/components/settings/ListKeyboardProperties', () => () => <span>keyboard</span>);
jest.mock('@/components/database/components/settings/ListLayoutSettings', () => () => <span>list layout</span>);
jest.mock('@/components/database/components/settings/ListSettingGroup', () => () => <span>group</span>);
jest.mock('@/components/database/components/settings/Layout', () => () => <span>view layout</span>);
jest.mock('@/components/database/components/settings/Properties', () => () => <span>properties</span>);
jest.mock('@/components/database/print/DatabasePrintTemplatesDialog', () => ({
  __esModule: true,
  default: () => <div data-testid='print-templates-dialog' />,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: () => 'قالب‌های چاپ' }) }));
jest.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuGroup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({ children, onSelect, ...props }: { children: React.ReactNode; onSelect?: () => void }) => (
    <button onClick={onSelect} {...props}>{children}</button>
  ),
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe('List settings print templates action', () => {
  afterEach(() => {
    mockDatabaseContext = {
      workspaceId: 'workspace',
      databasePageId: 'database',
      variant: UIVariant.App,
    };
  });

  it('shows the action in the List settings menu and opens its dialog', () => {
    render(<ListSettings><button type='button'>Settings</button></ListSettings>);

    fireEvent.click(screen.getByTestId('database-print-templates-settings'));

    expect(screen.getByTestId('print-templates-dialog')).toBeTruthy();
  });

  it('hides the action in a published database view', () => {
    mockDatabaseContext = {
      workspaceId: 'workspace',
      databasePageId: 'database',
      variant: UIVariant.Publish,
    };
    render(<ListSettings><button type='button'>Settings</button></ListSettings>);

    expect(screen.queryByTestId('database-print-templates-settings')).toBeNull();
  });
});

import { fireEvent, render, screen } from '@testing-library/react';

import { UIVariant } from '@/application/types';
import { useRelatedSubtableMenu } from '@/components/database/components/settings/useRelatedSubtableMenu';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

let context: Record<string, unknown> | undefined;

jest.mock('@/application/database-yjs', () => ({ useDatabaseContextOptional: () => context }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/database/components/settings/RelatedSubtableSetup', () => ({
  __esModule: true,
  default: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>close setup</button>,
}));

function Menu() {
  const subtable = useRelatedSubtableMenu();

  return <><DropdownMenu><DropdownMenuTrigger>settings</DropdownMenuTrigger><DropdownMenuContent>
    {subtable.menuItem}
  </DropdownMenuContent></DropdownMenu>{subtable.dialog}</>;
}

beforeEach(() => { context = { canWrite: true, loadViewMeta: jest.fn() }; });

it('opens and closes the existing subtable setup from the menu', async () => {
  render(<Menu />);
  fireEvent.keyDown(screen.getByText('settings'), { key: 'Enter' });
  fireEvent.click(await screen.findByText('relatedSubtables.add'));
  fireEvent.click(screen.getByText('close setup'));
  expect(screen.queryByText('close setup')).toBeNull();
});

it.each([
  { canWrite: false }, { readOnly: true }, { loadViewMeta: undefined },
  { isDashboardWidget: true }, { isDocumentBlock: true },
  { dataSource: { type: 'history' } }, { variant: UIVariant.Publish },
])('does not expose setup in restricted contexts: %o', async (restriction) => {
  context = { ...context, ...restriction };
  render(<Menu />);
  fireEvent.keyDown(screen.getByText('settings'), { key: 'Enter' });
  expect(screen.queryByText('relatedSubtables.add')).toBeNull();
});

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

import { SkillImportDialog } from '../SkillImportDialog';

const mockApi = jest.fn();
const mockSave = jest.fn();

jest.mock('../api', () => ({
  agentApi: (...args: unknown[]) => mockApi(...args),
  saveItem: (...args: unknown[]) => mockSave(...args),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => 'rtl' } }) }));

function Harness({ onImported }: { onImported: (value: never) => void }) {
  const [open, setOpen] = useState(true);

  return <SkillImportDialog workspace='workspace' open={open} onOpenChange={setOpen} onImported={onImported} />;
}

beforeEach(() => {
  mockApi.mockReset().mockResolvedValue([]);
  mockSave.mockReset();
});

it('previews pasted instructions before saving and closes only after a successful save', async () => {
  const skill = { id: 'skill', version: 1, data: { name: 'Report', description: 'Reports', instructions: 'Read notes.' } };
  const imported = jest.fn();

  mockSave.mockResolvedValue(skill);
  render(<Harness onImported={imported} />);
  fireEvent.change(screen.getByLabelText('agentChatExperience.skillText'), {
    target: { value: '---\nname: Report\ndescription: Reports\n---\nRead notes.' },
  });
  fireEvent.click(screen.getByText('agentChatExperience.preview'));
  await screen.findByText('agentChatExperience.reviewSkill');
  expect(mockSave).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('agentChatExperience.addSkill'));
  await waitFor(() => expect(imported).toHaveBeenCalledWith(skill));
  expect(mockSave).toHaveBeenCalledWith('workspace', 'skill', skill.data, undefined);
});

it('requires explicit update and surfaces a changed version', async () => {
  const existing = { id: 'skill', version: 1, data: { name: 'Report', description: '', instructions: 'Old' } };

  mockApi.mockResolvedValueOnce([existing]).mockResolvedValueOnce([{ ...existing, version: 2 }]);
  render(<Harness onImported={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('agentChatExperience.skillText'), {
    target: { value: '---\nname: Report\n---\nNew' },
  });
  fireEvent.click(screen.getByText('agentChatExperience.preview'));
  await screen.findByText('agentChatExperience.updateWarning');
  fireEvent.click(screen.getByText('agentChatExperience.updateSkill'));
  await screen.findByRole('alert');
  expect(mockSave).not.toHaveBeenCalled();
  expect(screen.getByText('agentChatExperience.currentSkill')).toBeTruthy();
});

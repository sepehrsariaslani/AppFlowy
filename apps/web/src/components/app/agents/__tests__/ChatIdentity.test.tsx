import { fireEvent, render, screen } from '@testing-library/react';

import { ChatIdentity } from '../ChatIdentity';
import { ChatSkillControls } from '../ChatSkillControls';
import type { Agent } from '../api';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => 'rtl' } }) }));

const agent = {
  id: 'agent', version: 1, updated_at: '',
  data: { name: 'پژوهشگر', description: 'بررسی منابع', instructions: '', model: '', skills: ['one'],
    connections: [], tools: ['read'], sources: [], workspaceAccess: true, allTools: false,
    approvalMode: 'ask', autoSkills: false, memory: '', memoryEnabled: false },
} as Agent;

it('shows the configured agent and its capabilities separately from regular chat', () => {
  const edit = jest.fn();
  const view = render(<ChatIdentity agent={agent} onEdit={edit} />);

  expect(screen.getByText('پژوهشگر')).toBeTruthy();
  expect(screen.getByText('بررسی منابع')).toBeTruthy();
  expect(screen.getByText('agentChatExperience.agentMode')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('agentStudio.editAgent'));
  expect(edit).toHaveBeenCalled();
  view.rerender(<ChatIdentity />);
  expect(screen.getAllByText('agentChatExperience.normalMode').length).toBeGreaterThan(0);
  expect(screen.queryByText('پژوهشگر')).toBeNull();
});

it('selects workspace skills from the chat and opens the import dialog', () => {
  const skill = { id: 'one', version: 1, updated_at: '', data: { name: 'گزارش', description: 'شرح' } };
  const change = jest.fn();

  render(<ChatSkillControls workspace='workspace' skills={[skill]} selected={[]} disabled={false}
    onChange={change} onImported={jest.fn()} />);
  fireEvent.click(screen.getByLabelText('agentStudio.skills'));
  fireEvent.click(screen.getByRole('checkbox'));
  expect(change).toHaveBeenCalledWith([skill]);
  fireEvent.click(screen.getByText('agentChatExperience.importTitle'));
  expect(screen.getByText('agentChatExperience.importHelp')).toBeTruthy();
});

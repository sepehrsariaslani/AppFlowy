import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { SkillLibrary } from '../SkillLibrary';

const mockApi = jest.fn();
const mockSave = jest.fn();
const mockGo = jest.fn();

jest.mock('../api', () => ({
  agentApi: (...args: unknown[]) => mockApi(...args),
  saveItem: (...args: unknown[]) => mockSave(...args),
  notifyAgentsChanged: jest.fn(),
  AgentError: class AgentError extends Error { code: string; constructor(code: string) { super(code); this.code = code; } },
}));
jest.mock('../navigation', () => ({ useAgentNav: () => ({ go: mockGo }) }));
jest.mock('../i18n', () => ({ useAgentTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => 'rtl', language: 'fa' } }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const skill = {
  id: 'skill-1', version: 1, updated_at: '2026-12-01T10:00:00Z',
  data: { name: 'پژوهش', description: 'منابع', category: 'تحقیق', instructions: 'بررسی کن' },
  agents: [{ id: 'agent-1', name: 'پژوهشگر' }],
};
let savedViews: unknown[];

beforeEach(() => {
  savedViews = [];
  mockSave.mockReset();
  mockGo.mockReset();
  mockApi.mockReset().mockImplementation((_workspace: string, path: string, method?: string, data?: Record<string, unknown>) => {
    if (path.startsWith('skill-library/items?')) return Promise.resolve({ items: [skill], categories: ['تحقیق'], total: 1, nextOffset: null });
    if (path === 'skill-library/views' && (!method || method === 'GET')) return Promise.resolve(savedViews);
    if (path === 'skill-library/views' && method === 'POST') {
      const { name, ...config } = data ?? {};
      const view = { id: 'view-1', name, config, version: 1 };

      savedViews = [view];
      return Promise.resolve(view);
    }

    return Promise.reject(new Error('unexpected request'));
  });
});

it('shows real skill fields, opens linked agents and saves an inline category edit', async () => {
  const changed = jest.fn();

  mockSave.mockResolvedValue({ ...skill, version: 2 });
  render(<SkillLibrary workspace='workspace' onChanged={changed} />);
  await screen.findByText('پژوهش');
  expect(screen.getByRole('table')).toBeTruthy();
  fireEvent.click(screen.getByText('پژوهشگر'));
  expect(mockGo).toHaveBeenCalledWith('agents', 'agent-1');
  fireEvent.click(screen.getByLabelText('skillLibrary.editCategory'));
  const input = screen.getByRole('textbox', { name: 'skillLibrary.editCategory' });

  fireEvent.change(input, { target: { value: 'نوشتن' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith('workspace', 'skill', { ...skill.data, category: 'نوشتن' }, skill));
  await waitFor(() => expect(changed).toHaveBeenCalled());
});

it('creates a persistent named view and shows its gallery layout', async () => {
  render(<SkillLibrary workspace='workspace' onChanged={jest.fn()} />);
  await screen.findByText('پژوهش');
  fireEvent.click(screen.getByLabelText('skillLibrary.addView'));
  const dialog = screen.getByRole('dialog');

  expect(dialog).toBeTruthy();
  fireEvent.change(screen.getByLabelText('skillLibrary.viewName'), { target: { value: 'نمای پژوهش' } });
  fireEvent.change(screen.getByLabelText('skillLibrary.layout'), { target: { value: 'gallery' } });
  fireEvent.click(screen.getByText('agentStudio.save'));
  await screen.findByText('نمای پژوهش');
  expect(mockApi).toHaveBeenCalledWith('workspace', 'skill-library/views', 'POST',
    { name: 'نمای پژوهش', layout: 'gallery', sort: 'updated', direction: 'desc', category: '' });
  await waitFor(() => expect(screen.queryByRole('table')).toBeNull());
  expect(screen.getByText('منابع')).toBeTruthy();
});

it('applies category filters and opens the full skill editor', async () => {
  render(<SkillLibrary workspace='workspace' onChanged={jest.fn()} />);
  await screen.findByText('پژوهش');
  fireEvent.click(screen.getByText('skillLibrary.settings'));
  fireEvent.change(screen.getByLabelText('skillLibrary.filterCategory'), { target: { value: 'تحقیق' } });
  fireEvent.click(screen.getByText('skillLibrary.applyFilter'));
  await waitFor(() => expect(mockApi.mock.calls.some(([, path]) => String(path).includes('category=%D8'))).toBe(true));
  fireEvent.click(screen.getByText('پژوهش'));
  expect(screen.getByDisplayValue('بررسی کن')).toBeTruthy();
});

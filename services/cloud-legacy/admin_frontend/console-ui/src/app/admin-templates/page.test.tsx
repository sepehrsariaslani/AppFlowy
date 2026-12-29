import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { AdminTemplates, type AdminTemplatesCopy } from './page';

const copy: AdminTemplatesCopy = {
  title: 'Published templates',
  description: 'Manage published templates.',
  addHint: 'Publish from Hambaft.',
  openApp: 'Open Hambaft',
  name: 'Template name',
  descriptionColumn: 'Description',
  actions: 'Actions',
  search: 'Search templates',
  preview: 'Preview',
  edit: 'Edit details',
  none: 'No templates yet.',
  noResults: 'No matching templates.',
  clearSearch: 'Clear search',
};

afterEach(cleanup);

describe('admin template table', () => {
  it('renders only server-provided templates and keeps their real preview and edit links', () => {
    render(
      <AdminTemplates
        addUrl="https://app.example.invalid/templates/new"
        copy={copy}
        rows={[
          {
            id: 'template-1',
            name: 'Starter workspace',
            description: 'A shared workspace starter.',
            previewUrl: 'https://app.example.invalid/template/1',
            editUrl: 'https://app.example.invalid/template/1/edit',
          },
        ]}
      />,
    );

    expect(screen.getByText('Starter workspace')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Preview' }).getAttribute('href')).toBe('https://app.example.invalid/template/1');
    expect(screen.getByRole('link', { name: 'Edit details' }).getAttribute('href')).toBe('https://app.example.invalid/template/1/edit');
    expect(screen.getByRole('link', { name: 'Open Hambaft' }).getAttribute('href')).toBe('https://app.example.invalid/templates/new');
  });

  it('filters the current rows and provides a working clear action', () => {
    render(
      <AdminTemplates
        addUrl="https://app.example.invalid/templates/new"
        copy={copy}
        rows={[
          { id: 'template-1', name: 'Starter workspace', description: 'Starter', previewUrl: '/view/1', editUrl: '/edit/1' },
          { id: 'template-2', name: 'Project tracker', description: 'Projects', previewUrl: '/view/2', editUrl: '/edit/2' },
        ]}
      />,
    );

    fireEvent.change(screen.getByRole('searchbox', { name: copy.search }), { target: { value: 'project' } });
    expect(screen.queryByText('Starter workspace')).toBeNull();
    expect(screen.getByText('Project tracker')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.clearSearch }));
    expect(screen.getByText('Starter workspace')).toBeTruthy();
  });
});

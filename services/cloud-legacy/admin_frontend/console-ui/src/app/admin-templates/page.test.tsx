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
  totalLabel: 'Published templates',
  describedLabel: 'With descriptions',
  needsDescriptionLabel: 'Need descriptions',
  describedGroup: 'Descriptions complete',
  needsDescriptionGroup: 'Needs review',
  readOnlyHint: 'Read-only templates.',
};

afterEach(cleanup);

describe('admin template table', () => {
  it('renders only server-provided templates and keeps their real preview and edit links', () => {
    render(
      <AdminTemplates
        addUrl="https://app.example.invalid/templates/new"
        canManage
        copy={copy}
        rows={[
          {
            id: 'template-1',
            name: 'Starter workspace',
            description: 'A shared workspace starter.',
            descriptionMissing: false,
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
    expect(screen.getByRole('heading', { name: 'Descriptions complete' })).toBeTruthy();
    expect(screen.getByText('With descriptions')).toBeTruthy();
  });

  it('filters the current rows and provides a working clear action', () => {
    render(
      <AdminTemplates
        addUrl="https://app.example.invalid/templates/new"
        canManage
        copy={copy}
        rows={[
          { id: 'template-1', name: 'Starter workspace', description: 'Starter', descriptionMissing: false, previewUrl: '/view/1', editUrl: '/edit/1' },
          { id: 'template-2', name: 'Project tracker', description: '', descriptionMissing: true, previewUrl: '/view/2', editUrl: '/edit/2' },
        ]}
      />,
    );

    fireEvent.change(screen.getByRole('searchbox', { name: copy.search }), { target: { value: 'project' } });
    expect(screen.queryByText('Starter workspace')).toBeNull();
    expect(screen.getByText('Project tracker')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Needs review' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.clearSearch }));
    expect(screen.getByText('Starter workspace')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Descriptions complete' })).toBeTruthy();
  });

  it('groups rows by the server-provided missing-description marker', () => {
    render(
      <AdminTemplates
        addUrl="/templates/new"
        canManage
        copy={copy}
        rows={[
          { id: 'template-1', name: 'Has description', description: 'Details', descriptionMissing: false, previewUrl: '/view/1', editUrl: '/edit/1' },
          { id: 'template-2', name: 'Needs description', description: '', descriptionMissing: true, previewUrl: '/view/2', editUrl: '/edit/2' },
        ]}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Descriptions complete' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Needs review' })).toBeTruthy();
    expect(screen.getByText('Has description')).toBeTruthy();
    expect(screen.getByText('Needs description')).toBeTruthy();
    expect(screen.getAllByRole('table')).toHaveLength(2);
  });

  it('keeps template rows readable and hides mutation links for admins outside the Cloud allowlist', () => {
    render(
      <AdminTemplates
        addUrl=""
        canManage={false}
        copy={copy}
        rows={[{ id: 'template-1', name: 'Starter workspace', description: 'Starter', descriptionMissing: false, previewUrl: '/view/1', editUrl: '/edit/1' }]}
      />,
    );

    expect(screen.getByText('Starter workspace')).toBeTruthy();
    expect(screen.getByText(copy.readOnlyHint)).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.preview }).getAttribute('href')).toBe('/view/1');
    expect(screen.queryByRole('link', { name: copy.edit })).toBeNull();
    expect(screen.queryByRole('link', { name: copy.openApp })).toBeNull();
  });
});

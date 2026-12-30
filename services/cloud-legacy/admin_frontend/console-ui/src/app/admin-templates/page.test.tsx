import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

vi.mock('@astryxdesign/core/Dialog', () => ({
  Dialog: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) => isOpen ? <div role="dialog">{children}</div> : null,
  DialogHeader: ({ title }: { title: ReactNode }) => <h2>{title}</h2>,
}));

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
  categoriesTitle: 'Template categories',
  categoriesDescription: 'Manage published template categories.',
  addCategory: 'Add category',
  categoryName: 'Category name',
  categoryIcon: 'Icon',
  categoryColor: 'Background color',
  categoryDescription: 'Category description',
  categoryType: 'Category type',
  categoryUseCase: 'Use case',
  categoryFeature: 'Feature',
  categoryPriority: 'Display priority',
  editCategory: 'Edit category',
  deleteCategory: 'Delete category',
  saveCategory: 'Save category',
  cancel: 'Cancel',
  confirmDeleteTitle: 'Delete category?',
  confirmDeleteDescription: 'The category will be removed.',
  confirmDelete: 'Confirm delete',
  categoriesLoading: 'Loading categories',
  categoriesFailed: 'Categories could not be loaded.',
  categoriesEmpty: 'No categories yet.',
  retryCategories: 'Retry',
  categoryNameRequired: 'Enter a category name.',
  categoryDetailsRequired: 'Complete the category details.',
  iconProject: 'Project',
  iconEngineering: 'Engineering',
  iconStartups: 'Startups',
  iconSchools: 'Schools',
  iconMarketing: 'Marketing',
  iconManagement: 'Management',
  iconHumanResources: 'Human resources',
  iconSales: 'Sales',
  iconTeamMeetings: 'Team meetings',
  iconAi: 'AI',
  iconDocs: 'Docs',
  iconWiki: 'Wiki',
  iconDatabase: 'Database',
  iconKanban: 'Kanban',
  categorySaveFailed: 'Category could not be saved.',
  categoryDeleteFailed: 'Category could not be deleted.',
  categorySaved: 'Category saved.',
  categoryDeleted: 'Category deleted.',
  categoryActions: 'Category actions',
  editMetadata: 'Edit template details',
  templateAbout: 'About this template',
  templateViewUrl: 'Template display URL',
  templateCategories: 'Categories',
  templateCreator: 'Creator',
  templateNew: 'New template',
  templateFeatured: 'Featured template',
  templateRelated: 'Related template IDs',
  templateRelatedHelp: 'One ID per line.',
  templateLoading: 'Loading template details',
  templateLoadFailed: 'Could not load template details.',
  saveTemplate: 'Save template',
  templateSaved: 'Template saved.',
  templateSaveFailed: 'Could not save template.',
  deleteTemplate: 'Remove from catalog',
  templateDeleteTitle: 'Remove template?',
  templateDeleteDescription: 'Only the catalog record is removed.',
  templateDeleted: 'Template removed.',
  templateDeleteFailed: 'Could not remove template.',
  creatorsTitle: 'Template creators',
  creatorsDescription: 'Manage creators.',
  addCreator: 'Add creator',
  creatorName: 'Creator name',
  creatorAvatar: 'Avatar URL',
  creatorLinks: 'Creator links',
  creatorLinksHelp: 'One type|URL pair per line.',
  editCreator: 'Edit creator',
  saveCreator: 'Save creator',
  creatorsLoading: 'Loading creators',
  creatorsFailed: 'Could not load creators.',
  creatorsEmpty: 'No creators.',
  creatorNameRequired: 'Enter the creator name.',
  creatorLinksInvalid: 'Use type|URL.',
  creatorSaved: 'Creator saved.',
  creatorSaveFailed: 'Could not save creator.',
  creatorCount: 'Template count',
  creatorIdRequired: 'Select a creator.',
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('admin template table', () => {
  it('renders only server-provided templates and keeps their real preview and edit links', () => {
    render(
      <AdminTemplates
        addUrl="https://app.example.invalid/templates/new"
        categoryApiUrl=""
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
        categoryApiUrl=""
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
        categoryApiUrl=""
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
        categoryApiUrl=""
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

  it('loads categories and performs create, update, and confirmed delete through the same-origin API', async () => {
    let categories = [{
      id: 'category-1',
      name: 'Planning',
      icon: 'project',
      bg_color: 'blue',
      description: 'Planning templates',
      category_type: 0,
      priority: 1,
    }];
    const calls: Array<{ url: string; method: string; body?: string; headers?: HeadersInit }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined, headers: init?.headers });
      if (method === 'GET') return { ok: true, json: async () => ({ data: { categories } }) };
      if (method === 'POST') {
        categories = [{ ...JSON.parse(String(init?.body)), id: 'category-2' }, ...categories];
        return { ok: true, json: async () => ({ data: categories[0] }) };
      }
      if (method === 'PUT') {
        const id = url.split('/').at(-1);
        categories = categories.map((category) => category.id === id ? { ...category, ...JSON.parse(String(init?.body)) } : category);
        return { ok: true, json: async () => ({ data: categories.find((category) => category.id === id) }) };
      }
      categories = categories.filter((category) => category.id !== url.split('/').at(-1));
      return { ok: true, json: async () => ({ data: null }) };
    }));

    render(<AdminTemplates addUrl="" categoryApiUrl="/web-api/admin/template-categories" canManage copy={copy} rows={[]} />);

    expect(await screen.findByText('Planning')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.addCategory }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: /Category name/ }), { target: { value: 'Design' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Category description/ }), { target: { value: 'Design templates' } });
    fireEvent.click(screen.getByRole('button', { name: copy.saveCategory }));
    expect(await screen.findByText('Design')).toBeTruthy();

    const planningRow = screen.getByText('Planning').closest('tr');
    expect(planningRow).toBeTruthy();
    fireEvent.click(within(planningRow!).getByRole('button', { name: copy.editCategory }));
    fireEvent.change(screen.getByRole('textbox', { name: /Category name/ }), { target: { value: 'Roadmaps' } });
    fireEvent.click(screen.getByRole('button', { name: copy.saveCategory }));
    expect(await screen.findByText('Roadmaps')).toBeTruthy();

    const designRow = screen.getByText('Design').closest('tr');
    fireEvent.click(within(designRow!).getByRole('button', { name: copy.deleteCategory }));
    fireEvent.click(screen.getByRole('button', { name: copy.confirmDelete }));
    await waitFor(() => expect(screen.queryByText('Design')).toBeNull());

    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST', 'GET', 'PUT', 'GET', 'DELETE']);
    expect(calls[1]?.url).toBe('/web-api/admin/template-categories');
    expect(calls[1]?.headers).toMatchObject({ 'HX-Request': 'true', 'Content-Type': 'application/json' });
    expect(JSON.parse(calls[1]?.body ?? '{}')).toMatchObject({ icon: 'project', bg_color: '#FFF5F5', description: 'Design templates' });
    expect(calls[3]?.url).toBe('/web-api/admin/template-categories/category-1');
    expect(calls[5]?.url).toBe('/web-api/admin/template-categories/category-2');
  });

  it('loads a real template, saves its metadata, and removes only its catalog record after confirmation', async () => {
    const calls: Array<{ url: string; method: string; body?: string; headers?: HeadersInit }> = [];
    const categories = [{ id: 'category-1', name: 'Planning', icon: 'project', bg_color: 'blue', description: 'Planning', category_type: 0, priority: 1 }];
    const creators = [{ id: 'creator-1', name: 'Hambaft', avatar_url: '', account_links: [], number_of_templates: 1 }];
    const template = {
      view_id: 'view-1',
      name: 'Starter',
      description: 'Before',
      about: 'Details',
      view_url: 'https://app.example.invalid/view-1',
      categories: [{ id: 'category-1' }],
      creator: { id: 'creator-1' },
      is_new_template: false,
      is_featured: false,
      related_templates: [{ view_id: 'view-2' }],
    };
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined, headers: init?.headers });
      if (url === '/web-api/admin/template-categories') return { ok: true, json: async () => ({ data: { categories } }) };
      if (url === '/web-api/admin/template-creators') return { ok: true, json: async () => ({ data: { creators } }) };
      if (method === 'GET') return { ok: true, json: async () => ({ data: { template } }) };
      return { ok: true, json: async () => ({ data: null }) };
    }));

    render(
      <AdminTemplates
        addUrl=""
        categoryApiUrl="/web-api/admin/template-categories"
        creatorApiUrl="/web-api/admin/template-creators"
        templateApiUrl="/web-api/admin/templates"
        canManage
        copy={copy}
        rows={[{ id: 'view-1', name: 'Starter', description: 'Before', descriptionMissing: false, previewUrl: '/view/1', editUrl: '/edit/1' }]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: copy.editMetadata }));
    expect(await screen.findByDisplayValue('Starter')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: copy.descriptionColumn }), { target: { value: 'After' } });
    fireEvent.click(screen.getByRole('button', { name: copy.saveTemplate }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const update = calls.find((call) => call.method === 'PUT');
    expect(update?.url).toBe('/web-api/admin/templates/view-1');
    expect(update?.headers).toMatchObject({ 'HX-Request': 'true', 'Content-Type': 'application/json' });
    expect(JSON.parse(update?.body ?? '{}')).toMatchObject({ name: 'Starter', description: 'After', creator_id: 'creator-1', category_ids: ['category-1'], related_view_ids: ['view-2'] });
    expect(screen.getByText('After')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: copy.deleteTemplate }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.confirmDelete }));
    await waitFor(() => expect(screen.queryByText('Starter')).toBeNull());
    expect(calls.find((call) => call.method === 'DELETE')?.url).toBe('/web-api/admin/templates/view-1');
  });

  it('creates and updates creators through the protected same-origin API', async () => {
    let creators = [{ id: 'creator-1', name: 'Hambaft', avatar_url: '', account_links: [], number_of_templates: 1 }];
    const calls: Array<{ url: string; method: string; body?: string; headers?: HeadersInit }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined, headers: init?.headers });
      if (method === 'GET') return { ok: true, json: async () => ({ data: { creators } }) };
      if (method === 'POST') {
        creators = [{ ...JSON.parse(String(init?.body)), id: 'creator-2', number_of_templates: 0 }, ...creators];
        return { ok: true, json: async () => ({ data: creators[0] }) };
      }
      creators = creators.map((creator) => creator.id === url.split('/').at(-1) ? { ...creator, ...JSON.parse(String(init?.body)) } : creator);
      return { ok: true, json: async () => ({ data: creators.find((creator) => creator.id === url.split('/').at(-1)) }) };
    }));

    render(<AdminTemplates addUrl="" categoryApiUrl="" creatorApiUrl="/web-api/admin/template-creators" canManage copy={copy} rows={[]} />);
    expect(await screen.findByText('Hambaft')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.addCreator }));
    fireEvent.change(screen.getByRole('textbox', { name: /Creator name/ }), { target: { value: 'New creator' } });
    fireEvent.change(screen.getByRole('textbox', { name: copy.creatorLinks }), { target: { value: 'twitter|https://example.invalid/profile' } });
    fireEvent.click(screen.getByRole('button', { name: copy.saveCreator }));
    expect(await screen.findByText('New creator')).toBeTruthy();

    const hambaftRow = screen.getByText('Hambaft').closest('tr');
    fireEvent.click(within(hambaftRow!).getByRole('button', { name: copy.editCreator }));
    fireEvent.change(screen.getByRole('textbox', { name: /Creator name/ }), { target: { value: 'Hambaft Studio' } });
    fireEvent.click(screen.getByRole('button', { name: copy.saveCreator }));
    expect(await screen.findByText('Hambaft Studio')).toBeTruthy();

    expect(calls.map((call) => call.method)).toEqual(['GET', 'POST', 'GET', 'PUT', 'GET']);
    expect(JSON.parse(calls[1]?.body ?? '{}')).toMatchObject({ name: 'New creator', account_links: [{ link_type: 'twitter', url: 'https://example.invalid/profile' }] });
    expect(calls[3]?.url).toBe('/web-api/admin/template-creators/creator-1');
    expect(calls[3]?.headers).toMatchObject({ 'HX-Request': 'true', 'Content-Type': 'application/json' });
  });
});

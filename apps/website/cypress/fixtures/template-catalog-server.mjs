// Used only by the isolated browser CI; no production API or network writes.
import { createServer } from 'node:http';

const category = {
  id: 'catalog-test-category', name: 'Project Management Fixture', icon: 'project',
  bg_color: '#FFFFFF', description: 'Synthetic catalog entry for website CI.',
  category_type: 0, rank: 0,
};

const templateId = 'c0ffee00-1000-4000-8000-000000000001';
const template = {
  view_id: templateId, created_at: '2026-01-01T00:00:00Z',
  name: 'Agency Planning Fixture', description: 'Synthetic agency project template.',
  view_url: 'http://127.0.0.1:3911/fixture/agency-planning',
  categories: [category], primary_category_id: category.id,
  creator: {
    id: 'fixture-creator', name: 'Fixture Creator', avatar_url: '/images/templates/fixture-missing-creator.svg',
    account_links: [
      { link_type: 'linkedin', url: 'https://profiles.example.invalid/fixture' },
      { link_type: 'portfolio-fixture', url: 'https://portfolio.example.invalid/fixture' },
    ],
  },
  is_new_template: false, featured: false,
  publish_info: {
    namespace: 'fixture', publish_name: 'agency-planning', view_id: templateId,
    publisher_email: 'fixture@example.invalid', publish_timestamp: '2026-01-01T00:00:00Z',
  },
  about: '## About the fixture\nA synthetic catalog entry.',
  related_templates: [],
};

// Distinct names and IDs can share the same canonical category pathname.
const categoryVariant = { ...category, id: 'catalog-test-category-variant', name: 'project-management-fixture', rank: 1 };

const noPreviewId = 'c0ffee00-1000-4000-8000-000000000002';
const noPreviewTemplate = {
  ...template,
  view_id: noPreviewId,
  name: 'Unavailable Preview Fixture',
  view_url: '',
  publish_info: { ...template.publish_info, view_id: noPreviewId, publish_name: 'unavailable-preview' },
};

const catalog = new Map([
  ['/api/template-center/category', { categories: [category, categoryVariant] }],
  ['/api/template-center/template', { templates: [template, noPreviewTemplate] }],
  ['/api/template-center/template/' + templateId, template],
  ['/api/template-center/template/' + noPreviewId, noPreviewTemplate],
  ['/api/template-center/homepage', { featured_templates: [], new_templates: [], template_groups: [] }],
]);

createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://127.0.0.1:3911');
  if (request.method === 'GET' && pathname === '/fixture/agency-planning') {
    response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Fixture preview</title>');
    return;
  }
  const data = catalog.get(pathname);
  if (request.method !== 'GET' || !data) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 0, data }));
}).listen(3911, '127.0.0.1');

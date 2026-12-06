// Used only by the isolated browser CI; no production API or network writes.
import { createServer } from 'node:http';

const category = {
  id: 'catalog-test-category', name: 'Project Management Fixture', icon: 'project',
  bg_color: '#FFFFFF', description: 'Synthetic catalog entry for website CI.',
  category_type: 0, rank: 0,
};

const catalog = new Map([
  ['/api/template-center/category', { categories: [category] }],
  ['/api/template-center/template', { templates: [] }],
  ['/api/template-center/homepage', { featured_templates: [], new_templates: [], template_groups: [] }],
]);

createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://127.0.0.1:3911');
  const data = catalog.get(pathname);
  if (request.method !== 'GET' || !data) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 0, data }));
}).listen(3911, '127.0.0.1');

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const template = readFileSync(new URL('../../templates/pages/login.html', import.meta.url), 'utf8');
const adminTemplate = readFileSync(new URL('../../templates/pages/admin_home.html', import.meta.url), 'utf8');
const adminSidebar = readFileSync(new URL('../../templates/components/admin_sidebar.html', import.meta.url), 'utf8');

test('Askama login template keeps existing sign-in, signup, redirect, and OAuth inputs', () => {
  for (const contract of [
    'data-sign-in-url="{{ path_prefix }}/web-api/signin"',
    'data-sign-up-url="{{ path_prefix }}/web-api/signup"',
    'name="redirect_to" value="{{ redirect_to|escape }}"',
    'data-auth-provider',
    '/gotrue/authorize?provider={{ provider|escape }}',
    '{{ path_prefix }}/assets/console-ui/assets/console-app.js',
    '{{ path_prefix }}/assets/console-ui/assets/console-app.css',
  ]) {
    assert.ok(template.includes(contract), `missing login contract: ${contract}`);
  }
});

test('Askama admin template preserves server metrics and real navigation routes for the Astryx shell', () => {
  for (const contract of [
    'id="admin-console-root"',
    'data-console-dashboard-url="{{ path_prefix }}/web/admin/home"',
    'data-console-user-panel-url="{{ path_prefix }}/web/home"',
    'id="console-legacy-nav"',
    'id="sidebar-content"',
    '{{ metric.label|escape }}',
    '{{ metric.value|escape }}',
    'components/admin_sidebar.html',
    '{{ path_prefix }}/assets/console-ui/assets/console-app.js',
    '{{ path_prefix }}/assets/console-ui/assets/console-app.css',
  ]) {
    assert.ok(adminTemplate.includes(contract), `missing admin shell contract: ${contract}`);
  }
  assert.ok(adminSidebar.includes('hx-get="../../web/components/admin/users"'), 'admin user list route should stay server-owned');
});

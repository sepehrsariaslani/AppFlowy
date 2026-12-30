import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const template = readFileSync(new URL('../../templates/pages/login.html', import.meta.url), 'utf8');
const adminTemplate = readFileSync(new URL('../../templates/pages/admin_home.html', import.meta.url), 'utf8');
const adminSidebar = readFileSync(new URL('../../templates/components/admin_sidebar.html', import.meta.url), 'utf8');
const consoleMain = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8');
const viteConfig = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
const faTranslations = JSON.parse(readFileSync(new URL('../../../../../frontend/resources/translations/fa.json', import.meta.url), 'utf8'));
const enTranslations = JSON.parse(readFileSync(new URL('../../../../../frontend/resources/translations/en-US.json', import.meta.url), 'utf8'));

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

test('Login UI is loaded only for the login route', () => {
  const loginRootIndex = consoleMain.indexOf('if (loginRoot && loginConfig)');
  const loginModuleIndex = consoleMain.indexOf("import('./app/login-card/page')");
  assert.ok(loginRootIndex >= 0, 'login root guard should exist');
  assert.ok(loginModuleIndex > loginRootIndex, 'login module should load after the login root guard');
  assert.doesNotMatch(consoleMain, /import\s*\{\s*LoginCard\b/, 'login card should not be in the shared static imports');
});

test('Askama admin template preserves server metrics and real navigation routes for the Astryx shell', () => {
  for (const contract of [
    'id="admin-console-root"',
    'data-console-dashboard-url="{{ path_prefix }}/web/admin/home"',
    'data-console-incidents-url="{{ path_prefix }}/web/admin/incidents"',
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

test('Vite bundles every console message used by the React shell in both locales', () => {
  const keyBlock = viteConfig.match(/const consoleTranslationKeys = \[([\s\S]*?)\] as const;/)?.[1];
  assert.ok(keyBlock, 'Vite translation key list should exist');
  const configuredKeys = new Set([...keyBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]));
  const usedKeys = new Set([...consoleMain.matchAll(/\bmessages\.([A-Za-z][A-Za-z0-9_]*)/g)].map((match) => match[1]));
  const missing = [];

  for (const key of usedKeys) {
    if (!configuredKeys.has(key)) missing.push(`Vite: ${key}`);
    if (typeof faTranslations.webConsole?.[key] !== 'string' || !faTranslations.webConsole[key]) missing.push(`fa.json: ${key}`);
    if (typeof enTranslations.webConsole?.[key] !== 'string' || !enTranslations.webConsole[key]) missing.push(`en-US.json: ${key}`);
  }
  assert.deepEqual(missing, [], 'Every React console message must be bundled and translated');
});

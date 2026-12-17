import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const english = JSON.parse(readFileSync(new URL('../../src/@types/translations/en.json', import.meta.url), 'utf8'));
const persian = JSON.parse(readFileSync(new URL('../../src/@types/translations/fa.json', import.meta.url), 'utf8'));
const agentStudioSource = readFileSync(new URL('../../src/components/app/agents/AgentStudio.tsx', import.meta.url), 'utf8');

// Old Persian-only keys retained from earlier locale versions; none are used in source code.
const legacyPersianOnlyKeys = new Set([
  'calendar.day',
  'signIn.loginAsGuestButtonText',
  'settings.appearance.themeUpload.failure',
  'settings.shortcuts.shortcutsLabel',
  'settings.shortcuts.command',
  'settings.shortcuts.keyBinding',
  'settings.shortcuts.addNewCommand',
  'settings.shortcuts.updateShortcutStep',
  'settings.shortcuts.shortcutIsAlreadyUsed',
  'settings.shortcuts.resetToDefault',
  'settings.shortcuts.couldNotLoadErrorMsg',
  'settings.shortcuts.couldNotSaveErrorMsg',
  'document.plugins.openAI',
]);

// These are product names, file formats, key labels, or value-only templates.
const allowedEnglishValues = new Set([
  'appName',
  'shareAction.markdown',
  'shareAction.html',
  'shareAction.csv',
  'importPanel.csv',
  'importPanel.html',
  'importPanel.pdf',
  'importPanel.importingCount',
  'questionBubble.markdown',
  'notifications.export.path',
  'button.esc',
  'settings.mcp.menuLabel',
  'settings.mcp.title',
  'settings.workspacePage.dateTime.dateFormat.iso',
  'settings.workspacePage.dateTime.dateFormat.dmy',
  'settings.planPage.planUsage.proBadge',
  'settings.billingPage.plan.proLabel',
  'settings.comparePlanDialog.proPlan.title',
  'settings.appearance.layoutDirection.ltr',
  'settings.appearance.layoutDirection.rtl',
  'settings.appearance.textDirection.ltr',
  'settings.appearance.textDirection.rtl',
  'settings.appearance.textDirection.auto',
  'settings.appearance.dateFormat.iso',
  'settings.appearance.dateFormat.dmy',
  'settings.appearance.members.memberLimitExceededProContact',
  'grid.media.moreFilesHint',
  'grid.media.attachmentsHint',
  'grid.media.extraCount',
  'document.date.timeHintTextInTwelveHour',
  'document.date.timeHintTextInTwentyFourHour',
  'document.plugins.pdf.name',
  'document.imageBlock.unsplash.label',
  'document.imageBlock.interactiveViewer.toolbar.scalePercentage',
  'board.media.cardText',
  'editor.heading1',
  'editor.heading2',
  'editor.heading3',
  'editor.urlHint',
  'editor.ltr',
  'editor.rtl',
  'editor.regex',
  'subscribe.featureBullet',
  'subscribe.value.forms',
  'mcp.setup.claude.name',
  'mcp.setup.chatgpt.name',
]);

const placeholderPattern = /\{\{[^{}]*\}\}|(?<!\{)\{[^{}]*\}(?!\})|<[^>]+>|@:[A-Za-z0-9_.-]+|`[^`]*`/g;

function placeholders(value) {
  return [...value.matchAll(placeholderPattern)].map(([token]) => token).sort();
}

function leafPaths(node, path = '', paths = []) {
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) leafPaths(value, path ? `${path}.${key}` : key, paths);
  } else {
    paths.push(path);
  }
  return paths;
}

function compareNode(source, translated, path = '') {
  if (Array.isArray(source)) {
    assert.ok(Array.isArray(translated), `${path || '<root>'}: Persian value must be an array`);
    assert.equal(translated.length, source.length, `${path}: array length differs`);
    source.forEach((value, index) => compareNode(value, translated[index], `${path}[${index}]`));
    return;
  }

  if (source && typeof source === 'object') {
    assert.ok(translated && typeof translated === 'object' && !Array.isArray(translated), `${path || '<root>'}: Persian value must be an object`);
    for (const [key, value] of Object.entries(source)) {
      assert.ok(Object.hasOwn(translated, key), `${path ? `${path}.` : ''}${key}: missing Persian key`);
      compareNode(value, translated[key], path ? `${path}.${key}` : key);
    }
    return;
  }

  if (typeof source !== 'string') return;

  assert.equal(typeof translated, 'string', `${path}: Persian value must be a string`);
  assert.deepEqual(placeholders(translated), placeholders(source), `${path}: placeholders or inline tags changed`);
  assert.equal((translated.match(/\n/g) ?? []).length, (source.match(/\n/g) ?? []).length, `${path}: line breaks changed`);
  if (source.trim() && source === translated) {
    assert.ok(allowedEnglishValues.has(path), `${path}: untranslated English value`);
  }
}

test('Persian locale covers English keys and preserves placeholders', () => {
  compareNode(english, persian);
  const englishPaths = new Set(leafPaths(english));
  const persianOnlyPaths = leafPaths(persian).filter((path) => !englishPaths.has(path)).sort();
  assert.deepEqual(persianOnlyPaths, [...legacyPersianOnlyKeys].sort(), 'unexpected Persian-only keys');
});

test('AgentStudio direct localization keys exist in English and Persian', () => {
  const keys = [...agentStudioSource.matchAll(/t\(['"]agentStudio\.([A-Za-z0-9_]+)['"]\)/g)]
    .map(([, key]) => key);
  assert.ok(keys.length > 0, 'expected to find AgentStudio localization keys');
  for (const key of new Set(keys)) {
    assert.ok(Object.hasOwn(english.agentStudio, key), `agentStudio.${key}: missing English key`);
    assert.ok(Object.hasOwn(persian.agentStudio, key), `agentStudio.${key}: missing Persian key`);
  }
});

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const html = readFileSync(join(__dirname, '../../templates/components/message.html'), 'utf8');
const script = html.match(/<script>([\s\S]+)<\/script>/)[1];

function fixture(lang) {
  const messages = [];
  const timers = [];
  const context = {
    document: {
      documentElement: { lang },
      body: { appendChild: (box) => messages.push(box) },
      createElement: () => ({
        attributes: {}, style: {}, classList: { add() {} },
        setAttribute(key, value) { this.attributes[key] = value; },
        remove() { this.removed = true; },
        set innerHTML(_) { assert.fail('Messages must remain literal text'); },
      }),
    },
    getComputedStyle: () => ({ getPropertyValue: () => '#123456' }),
    setTimeout: (callback, delay) => timers.push({ callback, delay }),
  };
  runInNewContext(script, context);
  return { messages, timers, context };
}

test('Persian console errors keep original diagnostics as readable literal text', () => {
  const { messages, context } = fixture('fa');
  context.displayHttpFail(409, 'Conflict', '<sample>\nMore detail');
  assert.equal(messages[0].textContent, 'درخواست انجام نشد.\n409: Conflict\n<sample>\nMore detail');
  assert.equal(messages[0].attributes.role, 'alert');
});

test('shared English shell keeps status and diagnostics without Persian copy', async () => {
  const { messages, context } = fixture('en');
  context.displayHttpStatusAndPayload({ status: 400, statusText: 'Bad request', text: async () => 'Body' });
  await Promise.resolve();
  assert.equal(messages[0].textContent, '400: Bad request\nBody');
});

test('success remains a status notice and keeps the existing lifetime', () => {
  const { messages, timers, context } = fixture('fa');
  context.displaySuccess('انجام شد');
  assert.equal(messages[0].textContent, 'انجام شد');
  assert.equal(messages[0].attributes.role, 'status');
  assert.equal(timers[0].delay, 2500);
  timers[0].callback();
  assert.equal(messages[0].removed, true);
});

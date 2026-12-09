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
  assert.equal(messages[0].textContent, 'درخواست با وضعیت فعلی سازگار نیست.\n409: Conflict\n<sample>\nMore detail');
  assert.equal(messages[0].attributes.role, 'alert');
});

test('shared English shell keeps status and diagnostics without Persian copy', async () => {
  const { messages, context } = fixture('en');
  context.displayHttpStatusAndPayload({ status: 400, statusText: 'Bad request', text: async () => 'Body' });
  await Promise.resolve();
  assert.equal(messages[0].textContent, '400: Bad request\nBody');
  context.displayHttpFail(504, 'Gateway Timeout', 'Fixture');
  assert.equal(messages[1].textContent, '504: Gateway Timeout\nFixture');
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

test('only known admin success messages are localized in the Persian shell', () => {
  const fa = fixture('fa');
  for (const [original, translated] of [
    ['User created', 'کاربر ساخته شد.'],
    ['Password changed', 'رمز عبور تغییر کرد.'],
    ['SSO Added', 'ارائه‌دهندهٔ ورود یکپارچه اضافه شد.'],
    ['SSO Deleted', 'ارائه‌دهندهٔ ورود یکپارچه حذف شد.'],
    ['success', 'عملیات انجام شد.'],
    ['<new> result', '<new> result'],
  ]) {
    fa.context.displaySuccess(original);
    assert.equal(fa.messages.at(-1).textContent, translated);
    assert.equal(fa.messages.at(-1).attributes.role, 'status');
  }
  const en = fixture('en');
  en.context.displaySuccess('User created');
  assert.equal(en.messages[0].textContent, 'User created');
});

test('only recognized numeric HTTP statuses get a specific explanation', () => {
  const fa = fixture('fa');
  for (const [status, summary] of [
    [400, 'درخواست معتبر نیست.'],
    [401, 'برای این درخواست باید وارد شوید.'],
    [403, 'دسترسی لازم برای این درخواست وجود ندارد.'],
    [404, 'مورد درخواستی پیدا نشد.'],
    [413, 'حجم درخواست بیشتر از حد مجاز است.'],
    [415, 'قالب دادهٔ فرستاده‌شده پشتیبانی نمی‌شود.'],
    [422, 'سرور نتوانست دادهٔ درخواست را پردازش کند.'],
    [429, 'تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره امتحان کنید.'],
    [409, 'درخواست با وضعیت فعلی سازگار نیست.'],
    [500, 'سرور نتوانست درخواست را کامل کند.'],
    [502, 'پاسخ سرویس پشتیبان معتبر نبود.'],
    [503, 'سرویس موقتاً در دسترس نیست.'],
    [504, 'پاسخ سرویس پشتیبان به‌موقع نرسید.'],
    [418, 'درخواست انجام نشد.'],
  ]) {
    fa.context.displayHttpFail(status, 'Reason', '<raw>');
    assert.equal(fa.messages.at(-1).textContent, `${summary}\n${status}: Reason\n<raw>`);
    assert.equal(fa.messages.at(-1).attributes.role, 'alert');
  }
});

test('unconfirmed Persian responses do not report success or display their raw body', () => {
  const fa = fixture('fa');
  for (const raw of ['<html>Unexpected content</html>', '', 'null', '{}', '{"message":" "}', '{"code":1,"message":"success"}']) {
    fa.context.displayConsoleActionResult(raw);
    assert.equal(fa.messages.at(-1).textContent, 'نتیجهٔ درخواست تأیید نشد. پیش از تلاش دوباره، وضعیت را بررسی کنید.');
    assert.equal(fa.messages.at(-1).attributes.role, 'alert');
  }
  fa.context.displayConsoleActionResult('{"code":0,"message":"User created"}');
  assert.equal(fa.messages.at(-1).textContent, 'کاربر ساخته شد.');
  assert.equal(fa.messages.at(-1).attributes.role, 'status');
});

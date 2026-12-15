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

test('Persian console errors show localized summaries without English backend details', () => {
  const { messages, context } = fixture('fa');
  context.displayHttpFail(409, 'Conflict', '<sample>\nMore detail');
  assert.equal(messages[0].textContent, 'درخواست با وضعیت فعلی سازگار نیست.\nکد خطا: 409');
  assert.doesNotMatch(messages[0].textContent, /Conflict|sample|More detail/);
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
  context.displaySuccess('User created');
  assert.equal(messages[0].textContent, 'کاربر ساخته شد.');
  assert.equal(messages[0].attributes.role, 'status');
  assert.equal(timers[0].delay, 2500);
  timers[0].callback();
  assert.equal(messages[0].removed, true);
});

test('admin success messages use Persian copy and unknown messages use a safe fallback', () => {
  const fa = fixture('fa');
  for (const [original, translated] of [
    ['User created', 'کاربر ساخته شد.'],
    ['Password changed', 'رمز عبور تغییر کرد.'],
    ['SSO Added', 'ارائه‌دهندهٔ ورود یکپارچه اضافه شد.'],
    ['SSO Deleted', 'ارائه‌دهندهٔ ورود یکپارچه حذف شد.'],
    ['Invitation sent', 'دعوت‌نامه ارسال شد.'],
    ['Left workspace', 'از فضای کاری خارج شدید.'],
    ['Email Verification Sent', 'ایمیل تأیید ارسال شد.'],
    ['Magic Link Sent', 'پیوند ورود ارسال شد.'],
    ['success', 'عملیات انجام شد.'],
    ['<new> result', 'عملیات انجام شد.'],
  ]) {
    fa.context.displaySuccess(original);
    assert.equal(fa.messages.at(-1).textContent, translated);
    assert.equal(fa.messages.at(-1).attributes.role, 'status');
  }
  const en = fixture('en');
  en.context.displaySuccess('User created');
  assert.equal(en.messages[0].textContent, 'User created');
});

test('Persian HTTP errors show a localized summary and status code only', () => {
  const fa = fixture('fa');
  for (const [status, summary] of [
    [400, 'درخواست معتبر نیست.'],
    [401, 'برای این درخواست باید وارد شوید.'],
    [403, 'دسترسی لازم برای این درخواست وجود ندارد.'],
    [404, 'مورد درخواستی پیدا نشد.'],
    [408, 'زمان انتظار برای پاسخ تمام شد. دوباره تلاش کنید.'],
    [413, 'حجم درخواست بیشتر از حد مجاز است.'],
    [415, 'قالب دادهٔ فرستاده‌شده پشتیبانی نمی‌شود.'],
    [422, 'اطلاعات واردشده قابل پردازش نیست.'],
    [429, 'تعداد درخواست‌ها زیاد است؛ کمی بعد دوباره امتحان کنید.'],
    [409, 'درخواست با وضعیت فعلی سازگار نیست.'],
    [500, 'خطای داخلی رخ داد. اگر مشکل ادامه داشت، با پشتیبانی تماس بگیرید.'],
    [502, 'سرویس بالادستی پاسخ نداد. کمی بعد دوباره تلاش کنید.'],
    [503, 'سرویس موقتاً در دسترس نیست.'],
    [504, 'پاسخ سرویس دیر رسید. کمی بعد دوباره تلاش کنید.'],
    [418, 'درخواست انجام نشد.'],
  ]) {
    fa.context.displayHttpFail(status, 'Reason', '<raw>');
    assert.equal(fa.messages.at(-1).textContent, `${summary}\nکد خطا: ${status}`);
    assert.doesNotMatch(fa.messages.at(-1).textContent, /Reason|raw/);
    assert.equal(fa.messages.at(-1).attributes.role, 'alert');
  }
});

test('a Persian network failure without a status does not invent a code', () => {
  const fa = fixture('fa');
  fa.context.displayHttpFail(0, 'Unknown reason', '<raw>');
  const notice = fa.messages.at(-1);
  assert.equal(notice.textContent, 'درخواست انجام نشد.\nارتباط با سرویس برقرار نشد.');
  assert.doesNotMatch(notice.textContent, /Unknown|raw|کد خطا/);
  assert.equal(notice.attributes.role, 'alert');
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

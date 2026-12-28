import assert from 'node:assert/strict';

const origin = new URL(process.env.WEBSITE_ASSET_TEST_ORIGIN || 'http://127.0.0.1:3000/');
assert.ok(
  origin.protocol === 'http:' && origin.hostname === '127.0.0.1' && origin.pathname === '/',
  'This check only runs on the isolated loopback preview',
);

async function read(path, mime) {
  const url = new URL(path, origin);
  assert.equal(url.origin, origin.origin, 'Unexpected off-origin asset');
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200, url.pathname);
  assert.match(response.headers.get('content-type') || '', mime, url.pathname);
  const buffer = Buffer.from(await response.arrayBuffer());
  assert.ok(buffer.length > 0, url.pathname + ' was empty');
  console.log('PASS:', url.pathname, response.status, response.headers.get('content-type'), buffer.length + ' bytes');
  return buffer;
}

const html = (await read('/', /^text\/html\b/i)).toString('utf8');
assert.match(html, /هم‌بافت/);
const hambaftUpdates = (await read('/updates', /^text\/html\b/i)).toString('utf8');
assert.match(hambaftUpdates, /در نسخهٔ نصبی نتیجه‌های زیرجدول را بشمارید/);
assert.match(hambaftUpdates, /پیش‌نمایش فقط‌خواندنی است، نه فایل نصب منتشرشده/);
assert.match(hambaftUpdates, /بازهٔ زمانی پیدا کنید/);
assert.match(hambaftUpdates, /«از زمان»، «تا زمان» یا هر دو کافی است/);
assert.match(hambaftUpdates, /href="\/use-cases\/meeting-follow-up#meeting-transcript-time"/);
const sourcePaths = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)]
  .map((match) => new URL(match[1].replaceAll('&amp;', '&'), origin))
  .filter((url) => url.pathname.startsWith('/_next/static/'));

for (const [extension, type] of [
  ['.css', /^text\/css\b/i],
  ['.js', /(?:application|text)\/javascript\b/i],
]) {
  const source = sourcePaths.find((url) => url.pathname.endsWith(extension));
  assert.ok(source, 'Could not find a built ' + extension + ' asset in the home page');
  await read(source.href, type);
}

const expiredInvite = (await read('/invitation/expired', /^text\/html\b/i)).toString('utf8');
assert.match(expiredInvite, /data-testid="hambaft-expired-invitation"/);
assert.match(expiredInvite, /<meta name="referrer" content="no-referrer"/);
assert.match(expiredInvite, /https:\/\/appflowy\.com\/download/);

const pricingAlias = await fetch(new URL('/pricing', origin), {
  redirect: 'manual',
  signal: AbortSignal.timeout(30_000),
});
assert.equal(pricingAlias.status, 308);
assert.equal(pricingAlias.headers.get('location'), '/plans');

const legacyReleases = (await read('/what-is-new', /^text\/html\b/i)).toString('utf8');
assert.match(legacyReleases, /<meta name="robots" content="noindex(?:, (?:no)?follow)?"/);
assert.match(legacyReleases, /<link rel="canonical" href="https:\/\/appflowy\.com\/what-is-new"/);
assert.match(legacyReleases, /data-testid="upstream-releases-notice"/);
assert.match(legacyReleases, /آرشیو نسخه‌های <bdi lang="en" dir="ltr">AppFlowy/);
assert.match(legacyReleases, /data-testid="upstream-release-(?:list|unavailable)"/);
assert.doesNotMatch(legacyReleases, /class="get-started-section\b/);

const logo = await read('/hambaft-mark.svg', /^image\/svg\+xml\b/i);
assert.match(logo.toString('utf8'), /<svg\b/);
const workspacePreview = await read('/images/hambaft-workspace-preview.png', /^image\/png\b/i);
assert.equal(workspacePreview.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
assert.equal(workspacePreview.readUInt32BE(16), 1440);
assert.equal(workspacePreview.readUInt32BE(20), 800);
for (const file of ['getting-started.webp', 'self-hosting-appflowy.webp', 'how-to-contribute-to-appflowy.webp']) {
  const data = await read('/images/' + file, /^image\/webp\b/i);
  assert.equal(data.subarray(0, 4).toString(), 'RIFF');
  assert.equal(data.subarray(8, 12).toString(), 'WEBP');
}

for (const file of ['project', 'help', 'templates']) {
  const art = await read('/images/hambaft-resource-' + file + '.svg', /^image\/svg\+xml\b/i);
  assert.match(art.toString('utf8'), /viewBox="0 0 480 272"/);
}

const share = await read('/hambaft-share', /^image\/png\b/i);
assert.equal(share.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
assert.equal(share.readUInt32BE(16), 1200);
assert.equal(share.readUInt32BE(20), 630);

const customerStarter = await read('/starter-files/hambaft-customer-follow-up.csv', /^text\/csv\b/i);
const [customerHeader, ...customerRows] = customerStarter.toString('utf8').trim().split(/\r?\n/);
assert.equal(customerHeader, 'عنوان درخواست,کانال,وضعیت,موعد پیگیری,یادداشت');
assert.equal(customerRows.length, 3);
assert.ok(customerRows.every((row) => row.split(',').length === 5), 'Starter CSV columns do not match');

const meetingStarter = await read('/starter-files/hambaft-meeting-follow-up.csv', /^text\/csv\b/i);
const [meetingHeader, ...meetingRows] = meetingStarter.toString('utf8').trim().split(/\r?\n/);
assert.equal(meetingHeader, 'اقدام,مسئول,موعد,وضعیت,تصمیم جلسه');
assert.equal(meetingRows.length, 3);
assert.ok(meetingRows.every((row) => row.split(',').length === 5), 'Meeting starter CSV columns do not match');
const meetingPage = (await read('/use-cases/meeting-follow-up', /^text\/html\b/i)).toString('utf8');
assert.match(meetingPage, /data-testid="hambaft-meeting-follow-up"/);

const legacyComparison = (await read('/compare/notion-vs-appflowy', /^text\/html\b/i)).toString('utf8');
assert.match(legacyComparison, /data-testid="hambaft-comparison-import-options"/);
assert.match(legacyComparison, /href="https:\/\/docs\.appflowy\.io\/docs\/guides\/import-from-notion"/);
assert.doesNotMatch(legacyComparison, /href="[^"]*redirectToImport/);
const pilotHtml = (await read('/compare/hambaft-vs-notion', /^text\/html\b/i)).toString('utf8');
assert.match(pilotHtml, /data-testid="hambaft-csv-migration-pilot"/);
assert.match(pilotHtml, /پاک‌کردن تیک‌ها/);

const plans = (await read('/plans', /^text\/html\b/i)).toString('utf8');
assert.match(plans, /data-testid="hambaft-plans-faq"/);
assert.match(plans, /href="\/starter-kits"[^>]*>دریافت فایل‌های نمونهٔ رایگان/);

const downloadHtml = (await read('/download', /^text\/html\b/i)).toString('utf8');
assert.match(downloadHtml, /data-testid="hambaft-download-web"/);
assert.doesNotMatch(downloadHtml, /data-testid="hambaft-download-web-unavailable"/);
assert.match(downloadHtml, /id="which-version"/);
assert.match(downloadHtml, /href="\/use-cases\/project-management#project-subtables"/);
assert.match(downloadHtml, /data-testid="hambaft-download-copy-link"/);

const downloadedHtml = (await read('/downloaded', /^text\/html\b/i)).toString('utf8');
assert.match(downloadedHtml, /data-testid="hambaft-legacy-download-notice"/);
assert.match(downloadedHtml, /<link rel="canonical" href="https:\/\/appflowy\.com\/download"/);
assert.doesNotMatch(downloadedHtml, /data-testid="upstream-download-start"/);

const legacyNewsletter = (await read('/subscribe-newsletter', /^text\/html\b/i)).toString('utf8');
assert.match(legacyNewsletter, /<meta name="robots" content="noindex(?:, (?:no)?follow)?"/);
assert.match(legacyNewsletter, /<link rel="canonical" href="https:\/\/appflowy\.com\/subscribe-newsletter"/);
assert.match(legacyNewsletter, /data-testid="hambaft-legacy-newsletter"/);
assert.match(legacyNewsletter, /href="\/updates"[^>]*>خواندن تازه‌های هم‌بافت/);
assert.doesNotMatch(legacyNewsletter, /subscribe-newsletter-form/);

const help = (await read('/help', /^text\/html\b/i)).toString('utf8');
assert.match(help, /id="site-display"/);
assert.match(help, /data-testid="hambaft-display-checks"/);
assert.match(help, /مشکل نمایش عکس یا فونت/);
const displayReport = (await read('/help/contact', /^text\/html\b/i)).toString('utf8');
assert.match(displayReport, /data-testid="hambaft-display-report-template"/);
assert.match(displayReport, /نام صفحه و بخش:/);

const cashStarter = await read('/starter-files/hambaft-income-expense.csv', /^text\/csv\b/i);
const [cashHeader, ...cashRows] = cashStarter.toString('utf8').trim().split(/\r?\n/);
assert.equal(cashHeader, 'شرح,نوع گردش,مبلغ,تاریخ ثبت,دسته,یادداشت');
assert.equal(cashRows.length, 3);
assert.deepEqual(cashRows.map((row) => row.split(',')[1]), ['دریافت', 'هزینه', 'هزینه']);
assert.ok(cashRows.every((row) => {
  const fields = row.split(',');
  return fields.length === 6 && /^[1-9]\d*$/.test(fields[2]) && /^\d{4}-\d{2}-\d{2}$/.test(fields[3]);
}), 'Income and expense starter must use positive amounts and ISO dates');

const starterKits = (await read('/starter-kits', /^text\/html\b/i)).toString('utf8');
assert.match(starterKits, /data-testid="hambaft-starter-search"/);
assert.match(starterKits, /id="starter-income-expense"/);
assert.match(starterKits, /id="starter-project-costs"/);
assert.match(starterKits, /href="\/starter-files\/hambaft-project-costs\.csv"/);
const projectGuide = (await read('/use-cases/project-management', /^text\/html\b/i)).toString('utf8');
assert.match(projectGuide, /data-testid="project-cost-review"/);
assert.match(projectGuide, /ردیف‌های نمایان و بارگیری‌شده/);
assert.match(projectGuide, /id="project-missing-costs"/);
assert.match(projectGuide, /باز کردن جدول اصلی/);
const projectHelp = (await read('/help', /^text\/html\b/i)).toString('utf8');
assert.match(projectHelp, /href="\/use-cases\/project-management#project-missing-costs"/);
const costsCsv = (await read('/starter-files/hambaft-project-costs.csv', /^text\/csv\b/i)).toString('utf8');
const [costHeader, ...costRows] = costsCsv.trim().split(/\r?\n/);
assert.equal(costHeader, 'شرح هزینه,نام پروژه,مبلغ,دسته,تاریخ ثبت,وضعیت پرداخت');
assert.equal(costRows.length, 3);
assert.ok(costRows.every((line) => line.split(',').length === 6));
assert.equal(costRows[2].split(',')[2], '', 'Unpriced sample must not represent an unknown amount as zero');
assert.match(starterKits, /href="\/starter-files\/hambaft-income-expense\.csv"/);

assert.match(starterKits, /data-testid="hambaft-project-csv-preview"/);
for (const id of ['content', 'customer-follow-up', 'meeting-follow-up', 'client-approval', 'income-expense', 'project-costs']) {
  assert.ok(starterKits.includes(`data-testid="hambaft-${id}-csv-preview"`), `Missing preview for ${id}`);
}
const projectStarter = await read('/starter-files/hambaft-project-work.csv', /^text\/csv\b/i);
assert.match(projectStarter.toString('utf8'), /عنوان کار,وضعیت,مسئول,موعد,یادداشت/);
assert.match(projectStarter.toString('utf8'), /بازبینی صفحهٔ محصول,در حال انجام/);

const legacyContact = await fetch(new URL('/contact', origin), {
  redirect: 'manual',
  signal: AbortSignal.timeout(30_000),
});
assert.equal(legacyContact.status, 308);
assert.equal(legacyContact.headers.get('location'), '/help/contact');

const approvalStarter = await read('/starter-files/hambaft-client-approval.csv', /^text\/csv\b/i);
const [approvalHeader, ...approvalRows] = approvalStarter.toString('utf8').trim().split(/\r?\n/);
assert.equal(approvalHeader, 'خروجی,پروژه,مرحلهٔ تأیید,مسئول پیگیری,موعد پاسخ,بازخورد');
assert.equal(approvalRows.length, 3);
assert.ok(approvalRows.every((row) => row.split(',').length === 6), 'Approval starter CSV columns do not match');

const upstreamBlog = (await read('/blog', /^text\/html\b/i)).toString('utf8');
assert.match(upstreamBlog, /data-testid="appflowy-blog-index"/);
assert.match(upstreamBlog, /data-testid="hambaft-blog-guide"/);
assert.match(upstreamBlog, /\/blog\/feed\.xml/);

const upstreamCareers = (await read('/join', /^text\/html\b/i)).toString('utf8');
assert.match(upstreamCareers, /data-testid="appflowy-legacy-careers"/);
assert.match(upstreamCareers, /https:\/\/appflowy\.com\/join/);

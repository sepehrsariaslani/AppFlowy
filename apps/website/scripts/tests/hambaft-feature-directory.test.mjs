import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repositoryRoot = path.resolve(websiteRoot, '../..');
const coverage = JSON.parse(await readFile(path.join(websiteRoot, 'data/hambaft-feature-coverage.json'), 'utf8'));

function parseCsv(input) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];

    if (quoted && character === '"' && input[index + 1] === '"') {
      field += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (!quoted && character === ',') {
      row.push(field);
      field = '';
    } else if (!quoted && (character === '\n' || character === '\r')) {
      if (character === '\r' && input[index + 1] === '\n') index += 1;
      row.push(field);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }

  if (field || row.length) {
    row.push(field);
    if (row.some(Boolean)) rows.push(row);
  }

  return rows;
}

test('the Persian directory matches all feature names and audited statuses in the source inventory', async () => {
  const inventory = (
    await readFile(path.join(repositoryRoot, 'doc/notion-feature-inventory-326.fa.csv'), 'utf8')
  ).replace(/^\uFEFF/, '');
  const rows = parseCsv(inventory);
  const [header, ...records] = rows;
  const nameIndex = header.indexOf('قابلیت Notion (عنوان رسمی)');
  const statusIndex = header.indexOf('وضعیت در شاخه main شخصی');

  assert.equal(coverage.features.length, 326);
  assert.equal(records.length, coverage.features.length);
  assert.deepEqual(
    coverage.features.map(({ nameEn, status }) => [nameEn, status]),
    records.map((record) => [record[nameIndex], record[statusIndex]])
  );
  assert.equal(new Set(coverage.features.map(({ nameEn }) => nameEn)).size, 326);
});

test('every feature has a Persian name and counts match the audited inventory', () => {
  assert.ok(coverage.features.every(({ nameFa }) => /[\u0600-\u06ff]/.test(nameFa)));
  assert.deepEqual(coverage.statusCounts, {
    'موجود/معادل در کد': 67,
    'ناتمام یا فقط بخشی': 151,
    'غایب از این checkout': 101,
    'خارج از دامنهٔ مستقیم اپ': 7,
  });
});

test('the directory is discoverable, indexable, searchable, and linked from the product and pricing pages', async () => {
  const [metadata, page, directory, product, plans, navigation, footer, legacyGenerator, legacySitemap] =
    await Promise.all([
      readFile(path.join(websiteRoot, 'lib/hambaft-site-metadata.ts'), 'utf8'),
      readFile(path.join(websiteRoot, 'app/product/all-features/page.tsx'), 'utf8'),
      readFile(path.join(websiteRoot, 'components/product/hambaft-feature-directory.tsx'), 'utf8'),
      readFile(path.join(websiteRoot, 'components/product/product-overview.tsx'), 'utf8'),
      readFile(path.join(websiteRoot, 'app/plans/page.tsx'), 'utf8'),
      readFile(path.join(websiteRoot, 'lib/config/navigation.tsx'), 'utf8'),
      readFile(path.join(websiteRoot, 'lib/config/footer.tsx'), 'utf8'),
      readFile(path.join(websiteRoot, 'scripts/generate-sitemap.js'), 'utf8'),
      readFile(path.join(websiteRoot, 'scripts/legacy-seo/sitemap.xml'), 'utf8'),
    ]);

  assert.match(metadata, /'\/product\/all-features'/);
  assert.match(page, /hambaftPageMetadata\(path, title, description\)/);
  assert.match(page, /https:\/\/www\.notion\.com\/product\/all-features/);
  assert.match(page, /https:\/\/www\.notion\.com\/help/);
  assert.match(page, /https:\/\/www\.notion\.com\/releases/);
  assert.match(page, /تأیید Notion یا فهرست رسمی و جامع/);
  assert.match(directory, /data-testid='hambaft-feature-search'/);
  assert.match(directory, /aria-pressed=\{selected\}/);
  assert.match(directory, /normalize\(`\$\{feature\.nameFa\} \$\{feature\.nameEn\}/);
  assert.match(product, /href='\/product\/all-features'/);
  assert.match(plans, /'forms', 'ai'/);
  assert.match(plans, /href='\/product\/all-features'/);
  assert.match(navigation, /href: '\/product\/all-features'/);
  assert.match(footer, /link: '\/product\/all-features'/);
  assert.match(legacyGenerator, /pageRoute\.startsWith\('product\/'\)/);
  assert.doesNotMatch(legacySitemap, /https:\/\/appflowy\.com\/product\/all-features/);
});

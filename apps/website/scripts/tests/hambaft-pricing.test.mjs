import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { getHambaftPlanPrice, rialFromUsdCents } from '../../lib/hambaft-pricing.ts';

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('one-tenth USD benchmark converts to rials using the approved exchange rate', () => {
  assert.equal(rialFromUsdCents(1_000), 3_000_000);
  assert.equal(rialFromUsdCents(1_200), 3_600_000);
  assert.equal(rialFromUsdCents(2_000), 6_000_000);
  assert.equal(rialFromUsdCents(2_400), 7_200_000);
});

test('Plus and Business show monthly equivalents and the correct yearly totals', () => {
  assert.deepEqual(getHambaftPlanPrice('plus', 'monthly'), {
    monthlyRial: 3_600_000,
    totalRial: 3_600_000,
  });
  assert.deepEqual(getHambaftPlanPrice('plus', 'yearly'), {
    monthlyRial: 3_000_000,
    totalRial: 36_000_000,
  });
  assert.deepEqual(getHambaftPlanPrice('business', 'monthly'), {
    monthlyRial: 7_200_000,
    totalRial: 7_200_000,
  });
  assert.deepEqual(getHambaftPlanPrice('business', 'yearly'), {
    monthlyRial: 6_000_000,
    totalRial: 72_000_000,
  });
});

test('pricing page presents both reference plans and does not send leads to AppFlowy pricing feedback', async () => {
  const page = await readFile(path.join(websiteRoot, 'app/plans/page.tsx'), 'utf8');
  const cards = await readFile(path.join(websiteRoot, 'components/product/hambaft-pricing-cards.tsx'), 'utf8');

  for (const id of ['plus', 'business', 'enterprise', 'free']) assert.match(cards, new RegExp(`id: '${id}'`));
  assert.match(page, /حساب پذیرندهٔ زرین‌پال/);
  assert.match(cards, /پرداخت زرین‌پال به‌زودی/);
  assert.doesNotMatch(page + cards, /pricing-feedback|SLACK_WEBHOOK_URL/);
});

export type HambaftBillingCycle = 'monthly' | 'yearly';

export const hambaftPricingBasis = {
  tomanPerUsd: 300_000,
  rialsPerToman: 10,
  referenceFraction: 10,
} as const;

export const hambaftPaidPlanPrices = {
  plus: {
    monthlyUsdCents: 1_200,
    yearlyUsdCents: 12_000,
  },
  business: {
    monthlyUsdCents: 2_400,
    yearlyUsdCents: 24_000,
  },
} as const;

/** Convert the approved one-tenth USD benchmark into Iranian rials. */
export function rialFromUsdCents(usdCents: number): number {
  return Math.round(
    ((usdCents / 100) * hambaftPricingBasis.tomanPerUsd * hambaftPricingBasis.rialsPerToman) /
      hambaftPricingBasis.referenceFraction
  );
}

export function getHambaftPlanPrice(
  plan: keyof typeof hambaftPaidPlanPrices,
  cycle: HambaftBillingCycle
): { monthlyRial: number; totalRial: number } {
  const prices = hambaftPaidPlanPrices[plan];

  if (cycle === 'monthly') {
    const monthlyRial = rialFromUsdCents(prices.monthlyUsdCents);

    return { monthlyRial, totalRial: monthlyRial };
  }

  const totalRial = rialFromUsdCents(prices.yearlyUsdCents);

  return { monthlyRial: totalRial / 12, totalRial };
}

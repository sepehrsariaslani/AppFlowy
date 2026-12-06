/** Keeps small terms when much larger positive and negative terms cancel. */
function compensatedSum(numbers: number[], scale = 1): number {
  let sum = 0;
  let correction = 0;

  for (const value of numbers) {
    const term = value / scale;
    const next = sum + term;

    if (!Number.isFinite(next)) return next;
    correction += Math.abs(sum) >= Math.abs(term) ? (sum - next) + term : (term - next) + sum;
    sum = next;
  }

  return sum + correction;
}

export function arithmeticSum(numbers: number[]): number {
  const total = compensatedSum(numbers);

  if (Number.isFinite(total)) return total;

  // A partial sum can overflow before a later opposite-signed term cancels
  // it. Scaling by a power of two retains normal values' significands.
  const scale = 2 ** Math.ceil(Math.log2(numbers.length));

  return compensatedSum(numbers, scale) * scale;
}

export function arithmeticMean(numbers: number[]): number {
  const total = compensatedSum(numbers);

  if (Number.isFinite(total)) return total / numbers.length;

  // The sum can exceed a double's range even though the mean is bounded.
  const scale = numbers.reduce((largest, value) => Math.max(largest, Math.abs(value)), 0);
  const unitMean = compensatedSum(numbers, scale) / numbers.length;

  return Math.max(-1, Math.min(1, unitMean)) * scale;
}

export function midpoint(left: number, right: number): number {
  const sum = left + right;

  // In the normal path, sum first to avoid rounding subnormal inputs twice.
  return Number.isFinite(sum) ? sum / 2 : left / 2 + right / 2;
}

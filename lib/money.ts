/** Money helpers. Every stored amount is an integer number of micro-USD. */

export const MICROS_PER_USD = 1_000_000;
export const MICROS_PER_CENT = 10_000;

export function microsToCents(micros: number): number {
  return micros / MICROS_PER_CENT;
}

export function microsToUsd(micros: number): number {
  return micros / MICROS_PER_USD;
}

export function usdToMicros(usd: number): number {
  return Math.round(usd * MICROS_PER_USD);
}

/**
 * Cost of `tokens` at a rate expressed in micro-USD per million tokens.
 * A single rounding step keeps the result an integer without float drift.
 */
export function costForTokens(tokens: number, microsPerMtok: number): number {
  if (tokens <= 0 || microsPerMtok <= 0) return 0;
  return Math.round((tokens * microsPerMtok) / 1_000_000);
}

/** Total tokens past the included allowance (never negative). */
export function overageTokens(totalTokens: number, includedTokens: number): number {
  return Math.max(0, totalTokens - includedTokens);
}

/**
 * Projected invoice for a billing period, in micro-USD:
 *   plan price + overage tokens × plan overage rate.
 * The whole calculation is integer-only.
 */
export function projectedInvoiceMicros(input: {
  monthlyPriceCents: number;
  includedTokens: number;
  overageMicrosPerMtok: number;
  totalTokens: number;
}): {
  subscriptionMicros: number;
  overageMicros: number;
  overageTokens: number;
  totalMicros: number;
} {
  const subscriptionMicros = input.monthlyPriceCents * MICROS_PER_CENT;
  const over = overageTokens(input.totalTokens, input.includedTokens);
  const overageMicros = costForTokens(over, input.overageMicrosPerMtok);
  return {
    subscriptionMicros,
    overageMicros,
    overageTokens: over,
    totalMicros: subscriptionMicros + overageMicros,
  };
}

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const preciseUsdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

export function formatUsd(micros: number, precise = false): string {
  const value = microsToUsd(micros);
  if (precise && value < 1) return preciseUsdFormatter.format(value);
  return usdFormatter.format(value);
}

const compactFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatTokens(tokens: number): string {
  return compactFormatter.format(tokens);
}

export function formatExactTokens(tokens: number): string {
  return new Intl.NumberFormat("en-US").format(tokens);
}

export function formatPercent(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`;
}

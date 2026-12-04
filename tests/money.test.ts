import { describe, expect, it } from "vitest";
import {
  costForTokens,
  projectedInvoiceMicros,
  usdToMicros,
} from "@/lib/money";
import { modelProviderCostMicros, MODELS } from "@/lib/plans";

describe("money math", () => {
  it("prices tokens at a per-million rate without float drift", () => {
    expect(costForTokens(1_000_000, 60_000)).toBe(60_000);
    expect(costForTokens(1, 1_000_000)).toBe(1);
    expect(costForTokens(1_500_000, 180_000)).toBe(270_000);
    expect(costForTokens(0, 180_000)).toBe(0);
    expect(costForTokens(-10, 180_000)).toBe(0);
  });

  it("rounds once per line item", () => {
    // 333 tokens × 0.06 micro-USD/token = 19.98 → 20
    expect(costForTokens(333, 60_000)).toBe(20);
    // 33,334 tokens × 0.06 micro-USD/token = 2,000.04 → 2,000
    expect(costForTokens(33_334, 60_000)).toBe(2_000);
  });

  it("computes provider cost per model", () => {
    const model = MODELS[0];
    expect(modelProviderCostMicros(model, 1_000_000, 1_000_000)).toBe(
      model.inputMicrosPerMtok + model.outputMicrosPerMtok,
    );
  });

  it("projects a subscription invoice from included tokens and overage", () => {
    const invoice = projectedInvoiceMicros({
      monthlyPriceCents: 4_900,
      includedTokens: 2_000_000,
      overageMicrosPerMtok: 1_200_000,
      totalTokens: 3_000_000,
    });
    expect(invoice.subscriptionMicros).toBe(49_000_000);
    expect(invoice.overageTokens).toBe(1_000_000);
    expect(invoice.overageMicros).toBe(1_200_000);
    expect(invoice.totalMicros).toBe(50_200_000);
    expect(invoice.totalMicros).toBe(usdToMicros(50.2));
  });

  it("never charges overage while usage is inside the allowance", () => {
    const invoice = projectedInvoiceMicros({
      monthlyPriceCents: 19_900,
      includedTokens: 15_000_000,
      overageMicrosPerMtok: 800_000,
      totalTokens: 14_999_999,
    });
    expect(invoice.overageMicros).toBe(0);
    expect(invoice.overageTokens).toBe(0);
    expect(invoice.totalMicros).toBe(199_000_000);
  });

  it("stays within safe integer range at realistic volumes", () => {
    const cost = costForTokens(2_500_000_000, 1_500_000);
    expect(Number.isSafeInteger(cost)).toBe(true);
    expect(cost).toBe(3_750_000_000);
  });
});

/** Plan catalogue and model price list. Seeded into SQLite on first boot. */

export type PlanId = "free" | "pro" | "scale";

export interface PlanSeed {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyPriceCents: number;
  includedTokens: number;
  overageMicrosPerMtok: number;
  requestsPerMinute: number;
  hardCap: boolean;
  sortOrder: number;
  features: string[];
}

export const PLANS: PlanSeed[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Sandbox access for prototypes and evaluations.",
    monthlyPriceCents: 0,
    includedTokens: 50_000,
    overageMicrosPerMtok: 0,
    requestsPerMinute: 20,
    hardCap: true,
    sortOrder: 1,
    features: [
      "50K tokens / month",
      "20 requests / minute",
      "Hard quota at the allowance",
      "Community support",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "For production apps with real traffic.",
    monthlyPriceCents: 4_900,
    includedTokens: 2_000_000,
    overageMicrosPerMtok: 1_200_000,
    requestsPerMinute: 120,
    hardCap: false,
    sortOrder: 2,
    features: [
      "2M tokens / month",
      "120 requests / minute",
      "$1.20 per extra 1M tokens",
      "Usage alerts + reconciliation",
    ],
  },
  {
    id: "scale",
    name: "Scale",
    tagline: "High-volume workloads and custom limits.",
    monthlyPriceCents: 19_900,
    includedTokens: 15_000_000,
    overageMicrosPerMtok: 800_000,
    requestsPerMinute: 600,
    hardCap: false,
    sortOrder: 3,
    features: [
      "15M tokens / month",
      "600 requests / minute",
      "$0.80 per extra 1M tokens",
      "Priority routing",
    ],
  },
];

export function getPlanSeed(id: string): PlanSeed | undefined {
  return PLANS.find((plan) => plan.id === id);
}

/**
 * Model list prices, expressed in micro-USD per million tokens.
 * For a local Ollama deployment these are *modelled list prices*: they give the
 * metering engine realistic provider COGS without requiring a paid API.
 */
export interface ModelDefinition {
  id: string;
  label: string;
  family: string;
  inputMicrosPerMtok: number;
  outputMicrosPerMtok: number;
  contextWindow: number;
}

export const MODELS: ModelDefinition[] = [
  {
    id: "qwen2.5:3b",
    label: "Qwen 2.5 3B",
    family: "Qwen",
    inputMicrosPerMtok: 60_000,
    outputMicrosPerMtok: 180_000,
    contextWindow: 32_768,
  },
  {
    id: "llama3.1:latest",
    label: "Llama 3.1 8B",
    family: "Llama",
    inputMicrosPerMtok: 120_000,
    outputMicrosPerMtok: 300_000,
    contextWindow: 131_072,
  },
  {
    id: "gemma3:4b",
    label: "Gemma 3 4B",
    family: "Gemma",
    inputMicrosPerMtok: 80_000,
    outputMicrosPerMtok: 240_000,
    contextWindow: 131_072,
  },
  {
    id: "qwen3:4b-instruct-2507-q4_K_M",
    label: "Qwen 3 4B Instruct",
    family: "Qwen",
    inputMicrosPerMtok: 90_000,
    outputMicrosPerMtok: 270_000,
    contextWindow: 262_144,
  },
];

export const DEFAULT_MODEL = MODELS[0];

export function getModel(id: string): ModelDefinition | undefined {
  return MODELS.find((model) => model.id === id);
}

export function modelProviderCostMicros(
  model: ModelDefinition,
  promptTokens: number,
  completionTokens: number,
): number {
  const input = Math.round((promptTokens * model.inputMicrosPerMtok) / 1_000_000);
  const output = Math.round((completionTokens * model.outputMicrosPerMtok) / 1_000_000);
  return input + output;
}

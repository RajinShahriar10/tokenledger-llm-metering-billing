/**
 * Runtime configuration. Values are read lazily so tests can override env
 * before the first database or gateway call.
 */

function readString(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}

function readInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const config = {
  get databasePath() {
    return readString("DATABASE_PATH", ".data/tokenledger.db");
  },
  get seedDemo() {
    return readString("SEED_DEMO", "true") === "true";
  },
  get appUrl() {
    return readString("APP_URL", "http://localhost:3000").replace(/\/$/, "");
  },
  get ollamaBaseUrl() {
    return readString("OLLAMA_BASE_URL", "http://127.0.0.1:11434").replace(/\/$/, "");
  },
  get defaultModel() {
    return readString("DEFAULT_MODEL", "qwen2.5:3b");
  },
  get llmMode() {
    return readString("LLM_MODE", "ollama") === "mock" ? "mock" : "ollama";
  },
  get llmTimeoutMs() {
    return readInt("LLM_TIMEOUT_MS", 120_000);
  },
  get adminPassword() {
    return readString("ADMIN_PASSWORD", "flyrank-admin");
  },
  get sessionSecret() {
    return readString("SESSION_SECRET", "dev-session-secret-change-me-in-production");
  },
  get stripeSecretKey() {
    return readString("STRIPE_SECRET_KEY", "");
  },
  get stripeWebhookSecret() {
    return readString("STRIPE_WEBHOOK_SECRET", "whsec_local_test_secret");
  },
  get billingMarkupBps() {
    return readInt("BILLING_MARKUP_BPS", 2500);
  },
  get demoApiKey() {
    return readString("DEMO_API_KEY", "sk_mtr_demo_acme_2f8c1d9a7b4e6f30");
  },
} as const;

export type LlmMode = "ollama" | "mock";

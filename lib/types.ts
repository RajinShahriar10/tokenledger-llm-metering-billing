/** Shared DTOs. This module is safe to import from client components. */

export type UsageStatus =
  | "pending"
  | "success"
  | "upstream_error"
  | "quota_blocked"
  | "rate_limited"
  | "invalid_request";

export interface PlanDto {
  id: string;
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

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  planId: string;
  planName: string;
  status: string;
}

export interface TenantDto extends TenantSummary {
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  createdAt: string;
}

export interface ApiKeyDto {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface UsageEventDto {
  id: string;
  requestId: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costMicros: number;
  latencyMs: number;
  status: UsageStatus;
  httpStatus: number;
  engine: string;
  source: string;
  idempotencyKey: string | null;
  errorCode: string | null;
  createdAt: string;
}

export interface BillingEventDto {
  id: string;
  type: string;
  status: string;
  source: string;
  message: string | null;
  createdAt: string;
}

export interface QuotaDto {
  includedTokens: number;
  usedTokens: number;
  remainingTokens: number;
  overageTokens: number;
  usagePct: number;
  hardCap: boolean;
  blocked: boolean;
}

export interface InvoiceDto {
  subscriptionMicros: number;
  overageMicros: number;
  overageTokens: number;
  totalMicros: number;
  providerCostMicros: number;
  marginMicros: number;
  marginPct: number;
}

export interface SeriesPoint {
  bucket: string;
  label: string;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costMicros: number;
}

export interface ModelUsageDto {
  model: string;
  label: string;
  requests: number;
  tokens: number;
  costMicros: number;
  sharePct: number;
}

export interface TotalsDto {
  requests: number;
  successRequests: number;
  errorRequests: number;
  blockedRequests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  providerCostMicros: number;
  successRatePct: number;
  avgLatencyMs: number;
}

export interface RuntimeDto {
  llmMode: "ollama" | "mock";
  defaultModel: string;
  stripeMode: "simulator" | "live-test";
  billingMarkupBps: number;
}

export interface OverviewPayload {
  tenant: TenantDto;
  tenants: TenantSummary[];
  plan: PlanDto;
  plans: PlanDto[];
  period: {
    key: string;
    label: string;
    start: string;
    end: string;
    daysRemaining: number;
  };
  totals: TotalsDto;
  quota: QuotaDto;
  invoice: InvoiceDto;
  series: SeriesPoint[];
  models: ModelUsageDto[];
  events: UsageEventDto[];
  billingEvents: BillingEventDto[];
  keys: ApiKeyDto[];
  runtime: RuntimeDto;
  generatedAt: string;
}

export interface CompletionReceipt {
  requestId: string;
  model: string;
  content: string;
  finishReason: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  providerCostMicros: number;
  latencyMs: number;
  replay: boolean;
  quota: QuotaDto;
  engine: string;
}

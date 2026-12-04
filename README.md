# TokenLedger — LLM Usage Metering & Billing

[![TokenLedger CI](https://github.com/RajinShahriar10/tokenledger-llm-metering-billing/actions/workflows/tokenledger-ci.yml/badge.svg)](https://github.com/RajinShahriar10/tokenledger-llm-metering-billing/actions/workflows/tokenledger-ci.yml)

A production-style, multi-tenant **LLM API gateway** that meters tokens, enforces quota before money is spent, and turns usage into invoices — with a Stripe-grade billing flow that can be demonstrated end-to-end without a paid Stripe account.

Built for the FlyRank backend internship capstone. Everything runs locally on free software: Next.js, SQLite, and a local Ollama model.

![Overview](docs/screenshots/02-overview.png)

---

## Why this project

Most “billing” demos are CRUD tables. Real metered billing is a distributed-systems problem:

- **Money must not be counted twice.** A retried HTTP request must not double-charge a customer.
- **Quota must be reserved *before* the model runs.** Checking after generation means you have already paid for tokens you may not be able to bill.
- **Aggregates are derived state.** If a rollup is wrong, the immutable ledger must be able to repair it.
- **Webhooks are attacker-controlled input.** Signatures must be verified against the raw bytes, and replays must be idempotent.

TokenLedger implements those four properties as a working service, not a slide.

---

## What it does

| Capability | Implementation |
|---|---|
| Multi-tenant gateway | Per-tenant hashed API keys (`sk_mtr_…`), tenant-scoped usage and billing |
| OpenAI-compatible API | `POST /v1/chat/completions`, `GET /v1/models`, `GET /v1/usage` |
| Real token metering | Local Ollama returns real prompt/completion token counts |
| Pre-admission quota | Reserves estimated prompt + `max_tokens` *before* the upstream call |
| Hard caps vs overage | Free plan blocks at the cap; Pro/Scale continue into metered overage |
| Rate limiting | Fixed one-minute window per tenant, atomic SQLite increment |
| Idempotency | Payload fingerprint, replay of stored response, 409 on key reuse, crash recovery |
| Cost accounting | Integer **micro-USD** money math; modelled provider list prices per model |
| Invoicing | Calendar-month UTC periods; plan price + overage at the plan rate; margin (COGS) |
| Stripe billing | Real Stripe SDK checkout when a key exists; signed local simulator otherwise |
| Webhook security | Raw-body HMAC verification, duplicate-event protection, rejected-signature audit log |
| Reconciliation | Rebuilds rollups from the ledger, settles abandoned pending requests, expires checkouts |
| Observability | Request ledger with status/code/latency, hourly throughput chart, model mix, billing event log |
| Admin console | Signed HttpOnly session, overview, requests, keys, billing, live playground |

### Screens

| Overview | Playground |
|---|---|
| ![Overview](docs/screenshots/02-overview.png) | ![Playground](docs/screenshots/06-playground.png) |

| Requests | Billing | Checkout |
|---|---|---|
| ![Requests](docs/screenshots/03-requests.png) | ![Billing](docs/screenshots/05-billing.png) | ![Checkout](docs/screenshots/08-checkout.png) |

More in [`docs/screenshots`](docs/screenshots).

---

## Architecture

```text
                     ┌──────────────────────────────────────────────┐
  Bearer sk_mtr_…    │                Next.js (Node)                │
  ─────────────────► │  /v1/chat/completions                        │
                     │   1. authenticate key (SHA-256 lookup)       │
                     │   2. rate limit (atomic fixed window)        │
                     │   3. idempotency (fingerprint + replay)      │
                     │   4. quota admission (reserve headroom)      │
                     │   5. call upstream (Ollama / mock)           │
                     │   6. settle tokens + cost + rollup           │
                     │   7. return OpenAI-shaped JSON + meter hdrs  │
                     └───────────────┬──────────────────────────────┘
                                     │
              ┌──────────────────────┼───────────────────────┐
              ▼                      ▼                       ▼
      ┌───────────────┐      ┌───────────────┐       ┌───────────────┐
      │    Ollama     │      │    SQLite     │       │  Stripe SDK   │
      │ local model   │      │ WAL + ledger  │       │ test mode or  │
      │ real tokens   │      │ + rollups     │       │ local simulator│
      └───────────────┘      └───────────────┘       └───────────────┘
```

### Request lifecycle

1. **Authenticate** — the bearer key is hashed and matched to a tenant. Revocation is immediate; ledger history stays intact.
2. **Rate limit** — `INSERT … ON CONFLICT DO UPDATE … RETURNING count` makes the check atomic, so parallel requests cannot both observe a stale count.
3. **Idempotency** — the normalized payload is fingerprinted. Same key + same payload returns the stored response and bills nothing. Same key + different payload returns `409`. A row left `pending` by a crash is settled by reconciliation.
4. **Quota admission** — the gateway reserves `estimated prompt tokens + max_tokens`, plus every other in-flight reservation. Free-plan tenants are blocked at the cap; paid plans are admitted into overage.
5. **Upstream call** — the request goes to Ollama’s native chat API with `num_predict`, or to a deterministic mock engine in tests/offline mode.
6. **Settlement** — actual token counts and provider cost are written to the immutable `usage_events` ledger, then the monthly rollup is updated in the same transaction.
7. **Response** — OpenAI-compatible body plus `x-meter-*`, `x-quota-*` and `x-ratelimit-*` headers.

### Data model

```text
tenants ──< api_keys
   │
   ├──< usage_events        (immutable ledger: tokens, cost, status, idempotency key)
   ├──< usage_rollups       (monthly derived aggregate, repairable)
   ├──< rate_limit_windows  (per-minute counters)
   ├──< billing_events      (webhook audit: verified, processed, duplicate, rejected)
   └──< checkout_sessions   (plan purchases, provider + status)
plans ──< tenants
```

`usage_events` is append-only. `usage_rollups` is a cache that can always be rebuilt with reconciliation.

---

## Plans

| Plan | Price | Included tokens | Overage | Rate limit | Cap |
|---|---:|---:|---:|---:|---|
| Free | $0 | 50,000 | — | 20 rpm | Hard cap |
| Pro | $49 | 2,000,000 | $1.20 / M | 120 rpm | Metered overage |
| Scale | $199 | 15,000,000 | $0.80 / M | 600 rpm | Metered overage |

Model prices are *modelled provider list prices* (micro-USD per million tokens), so provider cost, gross margin and invoice totals are all visible in the console. Billing periods are calendar months in UTC.

---

## Quickstart

**Requirements:** Node.js 20+, npm, and optionally [Ollama](https://ollama.com) for real model calls.

```bash
# 1. Install
npm install

# 2. Start a local model (optional but recommended)
ollama pull qwen2.5:3b
ollama serve

# 3. Configure
cp .env.example .env.local        # defaults work for local demo

# 4. Seed deterministic demo data
npm run db:reset

# 5. Run
npm run dev                       # http://localhost:3000
```

Open the console, sign in with the demo admin password:

```
ADMIN_PASSWORD=flyrank-admin
```

### Try the gateway

```bash
curl http://localhost:3000/v1/chat/completions \
  -H "Authorization: Bearer sk_mtr_demo_acme_2f8c1d9a7b4e6f30" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-001" \
  -d '{
    "model": "qwen2.5:3b",
    "messages": [{ "role": "user", "content": "Explain token metering in one sentence." }],
    "max_tokens": 128
  }'
```

Send the exact same request again: the response is replayed byte-for-byte, `x-idempotent-replay: true`, and no tokens are billed.

Without Ollama, set `LLM_MODE=mock` to use the deterministic engine (same pipeline, synthetic token counts).

---

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Local model endpoint |
| `DEFAULT_MODEL` | `qwen2.5:3b` | Fallback model for requests without one |
| `LLM_MODE` | `ollama` | `ollama` or `mock` |
| `LLM_TIMEOUT_MS` | `120000` | Upstream timeout |
| `DATABASE_PATH` | `.data/tokenledger.db` | SQLite file (`:memory:` in tests) |
| `SEED_DEMO` | `true` | Seed Acme / Northwind / Orbit on first boot |
| `ADMIN_PASSWORD` | — | Console password (change it) |
| `SESSION_SECRET` | — | Signs the admin session cookie |
| `STRIPE_SECRET_KEY` | empty | Empty ⇒ local simulator; set ⇒ real Stripe test checkout |
| `STRIPE_WEBHOOK_SECRET` | `whsec_local_test_secret` | HMAC secret for webhook verification |
| `BILLING_MARKUP_BPS` | `2500` | Display markup basis points over provider cost |
| `DEMO_API_KEY` | Acme demo key | Convenience key surfaced in docs |
| `APP_URL` | `http://localhost:3000` | Base URL for checkout redirects |

---

## Stripe without a Stripe account

The billing flow is fully exercisable offline:

1. Choose **Pro** or **Scale** in the console.
2. With no `STRIPE_SECRET_KEY`, the service returns a local checkout page.
3. Clicking **Pay** emits a `checkout.session.completed` event through the **official Stripe SDK’s** HMAC signing, then posts it to the real webhook handler.
4. The handler verifies the signature against the raw body, records the event ID, applies the plan change, and redirects back to the console.
5. Replaying the same signed event returns `duplicate: true` and cannot double-apply. A forged signature returns `400` and is recorded as a rejected attempt in the billing event log.

Set `STRIPE_SECRET_KEY=sk_test_…` and the same flow creates a real Stripe Checkout Session in test mode instead. No code changes.

---

## Testing & verification

```bash
npm run typecheck
npm test                 # 36 tests across 7 files
npm run smoke            # 12 HTTP checks against a running server
npm run reconcile        # rebuild rollups from the immutable ledger
npm run capture          # Playwright Core screenshots (uses installed Edge/Chrome)
```

The test suite covers:

- gateway authentication, validation, quota admission, hard caps and overage
- idempotent replay, key reuse conflicts, crash recovery
- signed Stripe webhooks, duplicate delivery, forged signatures, plan changes
- invoice and margin math, UTC period boundaries
- reconciliation repairing deliberately corrupted rollups

`npm run smoke` exercises a real running instance over HTTP, including a real Ollama completion when available.

Verified locally: production build passes, all tests pass, and the smoke test completed 12/12 checks against a live Ollama model.

---

## Design decisions & trade-offs

**SQLite instead of Postgres.** The capstone must run on any reviewer’s machine with zero paid infrastructure. SQLite in WAL mode with `better-sqlite3` is synchronous, fast, and makes the atomic quota/rate-limit transactions easy to reason about. The data-access layer is isolated, so swapping in Postgres would touch `lib/db` and the SQL statements only.

**Integer micro-USD, never floats.** Every monetary value is an integer number of millionths of a dollar. Percentages are computed for display only. This avoids the classic `0.1 + 0.2` invoice bug.

**Reservations instead of post-hoc checks.** A request reserves the worst-case token spend before the model runs. Without this, concurrent requests can each pass a naive check and collectively blow through the cap.

**Rollups are disposable.** The dashboard never trusts aggregates blindly: reconciliation replays the ledger and repairs drift, and the billing view can trigger it on demand.

**Simulator that uses the real SDK.** Mocking Stripe would prove nothing about signature verification. Signing real payloads with the Stripe SDK and verifying them in the actual handler tests the security-relevant code path without requiring an account.

**Streaming is explicitly rejected.** Token settlement must be atomic. Streaming would require incremental billing and partial-failure semantics; returning a clear error is more honest than silently mis-metering.

---

## Project structure

```text
app/
  api/            auth, admin, health, Stripe webhook, checkout confirm
  v1/             OpenAI-compatible gateway, models, usage
  checkout/[id]/  hosted checkout page
  docs/           API reference
components/
  dashboard/      overview, requests, keys, billing, playground
  checkout/       Stripe-style payment form
  ui/             small design system (button, card, badge, field…)
lib/
  db/             schema, migrations, seeding, rollups
  server/         gateway, quota, keys, rate limit, webhooks, reconciliation
  money.ts        integer micro-USD helpers
  plans.ts        plan + model catalogue
scripts/          reset, reconcile, smoke, screenshots
tests/            gateway, webhooks, billing, reconciliation, time…
docs/
  openapi.yaml    OpenAPI 3.1 description of the public API
  screenshots/    captured console screens
```

---

## API

Full reference: [`docs/openapi.yaml`](docs/openapi.yaml) and the in-app [/docs](app/docs/page.tsx) page.

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/v1/chat/completions` | Bearer | Metered OpenAI-compatible completion |
| `GET` | `/v1/models` | Bearer | Priced model catalogue |
| `GET` | `/v1/usage` | Bearer | Current-period usage, quota and invoice |
| `POST` | `/api/stripe/webhook` | Signature | Verified, idempotent billing events |
| `GET` | `/api/health` | Public | Liveness + runtime mode |

Error envelope:

```json
{
  "error": {
    "message": "Monthly token quota reached (50,000 of 50,000 used).",
    "type": "rate_limit_error",
    "code": "quota_exceeded",
    "param": null
  }
}
```

---

## Roadmap

- Postgres adapter and row-level tenant isolation
- Streaming with incremental settlement and cancellation refunds
- Background job runner for invoice finalization and dunning emails
- OpenTelemetry traces per gateway request
- Price books with effective dates instead of a static model catalogue

---

## License

MIT — see [LICENSE](LICENSE).

Built as a FlyRank backend internship capstone. Demo data and model names are fictional; prices are illustrative.

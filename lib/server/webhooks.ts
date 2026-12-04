import type Database from "better-sqlite3";
import Stripe from "stripe";
import { config } from "@/lib/config";
import { nowIso } from "@/lib/time";
import { errorBody } from "@/lib/server/http";
import { prefixedId } from "@/lib/ids";
import { getTenant, getTenantRow, setTenantPlan } from "@/lib/server/tenants";

let cachedStripe: Stripe | null = null;

export function stripeClient(): Stripe {
  if (!cachedStripe) {
    cachedStripe = new Stripe(config.stripeSecretKey || "sk_test_tokenledger_local", {
      maxNetworkRetries: 1,
      timeout: 15_000,
    });
  }
  return cachedStripe;
}

interface BillingEventRow {
  id: string;
  tenant_id: string | null;
  stripe_event_id: string | null;
  type: string;
  status: string;
  source: string;
  message: string | null;
  created_at: string;
}

export interface ProcessWebhookResult {
  status: number;
  body: unknown;
}

function recordEvent(
  db: Database.Database,
  input: {
    tenantId: string | null;
    stripeEventId: string | null;
    type: string;
    status: "processed" | "duplicate" | "rejected" | "failed";
    source: string;
    message: string;
    payload?: string;
  },
): void {
  db.prepare(`
    INSERT INTO billing_events (
      id, tenant_id, stripe_event_id, type, status, source, message, payload_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    prefixedId("bev"),
    input.tenantId,
    input.stripeEventId,
    input.type,
    input.status,
    input.source,
    input.message,
    input.payload ?? null,
    nowIso(),
  );
}

type CheckoutObject = {
  id?: string;
  customer?: string | null;
  subscription?: string | null;
  payment_status?: string;
  amount_total?: number | null;
  metadata?: Record<string, string> | null;
  client_reference_id?: string | null;
};

/**
 * Verify a Stripe webhook signature (HMAC + timestamp tolerance handled by the
 * official SDK), enforce at-most-once processing, then apply the state change.
 *
 * Used by the real `/api/stripe/webhook` endpoint and by the built-in local
 * simulator, so the simulator exercises the exact same verification path.
 */
export function processStripeEvent(input: {
  db: Database.Database;
  rawBody: string;
  signature: string | null;
  source?: "stripe" | "simulator" | "seed";
}): ProcessWebhookResult {
  const { db, rawBody, signature } = input;
  const source = input.source ?? "stripe";

  if (!signature) {
    recordEvent(db, {
      tenantId: null,
      stripeEventId: null,
      type: "signature.verification_failed",
      status: "rejected",
      source,
      message: "Missing Stripe-Signature header",
    });
    return {
      status: 400,
      body: errorBody("Missing Stripe-Signature header.", "invalid_request", "missing_signature"),
    };
  }

  let event: Stripe.Event;
  try {
    event = stripeClient().webhooks.constructEvent(
      rawBody,
      signature,
      config.stripeWebhookSecret,
    );
  } catch (error) {
    recordEvent(db, {
      tenantId: null,
      stripeEventId: null,
      type: "signature.verification_failed",
      status: "rejected",
      source,
      message: error instanceof Error ? error.message : "Invalid signature",
    });
    return {
      status: 400,
      body: errorBody(
        "Webhook signature verification failed.",
        "invalid_request",
        "invalid_signature",
      ),
    };
  }

  const existing = db
    .prepare("SELECT * FROM billing_events WHERE stripe_event_id = ?")
    .get(event.id) as BillingEventRow | undefined;
  if (existing) {
    return {
      status: 200,
      body: { received: true, duplicate: true, eventId: event.id, status: existing.status },
    };
  }

  let tenantId: string | null = null;
  try {
    const result = applyEvent(db, event);
    tenantId = result.tenantId;

    const insert = db
      .prepare(`
        INSERT OR IGNORE INTO billing_events (
          id, tenant_id, stripe_event_id, type, status, source, message, payload_json, created_at
        ) VALUES (?, ?, ?, ?, 'processed', ?, ?, ?, ?)
      `)
      .run(
        prefixedId("bev"),
        tenantId,
        event.id,
        event.type,
        source,
        result.message,
        rawBody,
        nowIso(),
      );

    if (insert.changes === 0) {
      return {
        status: 200,
        body: { received: true, duplicate: true, eventId: event.id },
      };
    }

    return {
      status: 200,
      body: {
        received: true,
        duplicate: false,
        eventId: event.id,
        type: event.type,
        message: result.message,
        tenantId,
      },
    };
  } catch (error) {
    recordEvent(db, {
      tenantId,
      stripeEventId: null,
      type: event.type,
      status: "failed",
      source,
      message: error instanceof Error ? error.message : "Webhook handler failed",
      payload: rawBody,
    });
    return {
      status: 422,
      body: errorBody(
        error instanceof Error ? error.message : "Webhook handler failed.",
        "webhook_error",
        "handler_failed",
      ),
    };
  }
}

function applyEvent(
  db: Database.Database,
  event: Stripe.Event,
): { tenantId: string | null; message: string } {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as CheckoutObject;
      const tenantId = session.metadata?.tenantId ?? session.client_reference_id ?? null;
      const planId = session.metadata?.planId;
      if (!tenantId || !planId) {
        throw new Error("checkout.session.completed is missing tenantId/planId metadata.");
      }
      const tenant = getTenantRow(db, tenantId);
      if (!tenant) throw new Error(`Unknown tenant in webhook: ${tenantId}`);

      const transaction = db.transaction(() => {
        setTenantPlan(db, tenantId, planId, {
          stripeCustomerId: session.customer ?? null,
          stripeSubscriptionId: session.subscription ?? null,
        });
        const checkoutId = session.metadata?.checkoutId;
        if (checkoutId) {
          db.prepare(
            `UPDATE checkout_sessions SET status = 'completed', completed_at = ?
             WHERE id = ? AND tenant_id = ?`,
          ).run(nowIso(), checkoutId, tenantId);
        }
      });
      transaction();
      return {
        tenantId,
        message: `Subscription activated for ${planId} (${session.payment_status ?? "paid"})`,
      };
    }

    case "customer.subscription.deleted": {
      const subscription = event.data.object as { id: string; customer?: string | null };
      const tenant = db
        .prepare("SELECT * FROM tenants WHERE stripe_subscription_id = ?")
        .get(subscription.id) as { id: string; name: string } | undefined;
      if (!tenant) {
        throw new Error(`No tenant owns subscription ${subscription.id}.`);
      }
      db.prepare(
        `UPDATE tenants SET plan_id = 'free', stripe_subscription_id = NULL, updated_at = ?
         WHERE id = ?`,
      ).run(nowIso(), tenant.id);
      return {
        tenantId: tenant.id,
        message: `Subscription cancelled — ${tenant.name} moved to Free`,
      };
    }

    case "invoice.paid": {
      const invoice = event.data.object as {
        customer?: string | null;
        amount_paid?: number;
        currency?: string;
      };
      const tenant = invoice.customer
        ? (db
            .prepare("SELECT * FROM tenants WHERE stripe_customer_id = ?")
            .get(invoice.customer) as { id: string; name: string } | undefined)
        : undefined;
      const amount = ((invoice.amount_paid ?? 0) / 100).toFixed(2);
      return {
        tenantId: tenant?.id ?? null,
        message: `Invoice paid: $${amount} ${invoice.currency ?? "usd"}${
          tenant ? ` — ${tenant.name}` : ""
        }`,
      };
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as { customer?: string | null };
      const tenant = invoice.customer
        ? (db
            .prepare("SELECT * FROM tenants WHERE stripe_customer_id = ?")
            .get(invoice.customer) as { id: string; name: string } | undefined)
        : undefined;
      return {
        tenantId: tenant?.id ?? null,
        message: `Payment failed${tenant ? ` — ${tenant.name}` : ""}; account left active for retry`,
      };
    }

    default:
      return { tenantId: null, message: `Ignored event type ${event.type}` };
  }
}

/**
 * Creates a Checkout Session. With a real STRIPE_SECRET_KEY this calls Stripe;
 * otherwise a local, signed "hosted checkout" page stands in for Stripe so the
 * whole upgrade path is demonstrable for $0.
 */
export async function createCheckoutSession(input: {
  db: Database.Database;
  tenantId: string;
  planId: string;
  origin: string;
}): Promise<{
  id: string;
  url: string;
  provider: "stripe" | "simulator";
  amountCents: number;
  planName: string;
}> {
  const tenant = getTenant(input.db, input.tenantId);
  if (!tenant) throw new Error("Unknown tenant.");
  if (tenant.status !== "active") throw new Error("Tenant is suspended.");

  const plan = input.db.prepare("SELECT * FROM plans WHERE id = ?").get(input.planId) as
    | { id: string; name: string; monthly_price_cents: number }
    | undefined;
  if (!plan) throw new Error("Unknown plan.");
  if (plan.monthly_price_cents <= 0) throw new Error("The Free plan does not need checkout.");

  const id = prefixedId("chk");

  if (config.stripeSecretKey) {
    const stripe = stripeClient();
    let customerId = tenant.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        name: tenant.name,
        metadata: { tenantId: tenant.id },
      });
      customerId = customer.id;
      input.db
        .prepare("UPDATE tenants SET stripe_customer_id = ?, updated_at = ? WHERE id = ?")
        .run(customerId, nowIso(), tenant.id);
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: plan.monthly_price_cents,
            recurring: { interval: "month" },
            product_data: { name: `TokenLedger ${plan.name}` },
          },
        },
      ],
      success_url: `${input.origin}/checkout/${id}?status=success`,
      cancel_url: `${input.origin}/?checkout=cancelled`,
      client_reference_id: tenant.id,
      metadata: { tenantId: tenant.id, planId: plan.id, checkoutId: id },
      subscription_data: {
        metadata: { tenantId: tenant.id, planId: plan.id, checkoutId: id },
      },
    });

    if (!session.url) throw new Error("Stripe did not return a checkout URL.");

    input.db.prepare(`
      INSERT INTO checkout_sessions (id, tenant_id, plan_id, status, provider, amount_cents, url, created_at)
      VALUES (?, ?, ?, 'open', 'stripe', ?, ?, ?)
    `).run(id, tenant.id, plan.id, plan.monthly_price_cents, session.url, nowIso());

    return {
      id,
      url: session.url,
      provider: "stripe",
      amountCents: plan.monthly_price_cents,
      planName: plan.name,
    };
  }

  const url = `${input.origin}/checkout/${id}`;
  input.db.prepare(`
    INSERT INTO checkout_sessions (id, tenant_id, plan_id, status, provider, amount_cents, url, created_at)
    VALUES (?, ?, ?, 'open', 'simulator', ?, ?, ?)
  `).run(id, tenant.id, plan.id, plan.monthly_price_cents, url, nowIso());

  return {
    id,
    url,
    provider: "simulator",
    amountCents: plan.monthly_price_cents,
    planName: plan.name,
  };
}

export interface CheckoutSessionRow {
  id: string;
  tenant_id: string;
  plan_id: string;
  status: string;
  provider: string;
  amount_cents: number;
  url: string | null;
  created_at: string;
  completed_at: string | null;
}

export function getCheckoutSession(
  db: Database.Database,
  id: string,
): CheckoutSessionRow | null {
  return (
    (db.prepare("SELECT * FROM checkout_sessions WHERE id = ?").get(id) as
      | CheckoutSessionRow
      | undefined) ?? null
  );
}

/**
 * Simulator-only: emit a genuinely signed `checkout.session.completed` event
 * and run it through the same verification/idempotency pipeline as Stripe.
 */
export function confirmSimulatedCheckout(input: {
  db: Database.Database;
  checkoutId: string;
}): { status: number; body: unknown } {
  const session = getCheckoutSession(input.db, input.checkoutId);
  if (!session) {
    return {
      status: 404,
      body: errorBody("Checkout session not found.", "invalid_request", "checkout_not_found"),
    };
  }
  if (session.status === "completed") {
    return {
      status: 200,
      body: { received: true, duplicate: true, tenantId: session.tenant_id },
    };
  }
  if (session.provider !== "simulator") {
    return {
      status: 400,
      body: errorBody(
        "This checkout is handled by Stripe; complete it in the Stripe window.",
        "invalid_request",
        "stripe_checkout",
      ),
    };
  }

  const tenant = getTenant(input.db, session.tenant_id);
  const plan = input.db.prepare("SELECT * FROM plans WHERE id = ?").get(session.plan_id) as
    | { id: string; name: string; monthly_price_cents: number }
    | undefined;
  if (!tenant || !plan) {
    return {
      status: 404,
      body: errorBody("Tenant or plan no longer exists.", "invalid_request", "checkout_invalid"),
    };
  }

  const eventId = `evt_sim_${session.id}`;
  const payload = JSON.stringify({
    id: eventId,
    object: "event",
    api_version: "2025-01-01",
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    pending_webhooks: 0,
    request: { id: null, idempotency_key: null },
    type: "checkout.session.completed",
    data: {
      object: {
        id: `cs_test_${session.id}`,
        object: "checkout.session",
        mode: "subscription",
        status: "complete",
        payment_status: "paid",
        customer: `cus_sim_${tenant.id}`,
        subscription: `sub_sim_${session.id}`,
        amount_total: plan.monthly_price_cents,
        currency: "usd",
        client_reference_id: tenant.id,
        metadata: {
          tenantId: tenant.id,
          planId: plan.id,
          checkoutId: session.id,
        },
      },
    },
  });

  const signature = stripeClient().webhooks.generateTestHeaderString({
    payload,
    secret: config.stripeWebhookSecret,
  });

  const result = processStripeEvent({
    db: input.db,
    rawBody: payload,
    signature,
    source: "simulator",
  });

  if (result.status === 200) {
    return {
      status: 200,
      body: {
        received: true,
        duplicate: false,
        tenantId: tenant.id,
        planId: plan.id,
        planName: plan.name,
      },
    };
  }
  return result;
}

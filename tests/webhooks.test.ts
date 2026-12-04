import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import {
  confirmSimulatedCheckout,
  createCheckoutSession,
  getCheckoutSession,
  processStripeEvent,
  stripeClient,
} from "@/lib/server/webhooks";
import { getTenant } from "@/lib/server/tenants";
import { freshDb, makeTenant } from "./helpers";

const SECRET = process.env.STRIPE_WEBHOOK_SECRET!;

function signed(payload: string, secret = SECRET): string {
  return stripeClient().webhooks.generateTestHeaderString({ payload, secret });
}

describe("Stripe webhook processing", () => {
  beforeEach(() => {
    freshDb();
  });

  it("upgrades a tenant through the signed simulator checkout", async () => {
    const { db, tenant } = makeTenant("free");
    const checkout = await createCheckoutSession({
      db,
      tenantId: tenant.id,
      planId: "pro",
      origin: "http://localhost:3000",
    });

    expect(checkout.provider).toBe("simulator");
    expect(checkout.url).toContain(`/checkout/${checkout.id}`);

    const confirmed = confirmSimulatedCheckout({ db, checkoutId: checkout.id });
    expect(confirmed.status).toBe(200);

    const upgraded = getTenant(db, tenant.id)!;
    expect(upgraded.planId).toBe("pro");
    expect(upgraded.stripeSubscriptionId).toBe(`sub_sim_${checkout.id}`);
    expect(getCheckoutSession(db, checkout.id)?.status).toBe("completed");

    const events = db
      .prepare("SELECT type, status, source FROM billing_events WHERE tenant_id = ?")
      .all(tenant.id) as Array<{ type: string; status: string; source: string }>;
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      type: "checkout.session.completed",
      status: "processed",
      source: "simulator",
    });

    // Re-confirming must not create a second billing event.
    const again = confirmSimulatedCheckout({ db, checkoutId: checkout.id });
    expect(again.status).toBe(200);
    expect((again.body as { duplicate: boolean }).duplicate).toBe(true);
    expect(getTenant(db, tenant.id)!.planId).toBe("pro");
  });

  it("rejects a forged signature and records the attempt", async () => {
    const db = freshDb();
    const { tenant } = makeTenant("free");
    const payload = JSON.stringify({
      id: "evt_forged",
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_forged",
          metadata: { tenantId: tenant.id, planId: "scale" },
        },
      },
    });

    const result = processStripeEvent({
      db,
      rawBody: payload,
      signature: signed(payload, "whsec_wrong_secret"),
    });

    expect(result.status).toBe(400);
    expect(getTenant(db, tenant.id)!.planId).toBe("free");
    const rejected = db
      .prepare("SELECT COUNT(*) AS count FROM billing_events WHERE status = 'rejected'")
      .get() as { count: number };
    expect(rejected.count).toBe(1);
  });

  it("rejects a missing signature", () => {
    const db = freshDb();
    const result = processStripeEvent({ db, rawBody: "{}", signature: null });
    expect(result.status).toBe(400);
    expect((result.body as { error: { code: string } }).error.code).toBe("missing_signature");
  });

  it("processes a repeated event exactly once", () => {
    const db = freshDb();
    const { tenant } = makeTenant("free");
    const payload = JSON.stringify({
      id: "evt_replay_1",
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_replay",
          customer: "cus_replay",
          subscription: "sub_replay",
          payment_status: "paid",
          metadata: { tenantId: tenant.id, planId: "pro" },
        },
      },
    });
    const signature = signed(payload);

    const first = processStripeEvent({ db, rawBody: payload, signature });
    const second = processStripeEvent({ db, rawBody: payload, signature });

    expect(first.status).toBe(200);
    expect((first.body as { duplicate: boolean }).duplicate).toBe(false);
    expect(second.status).toBe(200);
    expect((second.body as { duplicate: boolean }).duplicate).toBe(true);

    const processed = db
      .prepare("SELECT COUNT(*) AS count FROM billing_events WHERE stripe_event_id = ?")
      .get("evt_replay_1") as { count: number };
    expect(processed.count).toBe(1);
    expect(getTenant(db, tenant.id)!.planId).toBe("pro");
  });

  it("downgrades to Free when the subscription is deleted", async () => {
    const db = freshDb();
    const { tenant } = makeTenant("free");
    const checkout = await createCheckoutSession({
      db,
      tenantId: tenant.id,
      planId: "pro",
      origin: "http://localhost:3000",
    });
    confirmSimulatedCheckout({ db, checkoutId: checkout.id });
    expect(getTenant(db, tenant.id)!.planId).toBe("pro");

    const payload = JSON.stringify({
      id: "evt_sub_deleted",
      object: "event",
      type: "customer.subscription.deleted",
      data: {
        object: { id: `sub_sim_${checkout.id}`, object: "subscription", customer: "cus_sim" },
      },
    });
    const result = processStripeEvent({ db, rawBody: payload, signature: signed(payload) });
    expect(result.status).toBe(200);

    const downgraded = getTenant(db, tenant.id)!;
    expect(downgraded.planId).toBe("free");
    expect(downgraded.stripeSubscriptionId).toBeNull();
  });

  it("returns 422 and records a failed event when metadata is invalid", () => {
    const db = freshDb();
    makeTenant("free");
    const payload = JSON.stringify({
      id: "evt_bad_meta",
      object: "event",
      type: "checkout.session.completed",
      data: { object: { id: "cs_bad", metadata: {} } },
    });
    const result = processStripeEvent({ db, rawBody: payload, signature: signed(payload) });
    expect(result.status).toBe(422);
    const failed = db
      .prepare("SELECT COUNT(*) AS count FROM billing_events WHERE status = 'failed'")
      .get() as { count: number };
    expect(failed.count).toBe(1);
  });
});

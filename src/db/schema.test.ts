import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { orders, playerHealthInfo, stripeEvents, userRoles } from "./schema";

describe("schema sanity", () => {
  it("enforces webhook idempotency and one order per Checkout Session", () => {
    const eventId = getTableConfig(stripeEvents).columns.find(
      (c) => c.name === "stripe_event_id",
    );
    const sessionId = getTableConfig(orders).columns.find(
      (c) => c.name === "stripe_session_id",
    );
    expect(eventId?.isUnique).toBe(true);
    expect(sessionId?.isUnique).toBe(true);
  });

  it("keeps roles and medical data in their own tables", () => {
    expect(getTableConfig(userRoles).name).toBe("user_roles");
    expect(getTableConfig(playerHealthInfo).name).toBe("player_health_info");
  });
});

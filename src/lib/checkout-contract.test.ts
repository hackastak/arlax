import { describe, expect, it } from "vitest";
import {
  createOrderAndCheckout,
  refundMetadataForItem,
  SEAT_HOLDING_STATUSES,
  STRIPE_METADATA,
} from "./checkout-contract";

describe("checkout contract", () => {
  it("only pending_payment and confirmed registrations hold a seat", () => {
    expect([...SEAT_HOLDING_STATUSES].sort()).toEqual(["confirmed", "pending_payment"]);
  });

  it("builds refund metadata that the webhook can read back", () => {
    expect(refundMetadataForItem("item-1")).toEqual({ [STRIPE_METADATA.orderItemId]: "item-1" });
    expect(refundMetadataForItem("item-1", "user-9")).toMatchObject({
      order_item_id: "item-1",
      issued_by: "user-9",
    });
  });

  it("createOrderAndCheckout is an explicit not-implemented stub", async () => {
    await expect(createOrderAndCheckout({ userId: "u", registrationIds: [] })).rejects.toThrow(
      /not implemented/i,
    );
  });
});

import Stripe from "stripe";
import { requireEnv } from "./env";

let _stripe: Stripe | undefined;

/** Lazily created Stripe client. Uses the SDK's pinned API version. */
export function getStripe(): Stripe {
  _stripe ??= new Stripe(requireEnv("STRIPE_SECRET_KEY"));
  return _stripe;
}

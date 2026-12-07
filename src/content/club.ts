/**
 * Public club copy for the landing page and site chrome.
 *
 * Official name (confirmed): Tiger Lacrosse. The club is based in Arlington, TN.
 * "TigerLAX" and "Arlington Lacrosse" were informal or incorrect names and
 * must not appear in user-facing copy.
 *
 * Anything not confirmed is left null or worded as a placeholder so we don't
 * invent dates, prices, addresses, or contact details.
 */
export const club = {
  name: "Tiger Lacrosse",
  /** City and state the club is based in. */
  city: "Arlington, TN",
  /** Short, factual line — not an official slogan. */
  tagline: "Youth lacrosse in Arlington, TN",
  /**
   * Confirmed About claim. Use this wording; do not embellish.
   * Most athletes attend Arlington Elementary and Arlington Middle School.
   */
  aboutAthletes:
    "Most of our athletes attend Arlington Elementary and Arlington Middle School.",

  /** Merchandise stays with this vendor in v1; the site only links out. */
  merchVendor: "Elevation Sports",
  /** TODO: official Elevation Sports store URL for this club. */
  merchUrl: null as string | null,

  /** Team messaging stays on Band; the site does not replace it. */
  messaging: "Band",

  /**
   * TODO: official club contact. Leave null until provided.
   * Do not invent an email, phone, or address.
   */
  email: null as string | null,
  phone: null as string | null,
  mailingAddress: null as string | null,

  /**
   * TODO: official logo asset and brand colors. The current navy/gold
   * palette is a temporary club look, not confirmed branding.
   */
  logoSrc: null as string | null,
} as const;

export const publicNav = [
  { href: "/#programs", label: "Programs" },
  { href: "/#about", label: "About" },
  { href: "/#contact", label: "Contact" },
] as const;

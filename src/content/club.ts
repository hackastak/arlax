/**
 * Public club copy for the landing page and site chrome.
 *
 * Only include facts confirmed in the Website Build Plan or the
 * SportsEngine feature checklist. Anything not confirmed is left null
 * or worded as a placeholder so we don't invent dates, prices, addresses,
 * or contact details.
 */
export const club = {
  shortName: "TigerLAX",
  fullName: "Arlington Lacrosse",
  /** Alternate name used in the build plan. */
  alsoKnownAs: "Tiger Lacrosse Club",
  /** Short, factual line — not an official slogan. */
  tagline: "Youth lacrosse in Arlington",
  city: "Arlington",

  /** Merchandise stays with this vendor in v1; the site only links out. */
  merchVendor: "Elevation Sports",
  /** TODO: official Elevation Sports store URL for this club. */
  merchUrl: null as string | null,

  /** Team messaging stays on Band; the site does not replace it. */
  messaging: "Band",

  /**
   * TODO: official club contact. Leave null until Hunter provides them.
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

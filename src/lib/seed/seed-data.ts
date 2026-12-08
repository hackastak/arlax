/**
 * Synthetic seed data for local dev and preview databases. Every name, address,
 * phone number and email here is fake: emails use the reserved `example.test`
 * domain (never deliverable) and phones use the fictional 555-01xx range.
 * Never add real family data to this file.
 */

type Gender = "boys" | "girls" | "coed";
type SeasonKind = "season" | "clinic" | "tryout";
type Relationship = "mother" | "father" | "stepparent" | "grandparent" | "legal_guardian" | "other";

export type SeedDivision = {
  name: string;
  gender: Gender;
  /**
   * Teams are by school grade, so divisions use high-school graduation year.
   * For the 2026-27 school year: 3rd grade = 2036, 5th = 2034, 6th = 2033, 8th = 2031.
   */
  minGradYear: number;
  maxGradYear: number;
  capacity: number | null;
  priceCents: number;
};

export type SeedSeason = {
  name: string;
  slug: string;
  kind: SeasonKind;
  startsOn: string;
  endsOn: string;
  registrationOpensAt: Date;
  registrationClosesAt: Date;
  isActive: boolean;
  divisions: SeedDivision[];
};

export type SeedPlayer = {
  firstName: string;
  lastName: string;
  birthDate: string;
  /** High-school graduation year; 2026-27 grade noted beside each player. */
  gradYear: number;
  gender: Gender;
  relationship: Relationship;
};

export type SeedFamily = {
  parentName: string;
  email: string;
  phone: string;
  householdName: string;
  address: { line1: string; city: string; state: string; postalCode: string };
  players: SeedPlayer[];
};

export const SEED_SEASONS: SeedSeason[] = [
  {
    name: "Spring 2027 (seed)",
    slug: "seed-spring-2027",
    kind: "season",
    startsOn: "2027-02-20",
    endsOn: "2027-05-15",
    registrationOpensAt: new Date("2026-12-01T00:00:00-06:00"),
    registrationClosesAt: new Date("2027-02-15T23:59:59-06:00"),
    isActive: true,
    divisions: [
      { name: "Boys 3rd–5th grade", gender: "boys", minGradYear: 2034, maxGradYear: 2036, capacity: null, priceCents: 25000 },
      { name: "Boys 6th–8th grade", gender: "boys", minGradYear: 2031, maxGradYear: 2033, capacity: null, priceCents: 25000 },
    ],
  },
  {
    name: "Fall Clinic 2027 (seed)",
    slug: "seed-fall-clinic-2027",
    kind: "clinic",
    startsOn: "2027-09-13",
    endsOn: "2027-09-17",
    registrationOpensAt: new Date("2026-12-01T00:00:00-06:00"),
    registrationClosesAt: new Date("2027-09-05T23:59:59-05:00"),
    isActive: true,
    divisions: [
      // September 2027 is the 2027-28 school year: 3rd grade = 2037, 8th = 2032.
      // Fee is a placeholder until the clinic fee is set.
      { name: "Boys 3rd–8th grade", gender: "boys", minGradYear: 2032, maxGradYear: 2037, capacity: null, priceCents: 5000 },
    ],
  },
];

export const SEED_WAIVER = {
  kind: "liability",
  version: 1,
  title: "Participant waiver (PLACEHOLDER)",
  content: [
    "# Participant waiver (PLACEHOLDER)",
    "",
    "This is placeholder text for local testing only. It is not the club's waiver and",
    "has no legal effect. Replace it with the board-approved waiver before any real",
    "family signs.",
    "",
    "I, the parent or legal guardian of {{player_name}}, consent to their participation",
    "in {{season_name}}.",
  ].join("\n"),
};

const ARLINGTON = { city: "Arlington", state: "TN", postalCode: "38002" };

export const SEED_FAMILIES: SeedFamily[] = [
  {
    parentName: "Dana Seedfield",
    email: "dana.seedfield@example.test",
    phone: "901-555-0101",
    householdName: "Seedfield household",
    address: { line1: "101 Placeholder Ln", ...ARLINGTON },
    players: [
      // Siblings on different teams.
      { firstName: "Riley", lastName: "Seedfield", birthDate: "2017-04-12", gradYear: 2035, gender: "boys", relationship: "mother" }, // 4th
      { firstName: "Jordan", lastName: "Seedfield", birthDate: "2014-03-03", gradYear: 2032, gender: "boys", relationship: "mother" }, // 7th
    ],
  },
  {
    parentName: "Morgan Testwell",
    email: "morgan.testwell@example.test",
    phone: "901-555-0102",
    householdName: "Testwell household",
    address: { line1: "202 Sample Rd", ...ARLINGTON },
    players: [
      { firstName: "Avery", lastName: "Testwell", birthDate: "2016-01-22", gradYear: 2034, gender: "boys", relationship: "father" }, // 5th
    ],
  },
  {
    parentName: "Casey Fakeley",
    email: "casey.fakeley@example.test",
    phone: "901-555-0103",
    householdName: "Fakeley household",
    address: { line1: "303 Demo Dr", ...ARLINGTON },
    players: [
      // Grade edges: 8th and 3rd.
      { firstName: "Quinn", lastName: "Fakeley", birthDate: "2013-07-30", gradYear: 2031, gender: "boys", relationship: "legal_guardian" }, // 8th
      { firstName: "Harper", lastName: "Fakeley", birthDate: "2018-05-08", gradYear: 2036, gender: "boys", relationship: "legal_guardian" }, // 3rd
    ],
  },
];

/** Obviously-fake health info so the health page and exports have something to show. */
export const SEED_HEALTH = {
  medicalConditions: "None (seed data)",
  allergies: "None (seed data)",
  medications: "None (seed data)",
  physicianName: "Dr. Placeholder",
  physicianPhone: "901-555-0190",
  insuranceInfo: null,
  emergencyContactName: "Seed Emergency Contact",
  emergencyContactPhone: "901-555-0191",
  emergencyContactRelationship: "Neighbor",
  notes: null,
} as const;

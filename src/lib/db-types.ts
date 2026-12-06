import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "@/db/schema";

/** Any Drizzle Postgres database or transaction (neon-serverless, pglite, ...). */
export type AppDb = PgDatabase<PgQueryResultHKT, typeof schema>;

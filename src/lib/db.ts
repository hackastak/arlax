import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "@/db/schema";
import { requireEnv } from "./env";

type Db = ReturnType<typeof createDb>;

function createDb() {
  const pool = new Pool({ connectionString: requireEnv("DATABASE_URL") });
  return drizzle({ client: pool, schema });
}

let _db: Db | undefined;

/** Lazily created Drizzle client (Neon serverless Pool, supports transactions). */
export function getDb(): Db {
  _db ??= createDb();
  return _db;
}

export type Database = Db;

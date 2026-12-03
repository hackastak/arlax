import type { Database } from "@/lib/db";

type Row = Record<string, unknown>;

/**
 * Minimal in-memory stand-in for the Drizzle transaction used by the hook and
 * grant-admin tests. Records inserts; selects are answered per table.
 */
export function makeFakeDb(opts: {
  /** rows returned by `.returning()` for an insert into a table (default: one row with id "new-id") */
  insertReturning?: (table: unknown) => Row[];
  /** rows returned by select().from(table)... */
  selectRows?: (table: unknown) => Row[];
}) {
  const inserts: { table: unknown; values: Row }[] = [];

  const tx = {
    insert(table: unknown) {
      return {
        values(values: Row) {
          inserts.push({ table, values });
          const rows = opts.insertReturning
            ? opts.insertReturning(table)
            : [{ id: "new-id" }];
          const result = Object.assign(Promise.resolve(rows), {
            returning: async () => rows,
          });
          return {
            onConflictDoNothing: () => result,
            returning: async () => rows,
          };
        },
      };
    },
    select() {
      return {
        from(table: unknown) {
          const rows = opts.selectRows ? opts.selectRows(table) : [];
          const where = Object.assign(Promise.resolve(rows), {
            limit: async () => rows,
          });
          return { where: () => where };
        },
      };
    },
  };

  const db = {
    transaction: async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx),
  } as unknown as Database;

  return { db, inserts };
}

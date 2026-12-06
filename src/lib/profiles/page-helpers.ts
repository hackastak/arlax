import { notFound } from "next/navigation";
import { ProfileError } from "./access";

/** For pages: a "not found / not yours" data-layer error becomes a 404. */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof ProfileError && err.code === "not_found") notFound();
    throw err;
  }
}

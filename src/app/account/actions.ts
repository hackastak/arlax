"use server";

import { notFound, redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import {
  GUARDIAN_KEYS,
  HEALTH_KEYS,
  PLAYER_KEYS,
  ProfileError,
  createPlayer,
  deletePlayer,
  guardianProfileSchema,
  healthInfoSchema,
  playerSchema,
  readForm,
  saveGuardianProfile,
  saveHealthInfo,
  toFieldErrors,
  updatePlayer,
} from "@/lib/profiles";
import type { FormState } from "@/lib/profiles/form-state";
import { logSafeError } from "@/lib/profiles/safe-log";
import { requireUser } from "@/lib/session";

// Every action: (1) requireUser() from the session, never from the form;
// (2) zod-validate only the whitelisted fields; (3) call the data layer, which
// enforces ownership again; (4) on failure return SAFE text only (never the
// underlying error, which can contain SQL parameters such as health data).

function failure(values: Record<string, string>, message?: string, errors?: Record<string, string>): FormState {
  return { status: "error", message, errors, values };
}

function handleError(err: unknown, values: Record<string, string>, context: string): FormState {
  if (err instanceof ProfileError) {
    if (err.code === "not_found") notFound();
    if (err.code === "needs_household") redirect("/account/profile?needs=household");
    return failure(values, err.message);
  }
  logSafeError(context, err);
  return failure(values, "We couldn't save that. Please try again.");
}

export async function saveProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser("/account/profile");
  const values = readForm(formData, GUARDIAN_KEYS);
  const parsed = guardianProfileSchema.safeParse(values);
  if (!parsed.success) return failure(values, undefined, toFieldErrors(parsed.error));
  try {
    await saveGuardianProfile(getDb(), user, parsed.data);
  } catch (err) {
    return handleError(err, values, "saveProfile");
  }
  redirect("/account");
}

export async function createPlayerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser("/account/players/new");
  const values = readForm(formData, PLAYER_KEYS);
  const parsed = playerSchema.safeParse(values);
  if (!parsed.success) return failure(values, undefined, toFieldErrors(parsed.error));
  try {
    await createPlayer(getDb(), user, parsed.data);
  } catch (err) {
    return handleError(err, values, "createPlayer");
  }
  redirect("/account");
}

export async function updatePlayerAction(
  playerId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser("/account");
  const values = readForm(formData, PLAYER_KEYS);
  const parsed = playerSchema.safeParse(values);
  if (!parsed.success) return failure(values, undefined, toFieldErrors(parsed.error));
  try {
    await updatePlayer(getDb(), user, playerId, parsed.data);
  } catch (err) {
    return handleError(err, values, "updatePlayer");
  }
  redirect("/account");
}

export async function saveHealthAction(
  playerId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser("/account");
  const values = readForm(formData, HEALTH_KEYS);
  const parsed = healthInfoSchema.safeParse(values);
  if (!parsed.success) return failure(values, undefined, toFieldErrors(parsed.error));
  try {
    await saveHealthInfo(getDb(), user, playerId, parsed.data);
  } catch (err) {
    return handleError(err, values, "saveHealth");
  }
  redirect(`/account/players/${encodeURIComponent(playerId)}`);
}

export async function deletePlayerAction(
  playerId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser("/account");
  if (formData.get("confirm") !== "yes") {
    return failure({}, "Tick the box to confirm you want to delete this player.");
  }
  try {
    await deletePlayer(getDb(), user, playerId);
  } catch (err) {
    return handleError(err, {}, "deletePlayer");
  }
  redirect("/account");
}

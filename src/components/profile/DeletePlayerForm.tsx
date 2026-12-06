"use client";

import { useActionState } from "react";
import { type FormState, initialFormState } from "@/lib/profiles/form-state";
import { FormError, SubmitButton } from "./fields";

export function DeletePlayerForm(props: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  playerName: string;
}) {
  const [state, formAction] = useActionState(props.action, initialFormState);
  return (
    <form action={formAction} className="flex flex-col gap-3 rounded border border-red-300 p-4">
      <h2 className="text-lg font-semibold">Delete {props.playerName}</h2>
      <p className="text-sm">
        This removes the player and any health information. It isn&apos;t possible once the player has a registration.
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="confirm" value="yes" />
        Yes, delete this player
      </label>
      <FormError state={state} />
      <SubmitButton danger>Delete player</SubmitButton>
    </form>
  );
}

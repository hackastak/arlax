"use client";

import { useActionState } from "react";
import { type FormState, initialFormState } from "@/lib/profiles/form-state";
import {
  PLAYER_GENDERS,
  PLAYER_GENDER_LABELS,
  RELATIONSHIPS,
  RELATIONSHIP_LABELS,
  todayIso,
} from "@/lib/profiles/validation";
import { Field, FormError, SelectField, SubmitButton } from "./fields";

type Initial = {
  firstName: string;
  lastName: string;
  preferredName: string;
  birthDate: string;
  gender: string;
  gradYear: string;
  relationship: string;
};

export const emptyPlayer: Initial = {
  firstName: "",
  lastName: "",
  preferredName: "",
  birthDate: "",
  gender: "",
  gradYear: "",
  relationship: "",
};

export function PlayerForm(props: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  initial: Initial;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(props.action, initialFormState);
  const v = (k: keyof Initial) => state.values?.[k] ?? props.initial[k];
  const e = state.errors ?? {};

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <Field id="firstName" label="First name" required defaultValue={v("firstName")} error={e.firstName} />
      <Field id="lastName" label="Last name" required defaultValue={v("lastName")} error={e.lastName} />
      <Field id="preferredName" label="Preferred name" hint="Optional. What the player likes to be called." defaultValue={v("preferredName")} error={e.preferredName} />
      <Field id="birthDate" label="Birth date" type="date" required max={todayIso()} defaultValue={v("birthDate")} error={e.birthDate} />
      <SelectField
        id="gender"
        label="Division"
        required
        hint="Used to place the player in a boys or girls division."
        options={PLAYER_GENDERS.map((g) => ({ value: g, label: PLAYER_GENDER_LABELS[g] }))}
        defaultValue={v("gender")}
        error={e.gender}
      />
      <Field id="gradYear" label="High school graduation year" type="number" hint="Optional." defaultValue={v("gradYear")} error={e.gradYear} />
      <SelectField
        id="relationship"
        label="Your relationship to the player"
        required
        options={RELATIONSHIPS.map((r) => ({ value: r, label: RELATIONSHIP_LABELS[r] }))}
        defaultValue={v("relationship")}
        error={e.relationship}
      />
      <FormError state={state} />
      <SubmitButton>{props.submitLabel}</SubmitButton>
    </form>
  );
}

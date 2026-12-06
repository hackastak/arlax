"use client";

import { useActionState } from "react";
import { type FormState, initialFormState } from "@/lib/profiles/form-state";
import { Field, FormError, SubmitButton } from "./fields";

type Initial = {
  email: string;
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
};

export function GuardianProfileForm(props: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  initial: Initial;
}) {
  const [state, formAction] = useActionState(props.action, initialFormState);
  const v = (k: keyof Initial) => state.values?.[k] ?? props.initial[k];
  const e = state.errors ?? {};

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <Field
        id="email"
        label="Email"
        type="email"
        defaultValue={props.initial.email}
        readOnly
        hint="This is your sign-in email. It can't be changed here."
      />
      <Field id="fullName" label="Full name" autoComplete="name" required defaultValue={v("fullName")} error={e.fullName} />
      <Field id="phone" label="Phone" type="tel" autoComplete="tel" required defaultValue={v("phone")} error={e.phone} />
      <fieldset className="flex flex-col gap-4">
        <legend className="text-sm font-medium">Mailing address</legend>
        <Field id="addressLine1" label="Street address" autoComplete="address-line1" required defaultValue={v("addressLine1")} error={e.addressLine1} />
        <Field id="addressLine2" label="Apartment, suite, etc." autoComplete="address-line2" defaultValue={v("addressLine2")} error={e.addressLine2} />
        <Field id="city" label="City" autoComplete="address-level2" required defaultValue={v("city")} error={e.city} />
        <Field id="state" label="State" autoComplete="address-level1" required maxLength={2} hint="2-letter code, e.g. TX" defaultValue={v("state")} error={e.state} />
        <Field id="postalCode" label="ZIP code" autoComplete="postal-code" required defaultValue={v("postalCode")} error={e.postalCode} />
      </fieldset>
      <FormError state={state} />
      <SubmitButton>Save profile</SubmitButton>
    </form>
  );
}

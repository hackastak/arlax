"use client";

import { useActionState } from "react";
import { type FormState, initialFormState } from "@/lib/profiles/form-state";
import { Field, FormError, SubmitButton, TextAreaField } from "./fields";

export type HealthInitial = {
  medicalConditions: string;
  allergies: string;
  medications: string;
  physicianName: string;
  physicianPhone: string;
  insuranceInfo: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelationship: string;
  notes: string;
};

export function HealthForm(props: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  initial: HealthInitial;
}) {
  const [state, formAction] = useActionState(props.action, initialFormState);
  const v = (k: keyof HealthInitial) => state.values?.[k] ?? props.initial[k];
  const e = state.errors ?? {};

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-4">
        <legend className="text-sm font-medium">Emergency contact</legend>
        <Field id="emergencyContactName" label="Name" defaultValue={v("emergencyContactName")} error={e.emergencyContactName} />
        <Field id="emergencyContactPhone" label="Phone" type="tel" defaultValue={v("emergencyContactPhone")} error={e.emergencyContactPhone} />
        <Field id="emergencyContactRelationship" label="Relationship to player" defaultValue={v("emergencyContactRelationship")} error={e.emergencyContactRelationship} />
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="text-sm font-medium">Medical</legend>
        <TextAreaField id="medicalConditions" label="Medical conditions" maxLength={2000} defaultValue={v("medicalConditions")} error={e.medicalConditions} />
        <TextAreaField id="allergies" label="Allergies" maxLength={2000} defaultValue={v("allergies")} error={e.allergies} />
        <TextAreaField id="medications" label="Medications" maxLength={2000} defaultValue={v("medications")} error={e.medications} />
        <Field id="physicianName" label="Physician name" defaultValue={v("physicianName")} error={e.physicianName} />
        <Field id="physicianPhone" label="Physician phone" type="tel" defaultValue={v("physicianPhone")} error={e.physicianPhone} />
        <Field id="insuranceInfo" label="Insurance" defaultValue={v("insuranceInfo")} error={e.insuranceInfo} />
        <TextAreaField id="notes" label="Other notes" maxLength={2000} defaultValue={v("notes")} error={e.notes} />
      </fieldset>
      <FormError state={state} />
      <SubmitButton>Save health information</SubmitButton>
    </form>
  );
}

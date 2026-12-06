"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/profiles/form-state";

const inputClass =
  "rounded border border-zinc-400 px-3 py-2 text-base focus:outline-2 focus:outline-offset-2 focus:outline-blue-700 aria-[invalid=true]:border-red-700 read-only:bg-zinc-100";

function describedBy(id: string, hint?: string, error?: string) {
  return [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
}

function Wrapper(props: { id: string; label: string; hint?: string; error?: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={props.id} className="text-sm font-medium">
        {props.label}
        {props.required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {props.children}
      {props.hint ? (
        <p id={`${props.id}-hint`} className="text-sm text-zinc-600">
          {props.hint}
        </p>
      ) : null}
      {props.error ? (
        <p id={`${props.id}-error`} className="text-sm text-red-700">
          {props.error}
        </p>
      ) : null}
    </div>
  );
}

export function Field(props: {
  id: string;
  label: string;
  type?: "text" | "date" | "tel" | "number" | "email";
  defaultValue?: string;
  error?: string;
  hint?: string;
  autoComplete?: string;
  required?: boolean;
  readOnly?: boolean;
  maxLength?: number;
  max?: string;
}) {
  return (
    <Wrapper {...props}>
      <input
        id={props.id}
        name={props.id}
        type={props.type ?? "text"}
        defaultValue={props.defaultValue ?? ""}
        autoComplete={props.autoComplete}
        readOnly={props.readOnly}
        maxLength={props.maxLength}
        max={props.max}
        aria-required={props.required ? true : undefined}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy(props.id, props.hint, props.error)}
        className={inputClass}
      />
    </Wrapper>
  );
}

export function SelectField(props: {
  id: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
  error?: string;
  hint?: string;
  required?: boolean;
}) {
  return (
    <Wrapper {...props}>
      <select
        id={props.id}
        name={props.id}
        defaultValue={props.defaultValue ?? ""}
        aria-required={props.required ? true : undefined}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy(props.id, props.hint, props.error)}
        className={inputClass}
      >
        <option value="">Choose…</option>
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Wrapper>
  );
}

export function TextAreaField(props: {
  id: string;
  label: string;
  defaultValue?: string;
  error?: string;
  hint?: string;
  maxLength?: number;
}) {
  return (
    <Wrapper {...props}>
      <textarea
        id={props.id}
        name={props.id}
        rows={3}
        defaultValue={props.defaultValue ?? ""}
        maxLength={props.maxLength}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy(props.id, props.hint, props.error)}
        className={inputClass}
      />
    </Wrapper>
  );
}

export function SubmitButton(props: { children: ReactNode; danger?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`rounded px-4 py-2 font-medium text-white focus:outline-2 focus:outline-offset-2 focus:outline-blue-700 disabled:opacity-60 ${props.danger ? "bg-red-800" : "bg-zinc-900"}`}
    >
      {pending ? "Saving…" : props.children}
    </button>
  );
}

/** Form-level error, announced to screen readers. Always rendered. */
export function FormError({ state }: { state: FormState }) {
  const hasFieldErrors = state.errors && Object.keys(state.errors).length > 0;
  return (
    <div role="status" aria-live="polite" className="min-h-6">
      {state.message ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          {state.message}
        </p>
      ) : hasFieldErrors ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          Please fix the highlighted fields.
        </p>
      ) : null}
    </div>
  );
}

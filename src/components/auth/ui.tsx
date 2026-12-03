"use client";

import type { ReactNode } from "react";

export function TextField(props: {
  id: string;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const { id, label, type = "text", error, hint } = props;
  const describedBy =
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        autoComplete={props.autoComplete}
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="rounded border border-zinc-400 px-3 py-2 text-base focus:outline-2 focus:outline-offset-2 focus:outline-blue-700 aria-[invalid=true]:border-red-700"
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-zinc-600">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function SubmitButton(props: { pending: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={props.pending}
      className="rounded bg-zinc-900 px-4 py-2 font-medium text-white focus:outline-2 focus:outline-offset-2 focus:outline-blue-700 disabled:opacity-60"
    >
      {props.pending ? "Please wait…" : props.children}
    </button>
  );
}

/** Live region for form-level errors/info. Always rendered so screen readers announce changes. */
export function FormMessage(props: { error?: string | null; info?: string | null }) {
  return (
    <div role="status" aria-live="polite" className="min-h-6">
      {props.error ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          {props.error}
        </p>
      ) : null}
      {props.info ? <p className="text-sm text-green-800">{props.info}</p> : null}
    </div>
  );
}

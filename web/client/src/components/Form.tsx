import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { askNotifyPermission, useJobs } from "../context/JobsContext.tsx";
import { getLang } from "../lib/i18n.js";
import { api } from "../lib/api.ts";
import type { ReactNode } from "react";
import type { Job } from "../lib/types.ts";

export function Field({ label, hint, children }: { label?: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** Pill-style radio group. */
export function Segmented({ name, options, value, onChange, label }: { name?: string; options: Record<string, ReactNode>; value?: string; onChange: (value: string) => void; label?: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {Object.entries(options).map(([v, text]) => (
        <label key={v}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
          <span>{text}</span>
        </label>
      ))}
    </div>
  );
}

/** Submit button row with the expected duration next to it. */
export function SubmitRow({ busy, label, eta }: { busy?: boolean; label?: ReactNode; eta?: ReactNode }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-[18px] gap-y-3.5">
      <button className="btn primary big" type="submit" disabled={busy}>
        {busy ? "Đang gửi…" : label}
        <span aria-hidden="true">→</span>
      </button>
      {eta && <span className="text-[14px] text-(--muted)">Mất khoảng {eta}</span>}
    </div>
  );
}

/** Submit a job, then open its detail page. Returns [submit, busy, error]. */
export function useSubmitJob(type: string): [(input: Record<string, any>) => Promise<void>, boolean, string] {
  const navigate = useNavigate();
  const { track } = useJobs();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(input: Record<string, any>) {
    setBusy(true);
    setError("");
    try {
      askNotifyPermission(); // inside the click: browsers block the prompt otherwise
      const { job } = await api<{ job: Job }>("/jobs", { method: "POST", body: { type, input: { ...input, uiLang: getLang() } } });
      track(job);
      navigate(`/aisocialmedia/runs/${job.id}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return [submit, busy, error];
}

/** What a form setter gets: an input's change event, or the value itself (from Segmented and chip groups). */
export type FieldInput = string | number | { target: { value: string } };
export const valueOf = (e: FieldInput) => (typeof e === "object" ? e.target.value : e);

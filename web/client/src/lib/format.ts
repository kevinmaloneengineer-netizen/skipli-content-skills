import { getLang } from "./i18n.js";

// Dates follow the shell's language and the restaurant's time zone (VIRRAL spec §4): "Thu, Dec 10 · 3:00 PM",
// "2 days ago". Never hand-formatted dd/mm. Inside Virral the shell sets <html data-tz>; on its own,
// Content uses the zone saved in Settings, else the browser's.
const ZONE_KEY = "virral:tz";

export const locale = () => (getLang() === "en" ? "en-US" : "vi-VN");

export function getZone() {
  const fromShell = document.documentElement.dataset.tz;
  if (fromShell) return fromShell;
  try {
    const saved = localStorage.getItem(ZONE_KEY);
    if (saved) return saved;
  } catch {
    /* storage blocked */
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function setZone(zone: string) {
  try {
    if (zone) localStorage.setItem(ZONE_KEY, zone);
    else localStorage.removeItem(ZONE_KEY);
  } catch {
    /* storage blocked: the choice lasts until reload */
  }
}

const fmt = (iso: string | number | Date, opts: Intl.DateTimeFormatOptions | undefined) => new Intl.DateTimeFormat(locale(), { timeZone: getZone(), ...opts }).format(new Date(iso));

/** "Thu, Dec 10 · 3:00 PM" */
export const dateTime = (iso: any) => `${fmt(iso, { weekday: "short", month: "short", day: "numeric" })} · ${fmt(iso, { hour: "numeric", minute: "2-digit" })}`;
/** "Dec 10" (adds the year when it isn't this year) */
export function dateShort(iso: string | number | Date) {
  const sameYear = new Date(iso).getFullYear() === new Date().getFullYear();
  return fmt(iso, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}
/** "Thursday, Dec 10" (a day heading in lists) */
export const weekdayDate = (iso: string) => fmt(iso, { weekday: "long", month: "short", day: "numeric" });
/** "3:00 PM" */
export const timeOnly = (iso: any) => fmt(iso, { hour: "numeric", minute: "2-digit" });

/** "just now", "5 minutes ago", "2 days ago"; older than a week: the date. */
export function ago(iso: string | number | Date) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "vừa xong";
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
  if (s < 7 * 86400) return rtf.format(-Math.floor(s / 86400), "day");
  return dateShort(iso);
}

export const num = (n: any) => Number(n ?? 0).toLocaleString(locale());

export function duration(fromIso: string | number | Date, toIso?: string | number | Date | null) {
  const s = Math.max(0, Math.round(((toIso ? new Date(toIso).getTime() : Date.now()) - new Date(fromIso).getTime()) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

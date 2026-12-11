// Local-time date helpers for the posting calendar (weeks start on Monday, labels in the interface language).
import { getLang } from "./i18n.js";

const EN = getLang() === "en";
export const WEEKDAY_SHORT = EN ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
export const WEEKDAY_LONG = EN ? ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] : ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

const pad = (n: any) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const fromYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
export const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
/** ISO instant for a local day + "HH:MM". */
export const at = (day: Date, time: string) => {
  const [h, m] = time.split(":").map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).toISOString();
};
export const sameDay = (a: Date, b: Date) => ymd(a) === ymd(b);
export const dayLabel = (d: Date) => (EN ? `${WEEKDAY_LONG[d.getDay()]}, ${d.getMonth() + 1}/${d.getDate()}` : `${WEEKDAY_LONG[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}`);
/** Next Monday (or today if it is Monday): default start of an AI plan. */
export const nextMonday = (from = new Date()) => (from.getDay() === 1 ? from : addDays(startOfWeek(from), 7));
/** Times Vietnamese audiences are usually online; shown as quick picks. */
export const GOOD_TIMES = ["07:30", "11:30", "12:30", "19:30", "20:30", "21:30"];

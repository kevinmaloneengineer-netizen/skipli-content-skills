/** Join class names, skipping false, null and undefined (a tiny clsx for Tailwind class lists). */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

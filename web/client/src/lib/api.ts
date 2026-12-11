type ApiOptions = { method?: string; body?: unknown };

/**
 * JSON call to the Content API (/api…). `T` is the response shape; it defaults to `any` for the many
 * tool endpoints whose replies are not typed yet.
 */
export async function api<T = any>(path: string, { method = "GET", body }: ApiOptions = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  // Session expired or password changed: AuthGate shows the login page again.
  if (res.status === 401 && data.auth) window.dispatchEvent(new Event("auth-required"));
  // Out of credits: the layout offers the top-up page.
  if (res.status === 402) window.dispatchEvent(new CustomEvent("need-credits", { detail: data.error }));
  if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`);
  return data as T;
}

async function upload<T>(url: string, file: File, fallbackType: string): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type || fallbackType }, body: file });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.auth) window.dispatchEvent(new Event("auth-required"));
  if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`);
  return data as T;
}

/** A long video for the Cắt Reels tool: the raw file goes up as it is (the server checks size and length). */
export function uploadVideo<T = any>(file: File): Promise<T> {
  return upload<T>("/api/uploads/video", file, "video/mp4");
}

/** The viewer's own audio as an MP3: purpose "voice" (at most 90 seconds) or "music" (any length, first minute kept). */
export function uploadAudio<T = any>(file: File, purpose: "voice" | "music" = "voice"): Promise<T> {
  return upload<T>(`/api/uploads/audio?purpose=${purpose}`, file, "application/octet-stream");
}

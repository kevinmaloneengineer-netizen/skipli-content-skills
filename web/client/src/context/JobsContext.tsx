import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.ts";
import { ACTIVE, STATUS } from "../lib/constants.js";
import { useToast } from "./ToastContext.tsx";
import { useAuth } from "../components/AuthGate.tsx";
import type { Job, Notice, WithChildren } from "../lib/types.ts";

export interface JobsValue {
  jobs: Job[];
  loaded: boolean;
  refresh: () => Promise<void>;
  track: (job: Pick<Job, "id" | "status">) => void;
  notices: Notice[];
  markRead: () => void;
  clearNotices: () => void;
  /** Credits left on a metered account; null = not metered. */
  credits: number | null;
}

const JobsContext = createContext<JobsValue | null>(null);

/** System notification when a job ends while the tab is in the background (permission asked on the first run). */
function notifyBrowser(job: Job) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted" || !document.hidden) return;
  try {
    const n = new Notification(job.status === "done" ? "Kết quả đã xong ✅" : `${STATUS[job.status]}`, { body: job.title, icon: "/assistant/happy.png", tag: job.id });
    n.onclick = () => {
      window.focus();
      window.location.assign(`/aisocialmedia/runs/${job.id}`);
      n.close();
    };
  } catch {
    // some mobile browsers only allow notifications from a service worker
  }
}

/** Ask once, right after the user starts a job (browsers require a user action). */
export function askNotifyPermission() {
  if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => {});
}

/**
 * Polls the job list (newest 200, without results) and shares it app-wide.
 * Fast polling only while something is queued/running. Announces jobs that
 * finish while the app is open.
 */
export function JobsProvider({ children }: WithChildren) {
  const toast = useToast();
  const { user, guest } = useAuth();
  const noticeKey = user ? `notices:${user.id}` : "notices"; // one bell per account on a shared browser
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [credits, setCredits] = useState<number | null>(null); // customers on credits (SIGNUP=1); null = not metered
  // Jobs that finished while the app was open, newest first; shown by the bell.
  const [notices, setNotices] = useState<Notice[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(noticeKey) ?? "[]");
    } catch {
      return [];
    }
  });
  const known = useRef(new Map<string, Job["status"]>()); // id -> last seen status
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const refresh = useCallback(async () => {
    clearTimeout(timer.current);
    let list: Job[] | null = null;
    try {
      const data = await api<{ jobs: Job[]; credits?: number | null }>("/jobs?limit=200");
      list = data.jobs;
      setCredits(data.credits ?? null);
      const first = known.current.size === 0;
      for (const j of list) {
        const prev = known.current.get(j.id);
        if (!first && prev && ACTIVE.has(prev) && !ACTIVE.has(j.status)) {
          toast(`${STATUS[j.status]}: ${j.title}`, { kind: j.status === "failed" ? "error" : "info", to: `/aisocialmedia/runs/${j.id}` });
          notifyBrowser(j);
          setNotices((n) => [{ id: j.id, type: j.type, title: j.title, status: j.status, at: new Date().toISOString(), read: false }, ...n.filter((x) => x.id !== j.id)].slice(0, 20));
        }
        known.current.set(j.id, j.status);
      }
      setJobs(list);
      setLoaded(true);
    } catch {
      /* transient; retry on the next tick */
    }
    const active = list?.some((j) => ACTIVE.has(j.status));
    // A hidden tab still announces finished jobs (browser notification), just less eagerly.
    const hidden = typeof document !== "undefined" && document.hidden;
    timer.current = setTimeout(refresh, active ? (hidden ? 10000 : 2500) : hidden ? 60000 : 15000);
  }, [toast]);

  useEffect(() => {
    try {
      localStorage.setItem(noticeKey, JSON.stringify(notices));
    } catch {
      /* private mode: notices just won't survive a reload */
    }
  }, [notices, noticeKey]);

  const markRead = useCallback(() => setNotices((n) => n.map((x) => ({ ...x, read: true }))), []);
  const clearNotices = useCallback(() => setNotices([]), []);

  // A guest (login required, not signed in) has no jobs: nothing to ask the server.
  useEffect(() => {
    if (guest) {
      clearTimeout(timer.current);
      setJobs([]);
      setCredits(null);
      return undefined;
    }
    refresh();
    // Back on the tab: catch up at once instead of waiting out the slow hidden-tab timer.
    const onShow = () => !document.hidden && refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [refresh, guest]);

  /** Register a job the user just created so its completion is announced, then poll now. */
  const track = useCallback(
    (job: Pick<Job, "id" | "status">) => {
      known.current.set(job.id, job.status);
      refresh();
    },
    [refresh],
  );

  return <JobsContext.Provider value={{ jobs, loaded, refresh, track, notices, markRead, clearNotices, credits }}>{children}</JobsContext.Provider>;
}

export function useJobs(): JobsValue {
  const value = useContext(JobsContext);
  if (!value) throw new Error("useJobs outside JobsProvider");
  return value;
}

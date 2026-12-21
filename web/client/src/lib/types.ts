/**
 * Shapes of what the Content API sends to the client (server/app.mjs, server/accounts.mjs).
 * Runs carry many tool-specific detail fields (video, images, compare…); those stay loosely typed
 * through the index signature until each result view gets its own type.
 */

export type JobStatus = "queued" | "running" | "review" | "done" | "failed" | "canceled";

export interface Job {
  id: string;
  type: string;
  title: string;
  status: JobStatus;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  userId?: string | null;
  input: Record<string, any>;
  result?: string;
  error?: string | null;
  queuePosition?: number | null;
  thumb?: string | null;
  credits?: number;
  sample?: boolean;
  /** Tool-specific detail fields (video, images, photos, compare, watch, steps…). */
  [detail: string]: any;
}

export interface FbPage {
  id: string;
  name: string;
  picture?: string | null;
}

export interface User {
  id: string;
  email: string | null;
  contact: string;
  name: string;
  role: "admin" | "customer" | string;
  dailyLimit: number | null;
  credits: number | null;
  verified: boolean;
  disabled: boolean;
  disabledReason: string | null;
  mfa: { backupLeft: number } | null;
  fbPages: FbPage[];
  phoneVerified: boolean;
  leadDone: boolean;
  restaurant: string;
  /** Invited by email onto an owner's team: AI tools use the owner's credits; no top-ups. */
  team: { role: "manager" | "staff" } | null;
  createdAt: string;
}

export interface Notice {
  id: string;
  type: string;
  title: string;
  status: JobStatus;
  at: string;
  read: boolean;
}

export type ToastKind = "info" | "error";
export type Toast = (message: string, options?: { kind?: ToastKind; to?: string }) => void;

/** Children-only component props. */
export interface WithChildren {
  children?: import("react").ReactNode;
}

// VirralModule (VIRRAL-DASHBOARD-SPEC §6). Content is plain JS; this file documents the shape for the shell.
import type { LucideIcon } from "lucide-react";
import type { FC } from "react";

export interface VirralNotification { id: string; app: string; title: string; status: string; at: string; to: string }
export interface AssistantTool { name: string; description: string; parameters: Record<string, unknown>; run: (args: any) => Promise<unknown> }
export interface VirralModule {
  id: "social" | "content" | "website";
  name: string;
  icon: LucideIcon;
  basePath: string;
  nav: { label: string; to: string; icon: LucideIcon; badge?: () => Promise<number> }[];
  create: { label: string; to: string; icon: LucideIcon }[];
  overviewWidgets: { id: string; size: "sm" | "md" | "lg"; Component: FC }[];
  search?: (q: string) => Promise<{ title: string; subtitle?: string; to: string }[]>;
  notifications?: () => Promise<VirralNotification[]>;
  assistantTools?: AssistantTool[];
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useJobs } from "../context/JobsContext.tsx";
import { api } from "../lib/api.ts";
import { SKILLS, skillByType, STATUS } from "../lib/constants.js";
import { ago } from "../lib/format.ts";
import { FLOWS } from "../lib/workflows.js";
import { ToolIcon } from "../lib/toolIcons.tsx";
import { translate } from "../lib/i18n.js";
import { Bookmark, Clock, Library, Moon, Search, Zap } from "lucide-react";
import type { LucideIcon } from "lucide-react";

/** Lowercase, no Vietnamese accents: "Viết" matches "viet". */
export const fold = (s: string) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase();
/** English for one piece of text: a joined line ("Done · 3 min ago") isn't in the dictionary as a whole. */
const tr = (s?: string) => (s ? translate(s)?.trim() || s : "");

/** Cmd/Ctrl+K: jump to a tool, a flow, a past run or a saved post. */
/** One row of the ⌘K palette: a page to open (to) or an action (run). */
interface PaletteItem {
  group: string;
  key: string;
  label: string;
  /** One muted line under the label. */
  desc?: string;
  hint?: string;
  /** A tool's id for its own icon, or a plain icon. */
  toolId?: string;
  icon?: LucideIcon;
  to?: string;
  run?: () => void;
  tone?: string;
  words: string;
}

export default function CommandPalette({ open, onClose, onToggleTheme }: { open?: any; onClose: (...args: any[]) => any; onToggleTheme: (...args: any[]) => any; }) {
  const navigate = useNavigate();
  const { jobs } = useJobs();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [saved, setSaved] = useState<any[]>([]);
  const input = useRef<any>(null);
  const list = useRef<any>(null);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setActive(0);
    requestAnimationFrame(() => input.current?.focus());
    api("/library?kind=saved").then(({ items }) => setSaved(items), () => setSaved([]));
  }, [open]);

  const items = useMemo((): PaletteItem[] => {
    const terms = fold(q).split(/\s+/).filter(Boolean);
    const all: PaletteItem[] = [
      ...jobs.slice(0, terms.length ? 30 : 4).map((j) => {
        const skill = skillByType(j.type);
        return { group: "Recent results", key: `j-${j.id}`, label: j.title, hint: `${tr(STATUS[j.status])} · ${tr(ago(j.createdAt))}`, tone: skill?.tone, toolId: skill?.id, to: `/aisocialmedia/runs/${j.id}`, words: "" };
      }),
      ...SKILLS.map((s) => ({ group: "Tools", key: `s-${s.id}`, label: s.title, desc: s.pitch, hint: s.status === "soon" ? "Coming soon" : tr(s.eta), tone: s.tone, toolId: s.id, to: s.path, words: `${s.short} ${s.pitch}` })),
      ...FLOWS.map((f) => ({ group: "Quick start", key: `f-${f.id}`, label: f.title, desc: f.hint, icon: Zap, to: f.to, words: f.hint })),
      ...(terms.length ? saved.slice(0, 30) : []).map((x) => ({ group: "Saved posts", key: `l-${x.id}`, label: x.title, desc: (x.tags ?? []).join(", "), icon: Bookmark, to: `/aisocialmedia/library?kind=saved&q=${encodeURIComponent(x.title)}`, words: x.body?.slice(0, 300) })),
      { group: "Settings", key: "theme", label: "Switch light / dark mode", icon: Moon, run: onToggleTheme, words: "giao dien sang toi dark light theme" },
      { group: "Settings", key: "history", label: "Open History", icon: Clock, to: "/aisocialmedia/history", words: "history lich su" },
      { group: "Settings", key: "library", label: "Open Library", icon: Library, to: "/aisocialmedia/library", words: "library thu vien mau" },
    ];
    // The list shows English (swapped in on screen), so a search matches the English words as well as the source.
    const en = (s?: string) => (s ? translate(s) ?? "" : "");
    return all.filter((it) => {
      if (!terms.length) return true;
      const words = fold(`${it.label} ${it.words} ${en(it.label)} ${en(it.desc)}`);
      return terms.every((t) => words.includes(t));
    }).slice(0, 40);
  }, [q, jobs, saved, onToggleTheme]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  function pick(it: PaletteItem) {
    onClose();
    if (it.run) it.run();
    else if (it.to) navigate(it.to);
  }

  function onKey(e: { key: string; preventDefault: () => void; }) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && items[active]) {
      e.preventDefault();
      pick(items[active]);
    } else if (e.key === "Escape") {
      onClose();
    }
  }

  let lastGroup = "";
  return (
    <div className="cmdk-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Quick search">
        <div className="cmdk-search">
          <Search size={18} aria-hidden="true" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search tools, past results and saved posts" aria-label="Quick search" role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-activedescendant={items[active]?.key} />
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk-list" id="cmdk-list" role="listbox" ref={list}>
          {items.length === 0 && <div className="cmdk-empty">No results for “{q}”.</div>}
          {items.map((it, i) => {
            const head = it.group !== lastGroup;
            lastGroup = it.group;
            const Icon = it.icon;
            return (
              <div key={it.key}>
                {head && <div className="cmdk-group">{it.group}</div>}
                <button type="button" id={it.key} role="option" aria-selected={i === active} data-active={i === active} className="cmdk-item" data-tone={it.tone} onMouseMove={() => setActive(i)} onClick={() => pick(it)}>
                  <span className="cmdk-icon" aria-hidden="true">{Icon ? <Icon size={16} /> : <ToolIcon id={it.toolId} size={16} />}</span>
                  <span className="cmdk-text">
                    <span className="cmdk-label">{it.label}</span>
                    {it.desc && <span className="cmdk-desc">{it.desc}</span>}
                  </span>
                  {it.hint && <small>{it.hint}</small>}
                  <i aria-hidden="true">↵</i>
                </button>
              </div>
            );
          })}
        </div>
        <div className="cmdk-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> to move</span>
          <span><kbd>↵</kbd> to open</span>
          <span><kbd>⌘</kbd><kbd>K</kbd> anytime</span>
        </div>
      </div>
    </div>
  );
}

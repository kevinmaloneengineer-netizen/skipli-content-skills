import { getLang } from "../lib/i18n.js";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useJobs } from "../context/JobsContext.tsx";
import { api } from "../lib/api.ts";
import { STATUS } from "../lib/constants.js";
import Markdown from "./Markdown.tsx";
import { Sparkles, X } from "lucide-react";

const KEY = "assistant-chat";
const HELLO = { role: "assistant", content: "Chào bạn! Mình là **Trợ lý Skipli**. Hỏi mình cách dùng công cụ nào, xin ý tưởng content, hoặc nhờ mình chạy giúp, ví dụ *\"quét kênh facebook.com/tenkenh\"*." };

function suggestions(path: string) {
  if (path.startsWith("/aisocialmedia/runs/")) return ["Tóm tắt kết quả này giúp mình", "Mình nên làm gì tiếp theo?", "Viết 3 bài từ kết quả này"];
  if (path === "/fb" || path === "/fanpage") return ["Công cụ này chạy thế nào?", "Quét kênh nào thì có ích?"];
  return ["Web này làm được những gì?", "Gợi ý content tuần này cho quán lẩu", "Viết 3 bài Facebook cho quán cà phê"];
}

function ActionCard({ action, onRun }: { action?: any; onRun: (...args: any[]) => any; }) {
  const { jobs } = useJobs();
  const navigate = useNavigate();
  const job = action.jobId ? jobs.find((j) => j.id === action.jobId) : null;
  const fields = Object.entries(action.input ?? {}).filter(([, v]) => v !== "" && v !== null && v !== undefined && !(Array.isArray(v) && !v.length));
  return (
    <div className="ai-action" data-tone={action.tone}>
      <div className="ai-action-head">
        <span className="ai-action-dot" />
        <b>{action.skill}</b>
      </div>
      {action.title && <div className="ai-action-title">{action.title}</div>}
      <dl>
        {fields.slice(0, 6).map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{Array.isArray(v) ? v.join(", ") : String(v)}</dd></div>
        ))}
      </dl>
      {action.error && <p className="ai-action-err">{action.error}</p>}
      {action.jobId ? (
        <Link className="btn small primary" to={`/aisocialmedia/runs/${action.jobId}`}>{job ? `${STATUS[job.status]} · Xem kết quả →` : "Xem kết quả →"}</Link>
      ) : (
        <div className="ai-action-btns">
          {action.valid && <button type="button" className="btn small primary" disabled={action.busy} onClick={onRun}>{action.busy ? "Đang tạo…" : "Chạy"}</button>}
          <button type="button" className="btn small" onClick={() => navigate(action.path)}>Mở công cụ</button>
        </div>
      )}
    </div>
  );
}

export default function ChatWidget() {
  const { pathname } = useLocation();
  const { track } = useJobs();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "null") ?? [HELLO];
    } catch {
      return [HELLO];
    }
  });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<any>(null);
  const input = useRef<any>(null);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(msgs.slice(-40)));
    } catch {
      /* storage blocked */
    }
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  async function send(q?: string) {
    const content = (q ?? text).trim();
    if (!content || busy) return;
    setText("");
    const next = [...msgs, { role: "user", content }];
    setMsgs(next);
    setBusy(true);
    try {
      const history = next.filter((m) => m !== HELLO).map(({ role, content: c }) => ({ role, content: c }));
      const res = await api("/chat", { method: "POST", body: { messages: history, path: pathname, lang: getLang() } });
      setMsgs((m: any) => [...m, { role: "assistant", content: res.text || "…", action: res.action }]);
    } catch (e: any) {
      setMsgs((m: any) => [...m, { role: "assistant", content: e.message, error: true }]);
    } finally {
      setBusy(false);
    }
  }

  async function run(i: string | number) {
    const a = msgs[i].action;
    setMsgs((m: any) => m.map((x: any, k: any) => (k === i ? { ...x, action: { ...a, busy: true } } : x)));
    try {
      const { job } = await api("/jobs", { method: "POST", body: { type: a.type, input: a.input } });
      track(job);
      setMsgs((m: any) => m.map((x: any, k: any) => (k === i ? { ...x, action: { ...a, busy: false, jobId: job.id } } : x)));
    } catch (e: any) {
      setMsgs((m: any) => m.map((x: any, k: any) => (k === i ? { ...x, action: { ...a, busy: false, valid: false, error: e.message } } : x)));
    }
  }

  return (
    <>
      {/* Virral shell (§2): one plain "Ask Skipli" launcher, no mascot or nudges. */}
      <button type="button" className={open ? "vx-ask open" : "vx-ask"} onClick={() => setOpen((v) => !v)} aria-label={open ? "Đóng trợ lý" : "Hỏi Skipli"} aria-expanded={open}>
        {open ? <X size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
        <span>{open ? "Đóng" : "Hỏi Skipli"}</span>
      </button>
      {open && (
        <section className="ai-panel" role="dialog" aria-label="Hỏi Skipli">
          <header className="ai-head">
            <span className="ai-avatar"><Sparkles size={18} aria-hidden="true" /></span>
            <span className="ai-head-text">
              <b>Hỏi Skipli</b>
              <small>{busy ? "Đang suy nghĩ…" : "Hỏi về sản phẩm hoặc nhờ chạy công cụ"}</small>
            </span>
            <button type="button" className="ai-new" onClick={() => setMsgs([HELLO])} title="Cuộc trò chuyện mới">Mới</button>
            <button type="button" className="ai-close" onClick={() => setOpen(false)} aria-label="Đóng trợ lý">×</button>
          </header>
          <div className="ai-list" ref={list}>
            {msgs.map((m: any, i: any) => (
              <div key={i} className={`ai-msg ${m.role}${m.error ? " error" : ""}`}>
                {m.role === "assistant" ? <Markdown className="md ai-md">{m.content}</Markdown> : <p>{m.content}</p>}
                {m.action && <ActionCard action={m.action} onRun={() => run(i)} />}
              </div>
            ))}
            {busy && (
              <div className="ai-msg assistant ai-thinking"><span className="ai-typing"><i /><i /><i /></span></div>
            )}
          </div>
          {msgs.length <= 2 && !busy && (
            <div className="ai-suggest">
              {suggestions(pathname).map((s) => <button key={s} type="button" onClick={() => send(s)}>{s}</button>)}
            </div>
          )}
          <form className="ai-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <textarea ref={input} rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} placeholder="Hỏi hoặc nhờ trợ lý…" aria-label="Tin nhắn" />
            <button type="submit" className="ai-send" disabled={busy || !text.trim()} aria-label="Gửi">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>
            </button>
          </form>
        </section>
      )}
    </>
  );
}

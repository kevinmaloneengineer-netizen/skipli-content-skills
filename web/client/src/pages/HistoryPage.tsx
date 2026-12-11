import type { Job } from "../lib/types.ts";
import { useState } from "react";
import { api } from "../lib/api.ts";
import { Link, useSearchParams } from "react-router-dom";
import { Segmented } from "../components/Form.tsx";
import { StatusBadge } from "../components/JobBits.tsx";
import { ToolArt } from "../lib/toolIcons.tsx";
import { useJobs } from "../context/JobsContext.tsx";
import { useToast } from "../context/ToastContext.tsx";
import ConfirmDialog from "../components/ConfirmDialog.tsx";
import { ACTIVE, SKILLS, skillByType } from "../lib/constants.js";
import { duration, timeOnly, weekdayDate } from "../lib/format.ts";
import PageHeader from "../components/PageHeader.tsx";
import { CONTENT } from "../lib/routes.js";
import { businessOf } from "../lib/handoff.ts";

/** A picture the run made (photo fix, AI image, video still), for the row thumbnail (the list sends it as `thumb`). */
const thumbOf = (j: Job) => j.thumb ?? j.photos?.items?.[0]?.file ?? j.images?.items?.[0]?.file ?? j.video?.shots?.find((s: any) => s.image)?.image ?? j.slides?.find((s: any) => s.image)?.image ?? null;
/** The restaurant a run was about, tidied for grouping ("Phở Cali " and "phở cali" are one). */
const shopOf = (j: Job | null) => businessOf(j).trim().replace(/\s+/g, " ").slice(0, 60);
const shopKey = (name: string) => name.toLowerCase();

// Jobs the weekly watch records ("watch": new reels, "rating-watch": a place's stars), counted under their skill.
const WATCH_TYPES = new Set(["watch", "rating-watch"]);
const ofSkill = (j: Job, type: string | undefined) => j.type === type || (type === "fb-reels" && j.type === "watch") || (type === "maps" && j.type === "rating-watch");

const DAY = 86_400_000;
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const secondsOf = (j: Job) => (j.startedAt && j.finishedAt ? Math.max(0, (Date.parse(j.finishedAt) - Date.parse(j.startedAt)) / 1000) : 0);

function dayTitle(ts: number, today: number) {
  const diff = Math.round((today - ts) / DAY);
  if (diff === 0) return "Hôm nay";
  if (diff === 1) return "Hôm qua";
  return weekdayDate(new Date(ts).toISOString());
}

function HistoryRow({ job }: { job: Job; }) {
  const { refresh } = useJobs();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const skill = skillByType(job.type);
  const time = timeOnly(job.createdAt);
  const secs = secondsOf(job);
  // The server refuses to delete a run that is still going; watch rows belong to the watchlist.
  const deletable = !WATCH_TYPES.has(job.type) && !["queued", "running"].includes(job.status);
  async function remove() {
    setBusy(true);
    try {
      await api(`/jobs/${job.id}`, { method: "DELETE" });
      refresh?.();
    } catch (e: any) {
      toast(e.message, { kind: "error" });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
    <div className={deletable ? "hist-row has-del" : "hist-row"} data-tone={skill?.tone} data-status={job.status}>
      <Link className="hist-open" to={`/content/runs/${job.id}`}>
        {thumbOf(job) ? (
          <span className="hist-thumb is-photo" aria-hidden="true"><img src={`/media/images/${thumbOf(job)}`} alt="" loading="lazy" /></span>
        ) : (
          <ToolArt id={skill?.id} size="hist" />
        )}
        <span className="hist-row-main">
          <span className="hist-row-skill">{WATCH_TYPES.has(job.type) ? "Theo dõi đối thủ" : skill?.short}{shopOf(job) && <em className="hist-row-shop">{shopOf(job)}</em>}</span>
          <span className="hist-row-title">{job.title}</span>
          {job.status === "failed" && job.error && <span className="hist-row-err">{job.error.slice(0, 120)}</span>}
        </span>
        <span className="hist-row-side">
          <StatusBadge status={job.status} />
          <small>{time}{secs ? ` · ${duration(job.startedAt ?? job.createdAt, job.finishedAt)}` : ""}</small>
        </span>
        <i className="hist-go" aria-hidden="true">→</i>
      </Link>
      {deletable && (
        <button type="button" className="hist-del" onClick={() => setAsking(true)} disabled={busy} aria-label="Xoá lần chạy này" title="Xoá lần chạy này">{busy ? "…" : "×"}</button>
      )}
    </div>
    {asking && (
      <ConfirmDialog
        title="Xoá lần chạy này?"
        body="Video đã dựng (nếu có) cũng sẽ bị xoá."
        okLabel="Xoá"
        onOk={remove}
        onClose={() => setAsking(false)}
      />
    )}
    </>
  );
}

const STATUS_FILTERS = { "": "Tất cả", done: "Hoàn tất", active: "Đang chạy", failed: "Lỗi" };

export default function HistoryPage() {
  const { jobs, loaded } = useJobs();
  const [params, setParams] = useSearchParams();
  const type = params.get("type") ?? "";
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [shop, setShop] = useState("");
  const setType = (v: string | undefined) => setParams(v ? { type: v } : {});

  const used = SKILLS.filter((s) => s.type && jobs.some((j) => ofSkill(j, s.type)));
  // Restaurants named in the runs (the business / name / place typed in each form), most used first.
  const shops = Object.values(
    jobs.reduce((acc, j) => {
      const name = shopOf(j);
      if (name) (acc[shopKey(name)] ??= { key: shopKey(name), name, n: 0 }).n++;
      return acc;
    }, {} as Record<string, { key: string; name: string; n: number }>),
  ).sort((a, b) => b.n - a.n);
  const q = query.trim().toLowerCase();
  const list = jobs.filter(
    (j) =>
      (!type || ofSkill(j, type)) &&
      (!status || (status === "active" ? ACTIVE.has(j.status) : status === "failed" ? j.status === "failed" || j.status === "canceled" : j.status === status)) &&
      (!shop || shopKey(shopOf(j)) === shop) &&
      (!q || j.title.toLowerCase().includes(q)),
  );
  const today = dayStart(new Date());
  const groups: { d: number; jobs: Job[] }[] = [];
  for (const j of list) {
    const d = dayStart(new Date(j.createdAt));
    if (groups.at(-1)?.d !== d) groups.push({ d, jobs: [] });
    groups.at(-1)!.jobs.push(j);
  }

  return (
    <div className="hist">
      <PageHeader crumbs={[{ to: CONTENT, label: "Content" }, { label: "Lịch sử" }]} title="Lịch sử" description="Mọi kết quả AI đã làm cho bạn. Bấm vào để xem, chạy lại hoặc biến thành bài đăng." />
      <div className="hist-layout">
        <div className="hist-main">
          <div className="hist-tools">
            <label className="hist-search">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm theo tên quán, chủ đề, link…" aria-label="Tìm trong lịch sử" />
            </label>
            {shops.length > 0 && (
              <select className="hist-shop" value={shop} onChange={(e) => setShop(e.target.value)} aria-label="Lọc theo quán">
                <option value="">Mọi quán</option>
                {shops.map((x) => <option key={x.key} value={x.key}>{x.name} ({x.n})</option>)}
              </select>
            )}
            <Segmented name="status" label="Lọc theo trạng thái" options={STATUS_FILTERS} value={status} onChange={setStatus} />
          </div>
          <div className="hist-chips" role="group" aria-label="Lọc theo công cụ">
            <button type="button" className={!type ? "on" : undefined} onClick={() => setType("")}>Tất cả <small>{jobs.length}</small></button>
            {used.map((s) => (
              <button key={s.type} type="button" data-tone={s.tone} className={type === s.type ? "on" : undefined} onClick={() => setType(type === s.type ? "" : s.type)}>
                <i aria-hidden="true" />{s.short} <small>{jobs.filter((j) => ofSkill(j, s.type)).length}</small>
              </button>
            ))}
          </div>

          {loaded && list.length === 0 && (
            <div className="hist-empty">
              <b>{jobs.length ? "Không có lần chạy nào khớp bộ lọc" : "Chưa có lần chạy nào"}</b>
              <span>{jobs.length ? "Thử bỏ bớt bộ lọc hoặc đổi từ khoá." : "Chọn một công cụ ở trang chủ để bắt đầu."}</span>
              {jobs.length > 0 ? <button type="button" className="btn small" onClick={() => { setStatus(""); setQuery(""); setShop(""); setType(""); }}>Xoá bộ lọc</button> : <Link className="btn primary small" to="/">Xem các công cụ</Link>}
            </div>
          )}
          {groups.map((g) => (
            <section key={g.d} id={`day-${g.d}`} className="hist-day">
              <h2><span>{dayTitle(g.d, today)}</span><small>{g.jobs.length} lần chạy</small></h2>
              <div className="hist-rows">
                {g.jobs.map((j: any) => <HistoryRow key={j.id} job={j} />)}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

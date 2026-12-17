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
import { cx } from "../lib/cx.ts";
// History list (Tailwind). Colours come from the page's CSS variables (--surface, --line, --tone, …), as before.
const ROW =
  "relative grid items-center gap-4 border border-(--line) bg-(--surface) py-2.5 pr-4 pl-2.5 text-(--ink) shadow-none [border-radius:0] [transition:border-color_.15s,transform_.15s,box-shadow_.15s] hover:border-[color-mix(in_srgb,var(--tone)_45%,var(--line))] hover:[transform:translateY(-1px)] before:absolute before:top-[18px] before:bottom-[18px] before:-left-px before:w-[3px] before:rounded-[0_3px_3px_0] before:bg-(--tone) before:opacity-0 before:[transition:opacity_.15s] before:content-[''] hover:before:opacity-100 [&:hover_[data-go]]:text-(--tone) [&:hover_[data-go]]:[transform:translateX(3px)] [&[data-status=canceled]_.vx-art]:opacity-75 [&[data-status=canceled]_.vx-art]:[filter:grayscale(.7)] [&[data-status=canceled]_[data-thumb]]:opacity-75 [&[data-status=canceled]_[data-thumb]]:[filter:grayscale(.7)] [&[data-status=failed]_.vx-art]:opacity-75 [&[data-status=failed]_.vx-art]:[filter:grayscale(.7)] [&[data-status=failed]_[data-thumb]]:opacity-75 [&[data-status=failed]_[data-thumb]]:[filter:grayscale(.7)] small:gap-x-3 small:gap-y-1 small:[&_.vx-art]:self-start small:[&_.vx-art]:[grid-row:1/span_2]";
const ROW_COLS = "grid-cols-[80px_minmax(0,1fr)_auto_18px] small:grid-cols-[64px_minmax(0,1fr)]";
const ROW_COLS_DEL = "grid-cols-[80px_minmax(0,1fr)_auto_18px_34px] small:grid-cols-[64px_minmax(0,1fr)_36px]";
const CHIP = "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-[13px] py-[7px] [font:600_13.5px/1.55_var(--font-sans)] [transition:border-color_.15s,background_.15s] [&_i]:hidden [&_small]:text-[12px] [&_small]:font-semibold";
const chip = (on: boolean, toned: boolean) =>
  `${CHIP} ${!on ? "border-(--line) bg-(--surface) text-(--ink) hover:border-(--line-strong) [&_small]:text-(--muted)" : `${toned ? "border-(--tone) bg-(--tone) text-(--tone-on)" : "border-(--ink) bg-(--ink) text-(--on-ink)"} [&_small]:text-inherit [&_small]:opacity-70`}`;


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
    <div className={cx(ROW, deletable ? ROW_COLS_DEL : ROW_COLS)} data-tone={skill?.tone} data-status={job.status}>
      <Link className="contents gap-3 rounded-xl border border-(--line) bg-(--surface) px-4 py-2.5 text-inherit no-underline shadow-none [transform:none] hover:border-(--line-strong)" to={`/aisocialmedia/runs/${job.id}`}>
        {thumbOf(job) ? (
          <span className="h-[50px] w-20 overflow-hidden rounded-lg [background:var(--art-bg,var(--tone-soft))] small:h-10 small:w-16 small:self-start small:[grid-row:1/span_2] [&_img]:block [&_img]:size-full [&_img]:object-cover" data-thumb="" aria-hidden="true"><img src={`/media/images/${thumbOf(job)}`} alt="" loading="lazy" /></span>
        ) : (
          <ToolArt id={skill?.id} size="history" />
        )}
        <span className="grid min-w-0 gap-0.5">
          <span className="text-[12px] font-medium text-(--ink-muted) normal-case [letter-spacing:0]">{WATCH_TYPES.has(job.type) ? "Theo dõi đối thủ" : skill?.short}{shopOf(job) && <em className="ml-2 rounded-full bg-(--surface-2) px-2 py-px font-semibold text-(--muted) not-italic normal-case [letter-spacing:0]">{shopOf(job)}</em>}</span>
          <span className="truncate text-[14px] font-medium">{job.title}</span>
          {job.status === "failed" && job.error && <span className="truncate text-[12.5px] text-(--err)">{job.error.slice(0, 120)}</span>}
        </span>
        <span className="grid justify-items-end gap-[5px] small:[grid-column:2] small:grid-flow-col small:items-center small:[justify-content:start] small:justify-items-start small:gap-2 [&_small]:text-[12px] [&_small]:whitespace-nowrap [&_small]:text-(--muted)">
          <StatusBadge status={job.status} />
          <small>{time}{secs ? ` · ${duration(job.startedAt ?? job.createdAt, job.finishedAt)}` : ""}</small>
        </span>
        <i className="text-(--muted) not-italic [transition:transform_.15s,color_.15s] small:hidden" data-go="" aria-hidden="true">→</i>
      </Link>
      {deletable && (
        <button type="button" className="relative z-1 grid size-[34px] cursor-pointer place-items-center rounded-full border-0 bg-transparent [font:20px/1_var(--font-sans)] text-(--muted) [transition:color_.15s,background_.15s] hover:bg-(--err-soft) hover:text-(--err) focus-visible:bg-(--err-soft) focus-visible:text-(--err) disabled:cursor-wait disabled:opacity-50 small:size-9 small:[grid-column:3] small:[grid-row:1/span_2]" onClick={() => setAsking(true)} disabled={busy} aria-label="Xoá lần chạy này" title="Xoá lần chạy này">{busy ? "…" : "×"}</button>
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
    <div>
      <PageHeader crumbs={[{ to: CONTENT, label: "Content" }, { label: "Lịch sử" }]} title="Lịch sử" description="Mọi kết quả AI đã làm cho bạn. Bấm vào để xem, chạy lại hoặc biến thành bài đăng." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-[26px] [align-items:start]">
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 small:[&_.segmented]:w-full small:[&_.segmented]:overflow-x-auto">
            <label className="flex min-w-[220px] flex-[1_1_260px] items-center gap-2 rounded-full border border-(--line) bg-(--surface) px-3.5 [transition:border-color_.15s,box-shadow_.15s] focus-within:border-(--ink) focus-within:shadow-[0_0_0_4px_var(--surface-2)] [&_svg]:size-[17px] [&_svg]:shrink-0 [&_svg]:fill-none [&_svg]:stroke-(--muted) [&_svg]:stroke-2 [&_svg]:[stroke-linecap:round] [&_input]:min-w-0 [&_input]:flex-1 [&_input]:border-0 [&_input]:px-0 [&_input]:py-[11px] [&_input]:text-(--ink) [&_input]:[background:none] [&_input]:[font:inherit] [&_input]:outline-none">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm theo tên quán, chủ đề, link…" aria-label="Tìm trong lịch sử" />
            </label>
            {shops.length > 0 && (
              <select className="max-w-[220px] rounded-lg border border-(--line-strong) [background:var(--field)] px-3 py-2 text-(--ink) [font:inherit]" value={shop} onChange={(e) => setShop(e.target.value)} aria-label="Lọc theo quán">
                <option value="">Mọi quán</option>
                {shops.map((x) => <option key={x.key} value={x.key}>{x.name} ({x.n})</option>)}
              </select>
            )}
            <Segmented name="status" label="Lọc theo trạng thái" options={STATUS_FILTERS} value={status} onChange={setStatus} />
          </div>
          <div className="mb-2 flex gap-1.5 overflow-x-auto px-0.5 pt-0.5 pb-2.5 [scrollbar-width:thin]" role="group" aria-label="Lọc theo công cụ">
            <button type="button" className={chip(!type, false)} onClick={() => setType("")}>Tất cả <small>{jobs.length}</small></button>
            {used.map((s) => (
              <button key={s.type} type="button" data-tone={s.tone} className={chip(type === s.type, true)} onClick={() => setType(type === s.type ? "" : s.type)}>
                <i aria-hidden="true" />{s.short} <small>{jobs.filter((j) => ofSkill(j, s.type)).length}</small>
              </button>
            ))}
          </div>

          {loaded && list.length === 0 && (
            <div className="mt-3 grid justify-items-center gap-1.5 rounded-[20px] border-[1.5px] border-dashed border-(--line-strong) px-5 py-11 text-center text-(--muted) [&_.btn]:mt-2 [&_b]:text-[17px] [&_b]:text-(--ink)">
              <b>{jobs.length ? "Không có lần chạy nào khớp bộ lọc" : "Chưa có lần chạy nào"}</b>
              <span>{jobs.length ? "Thử bỏ bớt bộ lọc hoặc đổi từ khoá." : "Chọn một công cụ ở trang chủ để bắt đầu."}</span>
              {jobs.length > 0 ? <button type="button" className="btn small" onClick={() => { setStatus(""); setQuery(""); setShop(""); setType(""); }}>Xoá bộ lọc</button> : <Link className="btn primary small" to="/">Xem các công cụ</Link>}
            </div>
          )}
          {groups.map((g) => (
            <section key={g.d} id={`day-${g.d}`} className="mt-[18px] gap-0">
              <h2 className="mx-0 mt-0 mb-2.5 flex items-center gap-2.5 [font:600_15px/1.2_var(--font-sans)] after:h-px after:flex-1 after:bg-(--line) after:content-[''] [&_small]:[font:500_13px_var(--font-sans)] [&_small]:text-(--muted)"><span>{dayTitle(g.d, today)}</span><small>{g.jobs.length} lần chạy</small></h2>
              <div className="grid gap-2">
                {g.jobs.map((j: any) => <HistoryRow key={j.id} job={j} />)}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

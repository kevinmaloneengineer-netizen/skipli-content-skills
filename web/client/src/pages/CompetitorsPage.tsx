import { useEffect, useState } from "react";

import { Link, Navigate, useParams } from "react-router-dom";
import { Plus, Star } from "lucide-react";
import { api } from "../lib/api.ts";
import { dateShort } from "../lib/format.ts";
import { skillByType } from "../lib/constants.js";
import { safeHref } from "../lib/safeUrl.js";
import { useJobs } from "../context/JobsContext.tsx";
import { useToast } from "../context/ToastContext.tsx";
import PageHeader from "../components/PageHeader.tsx";
import { CONTENT, rivalPath, toolPath } from "../lib/routes.js";
import { RatingTrend, Trend } from "../components/WatchTrend.tsx";

const KINDS = { facebook: "Facebook", maps: "Google Maps", instagram: "Instagram", yelp: "Yelp" };
const FILTERS = [["all", "Tất cả"], ["watch", "Đang theo dõi"], ["facebook", "Facebook"], ["maps", "Google Maps"], ["other", "Instagram, Yelp"]];
const day = (iso: string | number | Date) => (iso ? dateShort(iso) : "");

/** What can be run next on a competitor, by where it lives. */
function nextRuns(c: { url: any; kind: string; name: string | number | boolean; }) {
  const url = encodeURIComponent(c.url ?? "");
  if (c.kind === "facebook") return [[`${toolPath("fanpage")}?url=${url}`, "Phân tích fanpage"], [`${toolPath("fb")}?url=${url}`, "Quét reel"], [`${toolPath("clone")}?url=${url}`, "Nhân bản kênh"]];
  if (c.kind === "maps") return [[`${toolPath("maps")}?place=${c.url ? url : encodeURIComponent(c.name)}`, "Phân tích review"], [toolPath("review-compare"), "So sánh với quán khác"]];
  if (c.kind === "instagram") return [[toolPath("instagram"), "Phân tích lại"]];
  return [[toolPath("yelp"), "Phân tích lại"]];
}

function RivalCard({ c, onChange, canFollow }: { c?: any; onChange: (...args: any[]) => any; canFollow?: any; }) {
  const toast = useToast();
  const { refresh } = useJobs();
  const [busy, setBusy] = useState("");
  const w = c.watch;
  const followable = !w && (c.kind === "facebook" || (c.kind === "maps" && /^https:\/\//.test(c.url ?? "")));
  async function act(name: string, fn: () => Promise<any>, done?: string) {
    setBusy(name);
    try {
      await fn();
      if (done) toast(done);
      await onChange();
      refresh?.();
    } catch (e: any) {
      toast(e.message, { kind: "error" });
    } finally {
      setBusy("");
    }
  }
  const follow = () => act("follow", () => api("/watch", { method: "POST", body: { url: c.url, ...(c.kind === "maps" ? { name: c.name } : {}) } }), "Đã theo dõi. Hệ thống đọc lại mỗi tuần và báo ở chuông.");
  const check = () => act("check", () => api(`/watch/${w.id}/check`, { method: "POST" }));
  const unfollow = () => act("unfollow", () => api(`/watch/${w.id}`, { method: "DELETE" }), "Đã bỏ theo dõi.");
  return (
    <article className={w ? "rival is-watched" : "rival"} data-kind={c.kind}>
      <header className="rival-head">
        <span className="rival-kind">{KINDS[c.kind as keyof typeof KINDS]}</span>
        {w && <span className="rival-live">● Theo dõi mỗi tuần</span>}
        <h2>{c.url ? <a href={safeHref(c.url)} target="_blank" rel="noopener noreferrer">{c.name}</a> : c.name}</h2>
        <small>
          {w ? (w.lastCheckedAt ? `Kiểm tra lần cuối ${day(w.lastCheckedAt)}` : "Đang đọc lần đầu…") : `Phân tích gần nhất ${day(c.lastAt)}`}
          {w?.lastError ? ` · lỗi: ${w.lastError}` : ""}
        </small>
      </header>

      {w && (w.kind === "maps" ? <RatingTrend history={w.history} /> : <Trend history={w.history} />)}

      {c.events.length > 0 && (
        <div className="rival-block">
          <h3>Mới phát hiện</h3>
          <ol className="rival-events">
            {c.events.map((e: any) => (
              <li key={e.id}><Link to={`/content/runs/${e.id}`}><time>{day(e.createdAt)}</time>{e.title.replace(/^Theo dõi (sao )?·?\s*/, "")}</Link></li>
            ))}
          </ol>
        </div>
      )}

      {c.runs.length > 0 && (
        <div className="rival-block">
          <h3>Đã phân tích {c.runs.length} lần</h3>
          <ul className="rival-runs">
            {c.runs.map((r: any) => (
              <li key={r.id}><Link to={`/content/runs/${r.id}`}><span>{skillByType(r.type)?.short ?? r.type}</span><time>{day(r.createdAt)}</time></Link></li>
            ))}
          </ul>
        </div>
      )}

      <footer className="rival-actions">
        {nextRuns(c).map(([to, label]) => <Link key={to} className="btn small" to={to}>{label}</Link>)}
        {followable && <button type="button" className="btn small primary" disabled={!!busy || !canFollow} title={canFollow ? undefined : "Đã đủ số đối thủ theo dõi"} onClick={follow}>{busy === "follow" ? "Đang thêm…" : "🔔 Theo dõi mỗi tuần"}</button>}
        {w && <button type="button" className="btn small" disabled={!!busy} onClick={check}>{busy === "check" ? "Đang kiểm tra…" : "Kiểm tra ngay"}</button>}
        {w && <button type="button" className="btn small ghost" disabled={!!busy} onClick={unfollow}>Bỏ theo dõi</button>}
      </footer>
    </article>
  );
}

/** Every competitor the user looked at, one card each: followed ones first, with their weekly charts. */
const lastRating = (c: { watch: { history: any; }; }) => (c.watch?.history ?? []).filter((h: any) => h.rating != null).at(-1)?.rating;

/** /content/competitors: the saved competitors as a compact list; each opens its own page with its scans. */
export default function CompetitorsPage() {
  const [data, setData] = useState<any>(null);
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    api("/competitors").then(setData, () => setData({ competitors: [], maxWatch: 0 }));
  }, []);
  const list = data?.competitors ?? [];
  const watched = list.filter((c: any) => c.watch).length;
  const shown = list.filter((c: any) => filter === "all" || (filter === "watch" ? c.watch : filter === "other" ? c.kind === "instagram" || c.kind === "yelp" : c.kind === filter));
  return (
    <div className="vx-stack">
      <PageHeader
        crumbs={[{ to: CONTENT, label: "Content" }, { to: `${CONTENT}/tools?goal=research`, label: "Nghiên cứu" }, { label: "Đối thủ" }]}
        title="Đối thủ"
        description="Các quán bạn đã phân tích hoặc đang theo dõi mỗi tuần. Bấm vào một quán để xem các lần quét."
        meta={data && <><span className="vx-chip">{list.length} đối thủ</span><span className="vx-chip">{watched}{data.maxWatch ? `/${data.maxWatch}` : ""} theo dõi mỗi tuần</span></>}
        actions={<Link className="btn primary" to={`${CONTENT}/tools?goal=research`}><Plus size={16} aria-hidden="true" />Thêm đối thủ</Link>}
      />
      {!data ? (
        <div className="vx-card"><div className="vx-skeleton" aria-label="Đang tải"><span /><span /><span /></div></div>
      ) : !list.length ? (
        <section className="vx-card vx-empty">
          <h2>Chưa có đối thủ nào</h2>
          <p>Phân tích một fanpage, quét reel hoặc đọc review Google Maps của quán đối thủ: họ sẽ hiện ở đây, kèm nút theo dõi mỗi tuần.</p>
          <Link className="btn primary" to={toolPath("maps")}>Thêm đối thủ đầu tiên</Link>
        </section>
      ) : (
        <>
          <nav className="vx-tabs" aria-label="Lọc đối thủ">
            {FILTERS.map(([id, label]) => (
              <button key={id} type="button" className={filter === id ? "vx-tab on" : "vx-tab"} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </nav>
          <ul className="vx-card vx-list">
            {shown.map((c: any) => {
              const rating = lastRating(c);
              return (
                <li key={c.key} className="vx-row">
                  <Link className="vx-row-main" to={rivalPath(c.key)}>
                    <b>{c.name}</b>
                    <small>{KINDS[c.kind as keyof typeof KINDS]} · {c.runs.length} lần phân tích · {c.watch ? "Theo dõi mỗi tuần" : `gần nhất ${day(c.lastAt)}`}</small>
                  </Link>
                  {rating != null && <span className="vx-rating"><Star size={13} aria-hidden="true" />{rating.toFixed(1)}</span>}
                  <Link className="btn small" to={rivalPath(c.key)}>Mở</Link>
                </li>
              );
            })}
            {!shown.length && <li className="vx-row"><span className="vx-muted">Không có đối thủ nào trong mục này.</span></li>}
          </ul>
        </>
      )}
    </div>
  );
}

/** /content/competitors/:key: one competitor, its weekly chart, what was found and every scan. */
export function RivalPage() {
  const { key } = useParams();
  const [data, setData] = useState<any>(null);
  const load = () => api("/competitors").then(setData, () => setData({ competitors: [], maxWatch: 0 }));
  useEffect(() => {
    load();
  }, []);
  const list = data?.competitors ?? [];
  const c = list.find((x: any) => x.key === key);
  const crumbs = [{ to: CONTENT, label: "Content" }, { to: `${CONTENT}/competitors`, label: "Đối thủ" }, { label: c?.name ?? "…" }];
  if (data && !c) return <Navigate to={`${CONTENT}/competitors`} replace />;
  return (
    <div className="vx-stack">
      <PageHeader crumbs={crumbs} title={c?.name ?? "Đối thủ"} meta={c && <span className="vx-chip">{KINDS[c.kind as keyof typeof KINDS]}</span>} />
      {!c ? (
        <div className="vx-card"><div className="vx-skeleton" aria-label="Đang tải"><span /><span /><span /></div></div>
      ) : (
        <RivalCard c={c} onChange={load} canFollow={list.filter((x: any) => x.watch).length < (data.maxWatch || Infinity)} />
      )}
    </div>
  );
}

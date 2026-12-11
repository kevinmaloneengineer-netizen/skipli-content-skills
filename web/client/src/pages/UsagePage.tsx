import { useEffect, useMemo, useState } from "react";

import { Link } from "react-router-dom";
import { api } from "../lib/api.ts";
import { skillByType } from "../lib/constants.js";
import { ago, num } from "../lib/format.ts";
import { CONTENT } from "../lib/routes.js";
import { StatusBadge } from "../components/JobBits.tsx";
import PageHeader from "../components/PageHeader.tsx";
import SettingsTabs from "../components/SettingsTabs.tsx";

/** Settings → Usage (§3.1): the run counts, success rate, errors and tokens that used to sit on /dashboard. */
export default function UsagePage() {
  const [data, setData] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api("/dashboard").then(setData, () => setFailed(true));
  }, []);

  const totals = data?.totals;
  const ok = totals?.runs ? Math.round((totals.done / totals.runs) * 100) : 0;
  return (
    <div className="vx-stack">
      <PageHeader crumbs={[{ to: CONTENT, label: "Content" }, { to: `${CONTENT}/settings`, label: "Cài đặt" }, { label: "Mức sử dụng" }]} title="Cài đặt" description="Số lần chạy, tỉ lệ thành công và lượng AI đã dùng." />
      <SettingsTabs />
      {failed && <p className="form-error">Chưa tải được số liệu. Thử tải lại trang.</p>}
      {!data && !failed && <p className="hint">Đang tải…</p>}
      {data && (
        <>
          <div className="vx-stats">
            <div className="vx-card"><small>Lần chạy</small><b>{num(totals.runs)}</b></div>
            <div className="vx-card"><small>Hôm nay</small><b>{num(totals.today)}</b></div>
            <div className="vx-card"><small>Thành công</small><b>{ok}%</b></div>
            <div className="vx-card"><small>Lỗi</small><b className={totals.failed ? "is-bad" : undefined}>{num(totals.failed)}</b></div>
            <div className="vx-card"><small>Token AI</small><b>{num(totals.tokens)}</b></div>
          </div>
          <Activity data={data} />
        </>
      )}
    </div>
  );
}

/** Signed in: the last 14 days of runs, the most used tools, and the newest runs. */
function Activity({ data }: { data?: any; }) {
  const { days = [], recent = [], byType } = data;
  const peak = Math.max(1, ...days.map((d: any) => d.done + d.failed));
  const top = useMemo(
    () => Object.entries(byType as Record<string, { runs: number }>).flatMap(([type, x]) => { const skill = skillByType(type); return skill ? [{ skill, runs: x.runs }] : []; }).sort((a, b) => b.runs - a.runs).slice(0, 5),
    [byType],
  );
  const most = Math.max(1, ...top.map((x) => x.runs));
  const week = days.slice(-7).reduce((a: any, d: any) => a + d.done + d.failed, 0);
  const label = (day: string | any[]) => `${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`;
  return (
    <section className="dash-activity">
      <div className="dash-panel dash-chart">
        <header>
          <h3>Hoạt động 14 ngày</h3>
          <small>{week} lần chạy trong 7 ngày qua</small>
        </header>
        <div className="dash-bars" role="img" aria-label="Số lần chạy mỗi ngày trong 14 ngày qua">
          {days.map((d: any, i: any) => {
            const total = d.done + d.failed;
            return (
              <div key={d.day} className={i === days.length - 1 ? "dash-bar-col is-today" : "dash-bar-col"} title={`${label(d.day)}: ${d.done} xong, ${d.failed} lỗi`}>
                <span className="dash-bar-n">{total || ""}</span>
                <span className="dash-bar-stack" style={{ height: `${(total / peak) * 100}%` }}>
                  {d.failed > 0 && <i className="is-failed" style={{ flexGrow: d.failed }} />}
                  {d.done > 0 && <i style={{ flexGrow: d.done }} />}
                </span>
                <span className="dash-bar-day">{i % 2 === days.length % 2 ? label(d.day) : ""}</span>
              </div>
            );
          })}
        </div>
        <div className="dash-legend"><span><i />Hoàn tất</span><span><i className="is-failed" />Lỗi</span></div>
      </div>

      <div className="dash-panel">
        <header><h3>Dùng nhiều nhất</h3></header>
        {top.length === 0 && <p className="hint">Chưa có lần chạy nào.</p>}
        <ol className="dash-top">
          {top.map(({ skill, runs }) => (
            <li key={skill.id} data-tone={skill.tone}>
              <Link to={skill.path}>{skill.title}</Link>
              <b>{runs}</b>
              <span className="dash-top-bar"><i style={{ width: `${(runs / most) * 100}%` }} /></span>
            </li>
          ))}
        </ol>
      </div>

      <div className="dash-panel">
        <header>
          <h3>Gần đây</h3>
          <Link to="/content/history">Tất cả →</Link>
        </header>
        {recent.length === 0 && <p className="hint">Chưa có lần chạy nào.</p>}
        <ul className="dash-recent">
          {recent.map((j: any) => (
            <li key={j.id} data-tone={skillByType(j.type)?.tone}>
              <Link to={`/content/runs/${j.id}`}>
                <span className="dash-recent-dot" aria-hidden="true" />
                <span className="dash-recent-text"><b>{j.title || skillByType(j.type)?.title}</b><small>{ago(j.createdAt)}</small></span>
                <StatusBadge status={j.status} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

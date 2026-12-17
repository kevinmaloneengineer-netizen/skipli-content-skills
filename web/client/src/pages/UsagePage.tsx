import { useEffect, useMemo, useState } from "react";

import { Link } from "react-router-dom";
import { api } from "../lib/api.ts";
import { skillByType } from "../lib/constants.js";
import { ago, num } from "../lib/format.ts";
import { CONTENT } from "../lib/routes.js";
import { StatusBadge } from "../components/JobBits.tsx";
import PageHeader from "../components/PageHeader.tsx";
import SettingsTabs from "../components/SettingsTabs.tsx";
import { CARD, PANEL, STACK } from "../components/ui.ts";
import { cx } from "../lib/cx.ts";

/** One number tile: label over a big figure. */
const STAT = "grid gap-1 p-4 [&_small]:text-[12.5px] [&_small]:text-ink-muted [&_b]:text-[22px] [&_b]:font-semibold [&_b]:tracking-[-.01em] [&_b.is-bad]:text-danger-600";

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
    <div className={STACK}>
      <PageHeader crumbs={[{ to: CONTENT, label: "Content" }, { to: `${CONTENT}/settings`, label: "Cài đặt" }, { label: "Mức sử dụng" }]} title="Cài đặt" description="Số lần chạy, tỉ lệ thành công và lượng AI đã dùng." />
      <SettingsTabs />
      {failed && <p className="form-error">Chưa tải được số liệu. Thử tải lại trang.</p>}
      {!data && !failed && <p className="hint">Đang tải…</p>}
      {data && (
        <>
          <div className="grid grid-cols-5 gap-3 narrow:grid-cols-3 phone:grid-cols-2">
            <div className={cx(CARD, STAT)}><small>Lần chạy</small><b>{num(totals.runs)}</b></div>
            <div className={cx(CARD, STAT)}><small>Hôm nay</small><b>{num(totals.today)}</b></div>
            <div className={cx(CARD, STAT)}><small>Thành công</small><b>{ok}%</b></div>
            <div className={cx(CARD, STAT)}><small>Lỗi</small><b className={totals.failed ? "is-bad" : undefined}>{num(totals.failed)}</b></div>
            <div className={cx(CARD, STAT)}><small>Token AI</small><b>{num(totals.tokens)}</b></div>
          </div>
          <Activity data={data} />
        </>
      )}
    </div>
  );
}

/** Panel titles on this page. */
const PANEL_H3 = "[&_h3]:m-0 [&_h3]:[font:600_17px/1.2_var(--display)]";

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
    <section className="m-0 grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3.5 mid:grid-cols-[1fr_1fr] [@media(max-width:720px)]:grid-cols-[1fr]">
      <div className={cx(PANEL, PANEL_H3, "grid-rows-[auto_1fr_auto] gap-3 mid:col-span-full")}>
        <header>
          <h3>Hoạt động 14 ngày</h3>
          <small>{week} lần chạy trong 7 ngày qua</small>
        </header>
        <div className="grid h-full min-h-[170px] grid-cols-[repeat(14,minmax(0,1fr))] [align-items:end] gap-1.5" role="img" aria-label="Số lần chạy mỗi ngày trong 14 ngày qua">
          {days.map((d: any, i: any) => {
            const total = d.done + d.failed;
            const today = i === days.length - 1;
            return (
              <div key={d.day} className="grid h-full grid-rows-[16px_1fr_16px] justify-items-center" title={`${label(d.day)}: ${d.done} xong, ${d.failed} lỗi`}>
                <span className="self-end text-[10.5px] text-(--muted)">{total || ""}</span>
                <span className="flex min-h-[3px] w-full max-w-[22px] flex-col self-end overflow-hidden rounded-md bg-(--surface-2) [transition:height_.5s_ease]" style={{ height: `${(total / peak) * 100}%` }}>
                  {d.failed > 0 && <i className="block basis-0 bg-(--danger-600)" style={{ flexGrow: d.failed }} />}
                  {d.done > 0 && <i className={cx("block basis-0", today ? "bg-[#e25d33]" : "bg-(--brand-600)")} style={{ flexGrow: d.done }} />}
                </span>
                <span className="self-start text-[10.5px] whitespace-nowrap text-(--muted)">{i % 2 === days.length % 2 ? label(d.day) : ""}</span>
              </div>
            );
          })}
        </div>
        <div className="flex gap-3.5 text-[12px] text-(--muted) [&_span]:inline-flex [&_span]:items-center [&_span]:gap-1.5 [&_i]:size-2.5 [&_i]:rounded-[3px]">
          <span><i className="bg-[#2e6b4f]" />Hoàn tất</span><span><i className="bg-(--err)" />Lỗi</span>
        </div>
      </div>

      <div className={cx(PANEL, PANEL_H3, "gap-3")}>
        <header><h3>Dùng nhiều nhất</h3></header>
        {top.length === 0 && <p className="hint">Chưa có lần chạy nào.</p>}
        <ol className="m-0 grid list-none gap-3 p-0">
          {top.map(({ skill, runs }) => (
            <li key={skill.id} data-tone={skill.tone} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1">
              <Link to={skill.path} className="truncate text-[13.5px] font-semibold text-(--ink) no-underline hover:underline">{skill.title}</Link>
              <b className="text-[13.5px]">{runs}</b>
              <span className="col-span-full h-1.5 overflow-hidden rounded-full bg-(--surface-2)"><i className="block h-full rounded-full bg-(--tone)" style={{ width: `${(runs / most) * 100}%` }} /></span>
            </li>
          ))}
        </ol>
      </div>

      <div className={cx(PANEL, PANEL_H3, "gap-3")}>
        <header>
          <h3>Gần đây</h3>
          <Link to="/aisocialmedia/history">Tất cả →</Link>
        </header>
        {recent.length === 0 && <p className="hint">Chưa có lần chạy nào.</p>}
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {recent.map((j: any) => (
            <li key={j.id} data-tone={skillByType(j.type)?.tone}>
              <Link to={`/aisocialmedia/runs/${j.id}`} className="-mx-2.5 my-0 grid grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl px-2.5 py-2 text-(--ink) no-underline hover:bg-(--surface-2)">
                <span className="size-2.5 rounded-full bg-(--tone)" aria-hidden="true" />
                <span className="grid min-w-0 [&_b]:truncate [&_b]:text-[13px] [&_b]:font-semibold [&_small]:text-[11.5px] [&_small]:text-(--muted)"><b>{j.title || skillByType(j.type)?.title}</b><small>{ago(j.createdAt)}</small></span>
                <StatusBadge status={j.status} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

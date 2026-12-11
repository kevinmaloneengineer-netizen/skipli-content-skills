import { useEffect, useState } from "react";

import { api } from "../lib/api.ts";
import { STATUS, skillByType } from "../lib/constants.js";
import { ago, dateShort, duration } from "../lib/format.ts";
import type { User } from "../lib/types.ts";
import { cx } from "../lib/cx.ts";
import { SEG, segBtn } from "./ui.ts";
import { ADMIN_CARD, EMPTY_CELL, NOTE, TABLE } from "./adminUi.ts";

/** The tables scroll inside the card, their header row stays on top. */
const SCROLL_TABLE = "[&_.table-wrap]:max-h-[560px] [&_.table-wrap]:overflow-auto [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-1 [&_thead_th]:bg-(--surface)";
/** Run status colours. */
const STATUS_COLOR: Record<string, string> = { done: "text-(--ok)", failed: "text-(--err)", running: "text-(--run)", queued: "text-(--run)", canceled: "text-(--muted)" };

const seconds = (ms: number | null) => (ms == null ? "—" : ms < 60_000 ? `${Math.round(ms / 1000)}s` : `${Math.floor(ms / 60_000)}m ${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}s`);

const label = (type: string) => (type === "combo" ? "Gói chạy liền" : type === "menu-scan" ? "Chụp menu giấy" : skillByType(type)?.title ?? type);

/**
 * Admin: who ran which tool, when, and how it went (credits, time, kind of failure), to help a customer who
 * says a run broke and to spot abuse. What the customer typed and the results are never shown.
 */
export default function AdminActivity({ users }: { users?: User[]; }) {
  const [filter, setFilter] = useState({ user: "", type: "", status: "" });
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const q = new URLSearchParams({ limit: "200", ...Object.fromEntries(Object.entries(filter).filter(([, v]) => v)) });
    api(`/admin/activity?${q}`).then((d) => (setData(d), setError("")), (e) => setError(e.message));
  }, [filter]);
  const set = (k: string) => (e: { target: { value: string } }) => setFilter((f) => ({ ...f, [k]: e.target.value }));
  const who = Object.fromEntries((users ?? []).map((u) => [u.id, u.name || u.contact]));
  const rows = data?.rows ?? [];
  const failed = rows.filter((r: any) => r.status === "failed").length;

  return (
    <>
    <SkillStats />
    <section className={cx(ADMIN_CARD, "mt-[22px]", SCROLL_TABLE)}>
      <h2>Hoạt động gần đây</h2>
      <p className={NOTE}>Công cụ khách đã chạy, lúc nào và kết quả ra sao. Không hiện nội dung khách nhập hay kết quả họ nhận.</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3 [&_.field]:mb-2.5">
        <label className="field"><span className="field-label">Tài khoản</span>
          <select value={filter.user} onChange={set("user")}>
            <option value="">Tất cả</option>
            {(users ?? []).map((u) => <option key={u.id} value={u.id}>{u.name || u.contact}</option>)}
          </select>
        </label>
        <label className="field"><span className="field-label">Công cụ</span>
          <select value={filter.type} onChange={set("type")}>
            <option value="">Tất cả</option>
            {(data?.types ?? []).map((t: any) => <option key={t} value={t}>{label(t)}</option>)}
          </select>
        </label>
        <label className="field"><span className="field-label">Trạng thái</span>
          <select value={filter.status} onChange={set("status")}>
            <option value="">Tất cả</option>
            {["done", "failed", "canceled", "running", "queued"].map((s) => <option key={s} value={s}>{STATUS[s as keyof typeof STATUS]}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {data && (
        <p className={NOTE}>
          {rows.length >= 200 ? "200 lần chạy mới nhất" : `${rows.length} lần chạy`}{failed ? ` · ${failed} lỗi` : ""}{data.oldest ? ` · dữ liệu từ ${dateShort(data.oldest)}` : ""}
        </p>
      )}
      <div className="table-wrap">
        <table className={TABLE}>
          <thead>
            <tr><th>Lúc</th><th>Tài khoản</th><th>Công cụ</th><th>Trạng thái</th><th>Credit</th><th>Thời gian chạy</th></tr>
          </thead>
          <tbody>
            {rows.map((r: any) => (
              <tr key={r.id}>
                <td title={new Date(r.createdAt).toLocaleString("vi-VN")}>{ago(r.createdAt)}</td>
                <td>{who[r.userId] ?? "Tài khoản đã xoá"}</td>
                <td>{label(r.type)}</td>
                <td><span className={cx("text-[13px] font-bold", STATUS_COLOR[r.status])}>{STATUS[r.status as keyof typeof STATUS] ?? r.status}</span>{r.error && <small>{r.error}</small>}</td>
                <td>{r.credits ? `${r.credits}${r.refunded ? " · đã hoàn" : ""}` : "—"}</td>
                <td>{r.startedAt ? duration(r.startedAt, r.finishedAt) : "—"}</td>
              </tr>
            ))}
            {data && !rows.length && <tr><td colSpan={6} className={EMPTY_CELL}>Chưa có lần chạy nào khớp bộ lọc.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
    </>
  );
}

/** Per tool, 7 or 30 days: which ones people use, which ones break, what they bring in. */
function SkillStats() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api(`/admin/skill-stats?days=${days}`).then((d) => (setData(d), setError("")), (e) => setError(e.message));
  }, [days]);
  const rows = data?.rows ?? [];
  const total = rows.reduce((a: any, r: any) => ({ runs: a.runs + r.runs, failed: a.failed + r.failed, credits: a.credits + r.credits }), { runs: 0, failed: 0, credits: 0 });
  return (
    <section className={cx(ADMIN_CARD, "mt-[22px]", SCROLL_TABLE)}>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3 [&_h2]:m-0!">
        <h2>Thống kê theo công cụ</h2>
        <div className={SEG} role="radiogroup" aria-label="Khoảng thời gian">
          {[7, 30].map((d) => <button key={d} type="button" role="radio" aria-checked={days === d} className={segBtn(days === d)} onClick={() => setDays(d)}>{`${d} ngày`}</button>)}
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {data && (
        <p className={NOTE}>
          {`${total.runs} lần chạy · ${total.runs ? Math.round((total.failed / total.runs) * 100) : 0}% lỗi · ${total.credits} credit đã thu`}{data.partial ? ` · chỉ tính từ ${dateShort(data.oldest)} (1000 lần chạy gần nhất)` : ""}
        </p>
      )}
      <div className="table-wrap">
        <table className={TABLE}>
          <thead>
            <tr><th>Công cụ</th><th>Lần chạy</th><th>Tỉ lệ lỗi</th><th>Người dùng</th><th>Credit đã thu</th><th>Thời gian thường</th></tr>
          </thead>
          <tbody>
            {rows.map((r: any) => {
              const rate = r.runs ? Math.round((r.failed / r.runs) * 100) : 0;
              return (
                <tr key={r.type}>
                  <td>{label(r.type)}</td>
                  <td>{r.runs}</td>
                  <td className={rate >= 20 ? "text-(--err)" : undefined}>{rate}%{r.failed ? <small>{`${r.failed} lần lỗi`}</small> : null}</td>
                  <td>{r.users}</td>
                  <td>{r.credits || "—"}</td>
                  <td>{seconds(r.medianMs)}</td>
                </tr>
              );
            })}
            {data && !rows.length && <tr><td colSpan={6} className={EMPTY_CELL}>{`Chưa có lần chạy nào trong ${days} ngày qua.`}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

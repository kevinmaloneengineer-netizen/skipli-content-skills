import type { Skill } from "../lib/constants.js";
import { useEffect, useRef, useState } from "react";

import { useLocation, useNavigate } from "react-router-dom";
import { BackLink } from "../components/SkillShell.tsx";
import PageHeader from "../components/PageHeader.tsx";
import SettingsTabs from "../components/SettingsTabs.tsx";
import { CONTENT } from "../lib/routes.js";
import { useAuth } from "../components/AuthGate.tsx";
import { useJobs } from "../context/JobsContext.tsx";
import { useToast } from "../context/ToastContext.tsx";
import { api } from "../lib/api.ts";
import { SKILLS, skillByType } from "../lib/constants.js";
import SkillArt from "../components/SkillArt.tsx";
import { ago } from "../lib/format.ts";
import { cx } from "../lib/cx.ts";
import { PANEL } from "../components/ui.ts";
// Billing (Tailwind). Colours come from the page's CSS variables, as before.
/** A credit pack card; the best one gets a 2px dark border. */
const PACK = "relative grid content-start justify-items-start gap-1.5 rounded-[22px] bg-(--surface) p-6 [transition:transform_.2s,box-shadow_.2s] hover:shadow-(--shadow) hover:[transform:translateY(-3px)] [&_.btn]:mt-3.5 [&_.btn]:w-full [&_.btn]:justify-center [&_small]:text-(--muted)";


/** What a balance or a pack buys, in the two things people buy most. */
const worth = (credits: number, costs: { video: any; }) => [
  [Math.floor(credits / 1), "bài viết"],
  [Math.floor(credits / (costs.video ?? 5)), "video"],
];
const FAQ = [
  ["Credit có hết hạn không?", "Không. Credit đã nạp hay được tặng dùng đến khi hết, không giới hạn thời gian."],
  ["Lượt chạy bị lỗi có mất credit không?", "Không. Lượt lỗi hoặc bạn bấm huỷ được hoàn credit tự động ngay khi kết thúc."],
  ["Thanh toán có an toàn không?", "Thẻ được nhập trên trang của Stripe, web không thấy và không lưu số thẻ của bạn."],
  ["Nạp xong bao lâu thì có credit?", "Ngay khi quay lại trang này sau khi thanh toán. Nếu chưa thấy, tải lại trang sau vài giây."],
];
const money = (cents: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

/**
 * /billing: credits left, the packs to buy through Stripe Checkout, what each tool costs, past top-ups.
 * Stripe sends the buyer back to /billing?paid=<session id>; the page asks the server to confirm it, so
 * the credits show up even before Stripe's webhook arrives.
 */
export default function BillingPage() {
  const { user, reload } = useAuth();
  const { refresh, jobs } = useJobs();
  const toast = useToast();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [buying, setBuying] = useState("");
  const confirmed = useRef("");

  const load = () => api("/billing").then(setData, (e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  // Back from Stripe: add the paid credits (once), then clean the address bar.
  useEffect(() => {
    const params = new URLSearchParams(search);
    const paid = params.get("paid");
    if (params.has("canceled")) {
      toast("Đã huỷ thanh toán, chưa trừ tiền.");
      navigate("/billing", { replace: true });
    }
    if (!paid || confirmed.current === paid) return;
    confirmed.current = paid;
    api("/billing/confirm", { method: "POST", body: { sessionId: paid } })
      .then((out) => {
        toast(!out.paid ? "Thanh toán đang xử lý, credit sẽ được cộng khi Stripe xác nhận." : out.added ? `Đã nạp ${out.added} credit. Số dư: ${out.credits}` : `Thanh toán đã được ghi nhận. Số dư: ${out.credits}`);
        load();
        refresh();
        reload();
      }, (e) => setError(e.message))
      .finally(() => navigate("/billing", { replace: true }));
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  async function buy(pack: { id: string }) {
    setBuying(pack.id);
    setError("");
    try {
      const { url } = await api("/billing/checkout", { method: "POST", body: { pack: pack.id } });
      window.location.assign(url); // Stripe's own page takes the card
    } catch (e: any) {
      setError(e.message);
      setBuying("");
    }
  }

  if (!user) return <div><BackLink /><p className="empty">Web chưa bật tài khoản riêng.</p></div>;
  if (!data) return <div><BackLink />{error ? <p className="form-error">{error}</p> : <p className="hint">Đang tải…</p>}</div>;

  const best = data.packs.length > 2 ? data.packs[1].id : null;
  // Tools by price, with their art: 1 credit for every writing tool not in the table.
  const priced = new Set(Object.keys(data.costs));
  const tiers = (Object.entries(data.costs) as [string, number][]).filter(([, cost]) => cost > 0).reduce<Record<number, Skill[]>>((acc, [type, cost]) => {
    const skill = skillByType(type);
    if (skill) (acc[cost] ??= []).push(skill);
    return acc;
  }, {});
  tiers[1] = [...(tiers[1] ?? []), ...SKILLS.filter((s) => s.type && !priced.has(s.type) && s.status !== "soon" && !["library", "schedule", "qr", "combos"].includes(s.id))];
  // Credit activity: top-ups (+) and runs that took credits (−, or refunded), newest first.
  const runs = (jobs ?? []).filter((j) => j.credits).map((j) => ({ id: j.id, at: j.createdAt, delta: j.refunded ? 0 : -(j.credits ?? 0), label: j.title, refunded: !!j.refunded, credits: j.credits }));
  const tops = (data.payments ?? []).map((p: any) => ({ id: p.id, at: p.at, delta: p.credits, label: p.disputed ? "Nạp credit · đang hoàn tiền qua ngân hàng" : "Nạp credit", amount: p.amount != null ? money(p.amount, p.currency || data.currency) : "", receipt: data.enabled && /^cs_/.test(p.id) }));
  const activity = [...runs, ...tops].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 12);

  return (
    <div className="grid gap-7 px-4 pt-0 pb-[70px]">
      <PageHeader crumbs={[{ to: CONTENT, label: "Content" }, { to: `${CONTENT}/settings`, label: "Cài đặt" }, { label: "Credit" }]} title="Cài đặt" description="Credit còn lại, nạp thêm và hoá đơn." />
      <SettingsTabs />
      <section className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-10 gap-y-7 overflow-hidden rounded-xl border border-(--line) bg-(--surface) px-[38px] py-[34px] text-(--ink) shadow-none *:relative [@media(max-width:900px)]:grid-cols-[1fr] [@media(max-width:900px)]:px-[22px] [@media(max-width:900px)]:py-[26px]">
        <div className="grid justify-items-start gap-2.5">
          <h1 className="m-0 [font:600_22px/1.15_var(--font-sans)] [&_b]:text-[1.5em] [&_b]:text-[#f5c84c]">{data.metered ? <><b>{data.credits}</b> credit còn lại</> : "Tài khoản không tính credit"}</h1>
          <p className="m-0 max-w-[52ch] leading-[1.55] text-[rgb(243_239_230/.72)]">{data.metered ? "Mỗi lần chạy công cụ trừ credit theo loại việc. Lượt chạy lỗi hoặc bị huỷ được hoàn lại credit." : "Tài khoản quản trị (hoặc do quản trị viên tạo) dùng không giới hạn credit."}</p>
          {data.metered && data.credits < 3 && <p className="m-0 max-w-[52ch] rounded-full bg-[rgb(240_138_98/.18)] px-3.5 py-2 leading-[1.55] font-semibold text-[#ffb699]">Sắp hết credit. Nạp thêm để chạy tiếp.</p>}
        </div>
      </section>

      {error && <p className="form-error" role="alert">{error}</p>}

      {data.metered && (
        <section className="grid gap-2.5">
          <h2 className="mx-0 mt-0 mb-0.5 [font:600_15px/1.2_var(--font-sans)]">Chọn gói nạp</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
            {data.packs.map((p: any) => (
              <article key={p.id} className={cx(PACK, p.id === best ? "border-2 border-(--ink) shadow-(--shadow)" : "border border-(--line)")}>
                {p.id === best && <span className="absolute top-4 right-4 rounded-full bg-(--ink) px-2.5 py-[3px] text-[12px] font-bold text-(--on-ink)">Phổ biến</span>}
                <h3 className="m-0 [font:600_20px/1.2_var(--font-sans)] [&_b]:text-[36px]"><b>{p.credits}</b> credit</h3>
                <p className="mx-0 mt-1 mb-0 [font:700_28px/1_var(--font-sans)]">{money(p.cents, data.currency)}</p>
                <small>{money(p.cents / p.credits, data.currency)} mỗi credit</small>
                <ul className="mx-0 mt-2.5 mb-0 grid w-full list-none gap-1.5 [border-top:1px_dashed_var(--line)] px-0 pt-3 pb-0 text-[14px] [&_li]:before:mr-2 [&_li]:before:inline-grid [&_li]:before:size-[18px] [&_li]:before:place-items-center [&_li]:before:rounded-full [&_li]:before:bg-(--ok-soft) [&_li]:before:text-[11px] [&_li]:before:font-extrabold [&_li]:before:text-(--ok) [&_li]:before:content-['✓']">
                  {worth(p.credits, data.costs).map(([n, label]) => <li key={label}>Khoảng {n} {label}</li>)}
                  <li>Không hết hạn</li>
                </ul>
                <button type="button" className={p.id === best ? "btn primary" : "btn"} disabled={!data.enabled || !!buying} onClick={() => buy(p)}>
                  {buying === p.id ? "Đang mở Stripe…" : "Nạp gói này"}
                </button>
              </article>
            ))}
          </div>
          {!data.enabled && <p className="hint m-0 text-[13px] text-(--muted)">Thanh toán chưa được bật trên máy chủ (thiếu STRIPE_SECRET_KEY).</p>}
          <p className="m-0 text-[13px] text-(--muted)"><span aria-hidden="true">🔒</span> Thanh toán bằng thẻ qua Stripe. Web không lưu số thẻ của bạn.</p>
        </section>
      )}

      <section className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] [align-items:start] gap-4 [@media(max-width:900px)]:grid-cols-[1fr] [&_h3]:m-0 [&_h3]:[font:600_18px_var(--font-sans)]">
        <div className={cx(PANEL, "gap-3.5")}>
          <header><h3>Mỗi lượt chạy tốn bao nhiêu</h3></header>
          {Object.entries(tiers).sort(([a], [b]) => Number(a) - Number(b)).map(([cost, skills]) => (
            <div key={cost} className="grid grid-cols-[78px_1fr] [align-items:start] gap-3 border-t border-(--line) pt-3 first-of-type:border-t-0 first-of-type:pt-0">
              <span className="grid place-items-center rounded-xl bg-(--surface-2) py-2 text-[12px] text-(--muted) [&_b]:[font:600_22px/1_var(--font-sans)] [&_b]:text-(--ink)"><b>{cost}</b> credit</span>
              <div className="flex flex-wrap gap-2">
                {skills.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-[7px] rounded-full border border-(--line) bg-(--field) py-1 pr-[11px] pl-1 text-[13px] font-semibold [&_i]:block [&_i]:h-[22px] [&_i]:w-[30px] [&_i]:overflow-hidden [&_i]:rounded-full [&_i]:bg-(--art-bg) [&_svg]:block [&_svg]:size-full" data-tone={s.tone} title={s.title}>
                    <i aria-hidden="true"><SkillArt id={s.id} /></i>
                    {s.short}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        {data.metered && (
          <div className={cx(PANEL, "gap-3")}>
            <header><h3>Hoạt động credit</h3></header>
            {activity.length === 0 && <p className="hint">Chưa có hoạt động nào. Chạy một công cụ hoặc nạp credit, lịch sử sẽ hiện ở đây.</p>}
            <ul className="m-0 grid list-none gap-1 p-0">
              {activity.map((x) => (
                <li key={x.id} className="grid grid-cols-[30px_1fr_auto] items-center gap-2.5 border-b border-(--line) py-2 text-[14px] last:border-b-0">
                  <span className={cx("grid size-7 place-items-center rounded-full font-extrabold", x.delta > 0 ? "bg-(--ok-soft) text-(--ok)" : x.refunded ? "bg-(--surface-2)" : "bg-(--err-soft) text-(--err)")} aria-hidden="true">{x.delta > 0 ? "+" : x.refunded ? "↺" : "−"}</span>
                  <span className="grid min-w-0 gap-0.5 [&_b]:truncate [&_b]:font-semibold [&_small]:text-[12.5px] [&_small]:text-(--muted)"><b>{x.label}</b><small>{ago(x.at)}{x.amount ? ` · ${x.amount}` : ""}{x.refunded ? " · đã hoàn credit" : ""}{x.receipt && <> · <a href={`/api/billing/receipt/${encodeURIComponent(x.id)}`} target="_blank" rel="noopener noreferrer">Biên lai</a></>}</small></span>
                  <span className={cx("font-extrabold tabular-nums", x.delta > 0 ? "text-(--ok)" : x.refunded ? "text-(--muted)" : "")}>{x.delta > 0 ? `+${x.delta}` : x.refunded ? `±${x.credits}` : x.delta}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section>
        <h2 className="mx-0 mt-0 mb-3 [font:600_15px/1.2_var(--font-sans)]">Câu hỏi thường gặp</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3.5">
          {FAQ.map(([q, a]) => (
            <div key={q} className="grid content-start gap-1.5 rounded-[18px] border border-(--line) bg-(--surface) p-[18px] [&_b]:text-[15px] [&_p]:m-0 [&_p]:text-[14px] [&_p]:leading-[1.55] [&_p]:text-(--muted)">
              <b>{q}</b>
              <p>{a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

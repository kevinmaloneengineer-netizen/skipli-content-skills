import type { FormEvent } from "react";
import { useEffect, useState } from "react";

import { useLocation, useNavigate } from "react-router-dom";
import QRCode from "qrcode";
import { BackLink } from "../components/SkillShell.tsx";
import PageHeader from "../components/PageHeader.tsx";
import SettingsTabs from "../components/SettingsTabs.tsx";
import { CONTENT } from "../lib/routes.js";
import { useAuth, useUser } from "../components/AuthGate.tsx";
import ConfirmDialog from "../components/ConfirmDialog.tsx";
import { useToast } from "../context/ToastContext.tsx";
import { api } from "../lib/api.ts";
import { copyText } from "../lib/text.js";
import { cx } from "../lib/cx.ts";

/** A settings column; its cards get roomier padding. */
const COL = "grid min-w-0 gap-[22px] [&_.form-card]:px-7 [&_.form-card]:pt-[26px] [&_.form-card]:pb-6";
/** A settings card: the title can carry a badge. */
const CARD = "form-card [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2.5";
/** The explanation under a card title. */
const NOTE_TEXT = "text-[14px] leading-[1.6] text-(--muted)";
const NOTE = `${NOTE_TEXT} mx-0 mt-0 mb-[18px]`;

export default function AccountPage() {
  const user = useUser();
  const toast = useToast();
  const [form, setForm] = useState({ current: "", next: "", again: "" });
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false); // the "sign out everywhere" question
  const set = (k: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (form.next !== form.again) return setError("Hai lần nhập mật khẩu mới không khớp");
    try {
      await api("/me/password", { method: "PUT", body: { current: form.current, next: form.next } });
      setForm({ current: "", next: "", again: "" });
      toast("Đã đổi mật khẩu. Các thiết bị khác sẽ phải đăng nhập lại.");
    } catch (err: any) {
      setError(err.message);
    }
  }
  async function logoutAll() {
    try {
      await api("/me/logout-all", { method: "POST" });
      toast("Đã đăng xuất mọi thiết bị khác. Trình duyệt này vẫn đăng nhập.");
    } catch (err: any) {
      toast(err.message);
    }
  }
  if (!user) return <div><BackLink /><p className="empty">Web chưa bật tài khoản riêng.</p></div>;
  return (
    <div>
      <PageHeader crumbs={[{ to: CONTENT, label: "Content" }, { label: "Cài đặt" }]} title="Cài đặt" description={`${user.name ? `${user.name} · ` : ""}${user.contact}`} />
      <SettingsTabs />
      {/* Left: the account itself (password, 2-step login, devices). Right: what it connects to. */}
      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] [align-items:start] gap-[22px] [@media(max-width:900px)]:grid-cols-[1fr]">
      <div className={COL}>
      <form className="form-card" onSubmit={submit}>
        <h2>Đổi mật khẩu</h2>
        <label className="field"><span className="field-label">Mật khẩu hiện tại</span><input type="password" value={form.current} onChange={set("current")} autoComplete="current-password" required /></label>
        <div className="row">
          <label className="field"><span className="field-label">Mật khẩu mới (ít nhất 8 ký tự)</span><input type="password" value={form.next} onChange={set("next")} autoComplete="new-password" minLength={8} required /></label>
          <label className="field"><span className="field-label">Nhập lại mật khẩu mới</span><input type="password" value={form.again} onChange={set("again")} autoComplete="new-password" required /></label>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary">Đổi mật khẩu</button>
      </form>
      {user.role === "admin" && <TwoStep />}
      <section className={CARD}>
        <h2>Thiết bị đang đăng nhập</h2>
        <p className={NOTE}>Quên đăng xuất ở máy dùng chung, hoặc nghi có người khác vào tài khoản? Bấm nút dưới để mọi trình duyệt khác phải đăng nhập lại. Trình duyệt bạn đang dùng vẫn giữ đăng nhập.</p>
        <button type="button" className="btn" onClick={() => setAsking(true)}>Đăng xuất khỏi mọi thiết bị khác</button>
      </section>
      </div>
      <div className={COL}>
        <FacebookPages />
      </div>
      </div>
      {asking && (
        <ConfirmDialog
          title="Đăng xuất mọi thiết bị khác?"
          body="Mọi trình duyệt và điện thoại khác đang đăng nhập tài khoản này sẽ phải đăng nhập lại. Việc đang chạy và dữ liệu vẫn giữ nguyên."
          okLabel="Đăng xuất"
          cancelLabel="Thôi"
          onOk={logoutAll}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** Admin: 2-step login with an authenticator app (scan the QR, type a code), and the backup codes shown once. */
function TwoStep() {
  const { reload } = useAuth();
  const user = useUser();
  const toast = useToast();
  const [setup, setSetup] = useState<any>(null); // { secret, qr } while turning it on
  const [codes, setCodes] = useState<any>(null); // backup codes, shown once right after
  const [form, setForm] = useState({ password: "", code: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const on = !!user.mfa;

  async function call(fn: () => Promise<any>) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const start = () => call(async () => {
    const out = await api("/me/mfa/setup", { method: "POST" });
    const qr = await QRCode.toDataURL(out.uri, { errorCorrectionLevel: "M", margin: 2, width: 220 });
    setSetup({ secret: out.secret, qr });
    setForm({ password: "", code: "" });
  });
  const enable = (e: FormEvent) => {
    e.preventDefault();
    call(async () => {
      const out = await api("/me/mfa/enable", { method: "POST", body: form });
      setSetup(null);
      setCodes(out.codes);
      setForm({ password: "", code: "" });
      await reload();
    });
  };
  const disable = (e: FormEvent) => {
    e.preventDefault();
    call(async () => {
      await api("/me/mfa/disable", { method: "POST", body: form });
      setForm({ password: "", code: "" });
      toast("Đã tắt xác thực 2 lớp.");
      await reload();
    });
  };

  return (
    <section className={CARD}>
      <h2>Xác thực 2 lớp {on && <span className="rounded-full bg-(--ok-soft) px-[9px] py-1 [font:700_11px_var(--text)] tracking-[.06em] text-(--ok) uppercase">Đang bật</span>}</h2>
      {codes ? (
        <>
          <p className={NOTE}>Đã bật. Lưu 8 mã dự phòng này ở chỗ an toàn (password manager hoặc in ra giấy). Mất điện thoại thì dùng một mã để đăng nhập, mỗi mã chỉ dùng được một lần. <b>Mã chỉ hiện một lần này.</b></p>
          <ul className="mx-0 mt-0 mb-[18px] grid list-none grid-cols-2 gap-x-[18px] gap-y-2 rounded-[14px] bg-(--surface-2) p-4 [font:600_15px/1.4_ui-monospace,Menlo,monospace] tracking-[.06em]">{codes.map((c: any) => <li key={c}>{c}</li>)}</ul>
          <div className="verify-actions">
            <button type="button" className="btn" onClick={async () => toast((await copyText(codes.join("\n"))) ? "Đã chép mã dự phòng" : "Chưa chép được, hãy chép tay")}>Chép mã</button>
            <button type="button" className="btn primary" onClick={() => setCodes(null)}>Đã lưu xong</button>
          </div>
        </>
      ) : on ? (
        <form onSubmit={disable}>
          <p className={NOTE}>Mỗi lần đăng nhập, sau mật khẩu sẽ hỏi thêm mã 6 số trong ứng dụng xác thực. Còn {user.mfa?.backupLeft} mã dự phòng chưa dùng.{(user.mfa?.backupLeft ?? 0) <= 2 ? " Sắp hết mã dự phòng: tắt rồi bật lại để nhận bộ mã mới." : ""}</p>
          <div className="row">
            <label className="field"><span className="field-label">Mật khẩu hiện tại</span><input type="password" value={form.password} onChange={set("password")} autoComplete="current-password" required /></label>
            <label className="field"><span className="field-label">Mã trong ứng dụng (hoặc mã dự phòng)</span><input value={form.code} onChange={set("code")} autoComplete="one-time-code" required /></label>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn danger" disabled={busy || !form.password || !form.code}>Tắt xác thực 2 lớp</button>
        </form>
      ) : setup ? (
        <form onSubmit={enable}>
          <p className={NOTE}>1. Mở ứng dụng xác thực (Google Authenticator, Authy, 1Password...) và quét mã QR này. 2. Nhập mã 6 số ứng dụng hiện ra cùng mật khẩu để bật.</p>
          <div className="mb-[18px] flex flex-wrap items-center gap-[22px] [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-[14px] [&_img]:border [&_img]:border-(--line) [&_img]:bg-white">
            <img src={setup.qr} alt="Mã QR để thêm Skipli Social Media vào ứng dụng xác thực" width="220" height="220" />
            <p className={cx(NOTE_TEXT, "m-0 flex-[1_1_200px]")}>Không quét được? Nhập tay khoá này vào ứng dụng:<br /><code className="mt-1.5 inline-block [font:600_14px/1.5_ui-monospace,Menlo,monospace] tracking-[.04em] break-all text-(--ink)">{setup.secret.match(/.{1,4}/g).join(" ")}</code></p>
          </div>
          <div className="row">
            <label className="field"><span className="field-label">Mã 6 số trong ứng dụng</span><input className="otp-input" value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.replace(/\D/g, "").slice(0, 6) }))} inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" required /></label>
            <label className="field"><span className="field-label">Mật khẩu hiện tại</span><input type="password" value={form.password} onChange={set("password")} autoComplete="current-password" required /></label>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="verify-actions">
            <button type="button" className="btn ghost" onClick={() => { setSetup(null); setError(""); }}>Huỷ</button>
            <button className="btn primary" disabled={busy || form.code.length < 6 || !form.password}>{busy ? "Đang bật…" : "Bật xác thực 2 lớp"}</button>
          </div>
        </form>
      ) : (
        <>
          <p className={NOTE}>Tài khoản quản trị đổi được giá, credit và mọi tài khoản khách. Bật xác thực 2 lớp để dù lộ mật khẩu, người khác vẫn không đăng nhập được nếu không có điện thoại của bạn.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="button" className="btn primary" onClick={start} disabled={busy}>{busy ? "Đang tạo mã…" : "Bật xác thực 2 lớp"}</button>
        </>
      )}
    </section>
  );
}

/** The Facebook Pages this account posts to: connect (Facebook Login), see them, disconnect. */
function FacebookPages() {
  const { facebook, reload } = useAuth();
  const user = useUser();
  const toast = useToast();
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  const pages = user.fbPages ?? [];
  // Back from Facebook: say how it went once, then clean the address.
  useEffect(() => {
    const q = new URLSearchParams(search);
    if (!q.get("fb")) return;
    if (q.get("fb") === "ok") toast(`Đã kết nối ${q.get("n")} Fanpage.`);
    else toast(q.get("msg") || "Chưa kết nối được Facebook.");
    reload();
    navigate("/account#facebook", { replace: true });
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (hash === "#facebook") document.getElementById("facebook")?.scrollIntoView({ block: "start" });
  }, [hash]);
  if (!facebook) return null;

  async function remove(page: { id: string | number | boolean; name: any; }) {
    try {
      await api(`/facebook/pages/${encodeURIComponent(page.id)}`, { method: "DELETE" });
      toast(`Đã ngắt kết nối ${page.name}`);
      reload();
    } catch (err: any) {
      toast(err.message);
    }
  }

  return (
    <section className={CARD} id="facebook">
      <h2>Fanpage Facebook</h2>
      <p className={NOTE}>Kết nối một lần, sau đó bấm "Đăng Fanpage" ở mọi kết quả viết bài để đăng thẳng lên Trang của bạn, ngay hoặc hẹn giờ. Web chỉ đăng khi bạn bấm, không bao giờ tự đăng.</p>
      {pages.length > 0 && (
        <ul className="mx-0 mt-0 mb-4 grid list-none gap-2 p-0 [&_li]:flex [&_li]:items-center [&_li]:gap-3 [&_li]:rounded-[14px] [&_li]:border [&_li]:border-(--line) [&_li]:bg-(--field) [&_li]:px-3 [&_li]:py-2.5 [&_b]:min-w-0 [&_b]:flex-1 [&_b]:wrap-anywhere">
          {pages.map((p) => (
            <li key={p.id}>
              <span className="fb-avatar" aria-hidden="true">f</span>{/* the Page picture is on Facebook's servers, which the page's CSP does not load */}
              <b>{p.name}</b>
              <button type="button" className="btn small ghost" onClick={() => remove(p)}>Ngắt kết nối</button>
            </li>
          ))}
        </ul>
      )}
      <a className="btn primary" href="/api/facebook/connect">{pages.length ? "Kết nối lại hoặc thêm Trang" : "Kết nối Facebook"}</a>
      <small className="field-hint mt-2.5 block text-(--muted)">Chỉ đăng được lên Fanpage bạn quản lý, không đăng được lên trang cá nhân. Khi Facebook hỏi, hãy chọn các Trang muốn dùng và cho phép quyền đăng bài.</small>
    </section>
  );
}


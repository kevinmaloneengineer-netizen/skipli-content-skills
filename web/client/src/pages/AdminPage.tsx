import type { FormEvent } from "react";
import type { User } from "../lib/types.ts";
import { useEffect, useState } from "react";

import { Navigate } from "react-router-dom";
import { BackLink } from "../components/SkillShell.tsx";
import ConfirmDialog from "../components/ConfirmDialog.tsx";
import AdminOps from "../components/AdminOps.tsx";
import AdminActivity from "../components/AdminActivity.tsx";
import { useAuth } from "../components/AuthGate.tsx";
import { useToast } from "../context/ToastContext.tsx";
import { api } from "../lib/api.ts";
import { ago } from "../lib/format.ts";

/** Admin: create customer accounts, see their usage, set daily limits, lock or reset a password. */
export default function AdminPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState({ email: "", name: "", password: "", dailyLimit: "" });
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<any>(null); // the account asked about in the delete dialog
  const load = () => api("/admin/users").then(setData, (e) => setError(e.message));
  useEffect(() => {
    if (user?.role === "admin") load();
  }, [user?.role]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function create(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api("/admin/users", { method: "POST", body: { ...form, dailyLimit: form.dailyLimit || null } });
      toast(`Đã tạo tài khoản ${form.email}. Gửi email và mật khẩu cho khách để đăng nhập.`);
      setForm({ email: "", name: "", password: "", dailyLimit: "" });
      load();
    } catch (err: any) {
      setError(err.message);
    }
  }
  async function update(u: { id: any; }, patch: { dailyLimit?: number | null; addCredits?: number; password?: string; signOut?: boolean; mfaOff?: boolean; disabled?: boolean; }, done: string) {
    try {
      await api(`/admin/users/${u.id}`, { method: "PUT", body: patch });
      if (done) toast(done);
      load();
    } catch (err: any) {
      toast(err.message, { kind: "error" });
    }
  }
  async function remove(u: User) {
    try {
      await api(`/admin/users/${u.id}`, { method: "DELETE" });
      toast(`Đã xoá tài khoản ${u.contact}`);
      load();
    } catch (err: any) {
      toast(err.message, { kind: "error" });
    }
  }
  const suggest = () => setForm((f) => ({ ...f, password: Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("") }));

  if (user?.role !== "admin") return <Navigate to="/" replace />; // customers never see the admin page
  return (
    <div className="admin">
      <BackLink />
      <header className="plain-head">
        <h1>Quản lý tài khoản</h1>
        <p>Mỗi khách có tài khoản riêng và chỉ thấy dữ liệu của mình. Giới hạn mặc định {data?.defaultLimit ?? "…"} lượt chạy mỗi ngày.</p>
      </header>

      <form className="form-card admin-create" onSubmit={create}>
        <h2>Tạo tài khoản cho khách</h2>
        <div className="admin-grid">
          <label className="field"><span className="field-label">Email</span><input type="email" value={form.email} onChange={set("email")} placeholder="owner@phocali.com" required /></label>
          <label className="field"><span className="field-label">Tên quán hoặc tên khách</span><input value={form.name} onChange={set("name")} placeholder="Phở Cali" /></label>
          <label className="field">
            <span className="field-label admin-pass-label">Mật khẩu (từ 8 ký tự)<button type="button" className="link-btn" onClick={suggest}>Tạo ngẫu nhiên</button></span>
            <input value={form.password} onChange={set("password")} minLength={8} required />
          </label>
          <label className="field"><span className="field-label">Lượt chạy mỗi ngày</span><input type="number" min="0" max="1000" value={form.dailyLimit} onChange={set("dailyLimit")} placeholder={`Mặc định ${data?.defaultLimit ?? 30}`} /></label>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary">Tạo tài khoản</button>
      </form>

      <section className="card admin-table-card">
        <h2>{data?.users.length ?? 0} tài khoản</h2>
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>Tài khoản</th><th>Hôm nay</th><th>Tổng lượt</th><th>Giới hạn/ngày</th><th>Credit</th><th>Đăng nhập gần nhất</th><th /></tr>
            </thead>
            <tbody>
              {data?.users.map((u: any) => (
                <tr key={u.id} className={u.disabled ? "is-off" : undefined}>
                  <td><b>{u.name || u.contact}</b><small>{u.contact}{u.role === "admin" ? " · Quản trị" : ""}{u.disabled ? (u.disabledReason === "dispute" ? " · Khoá do tranh chấp thanh toán" : " · Đã khoá") : ""}{u.verified === false ? " · Chưa xác nhận email" : ""}</small></td>
                  <td>{u.today}</td>
                  <td>{u.jobs}</td>
                  <td>
                    {u.role === "admin" ? "Không giới hạn" : (
                      <input className="admin-limit" type="number" min="0" max="1000" defaultValue={u.dailyLimit ?? ""} placeholder={String(data.defaultLimit)} aria-label={`Giới hạn của ${u.contact}`}
                        onBlur={(e) => String(u.dailyLimit ?? "") !== e.target.value && update(u, { dailyLimit: e.target.value === "" ? null : Number(e.target.value) }, "Đã lưu giới hạn")} />
                    )}
                  </td>
                  <td>
                    {u.role === "admin" ? "Không giới hạn" : (
                      <div className="admin-credits">
                        <b>{u.credits ?? "Không tính"}</b>
                        {u.paid > 0 && <small>Đã nạp ${(u.paid / 100).toFixed(2)}</small>}
                        <input className="admin-limit" type="number" placeholder="+ credit" aria-label={`Thêm credit cho ${u.contact}`}
                          onKeyDown={(e) => { if (e.key === "Enter" && e.currentTarget.value) { update(u, { addCredits: Number(e.currentTarget.value) }, "Đã cập nhật credit"); e.currentTarget.value = ""; } }} />
                      </div>
                    )}
                  </td>
                  <td>{u.lastLoginAt ? ago(u.lastLoginAt) : "Chưa đăng nhập"}</td>
                  <td><div className="admin-actions">
                    <button type="button" className="btn small" onClick={() => { const p = window.prompt(`Mật khẩu mới cho ${u.contact} (ít nhất 8 ký tự):`); if (p) update(u, { password: p }, "Đã đặt lại mật khẩu"); }}>Đặt lại mật khẩu</button>
                    {u.id !== user.id && <button type="button" className="btn small" title="Mọi trình duyệt đang đăng nhập tài khoản này phải đăng nhập lại" onClick={() => update(u, { signOut: true }, "Đã đăng xuất tài khoản này khỏi mọi thiết bị")}>Đăng xuất mọi nơi</button>}
                    {u.mfa && u.id !== user.id && <button type="button" className="btn small danger" title="Khi người này mất điện thoại và mã dự phòng" onClick={() => window.confirm(`Tắt xác thực 2 lớp của ${u.contact}? Chỉ làm khi người đó mất điện thoại và mã dự phòng.`) && update(u, { mfaOff: true }, "Đã tắt xác thực 2 lớp")}>Tắt 2 lớp</button>}
                    {u.role !== "admin" && <button type="button" className={u.disabled ? "btn small" : "btn small danger"} onClick={() => update(u, { disabled: !u.disabled }, u.disabled ? "Đã mở khoá" : "Đã khoá tài khoản")}>{u.disabled ? "Mở khoá" : "Khoá"}</button>}
                    {u.role !== "admin" && <button type="button" className="btn small danger" onClick={() => setRemoving(u)}>Xoá</button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <AdminActivity users={data?.users} />
      <AdminOps />
      {removing && (
        <ConfirmDialog
          title="Xoá tài khoản này?"
          body={`${removing.contact} sẽ không đăng nhập được nữa và mất số credit còn lại. Các kết quả đã tạo vẫn nằm trong dữ liệu nhưng không ai xem được.`}
          okLabel="Xoá tài khoản"
          onOk={() => remove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

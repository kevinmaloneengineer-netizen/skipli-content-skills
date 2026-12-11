import { useState } from "react";
import { Field, SubmitRow, useSubmitJob } from "../components/Form.tsx";
import SkillShell, { Notes } from "../components/SkillShell.tsx";
import { cx } from "../lib/cx.ts";

const PLATFORMS = ["Facebook", "TikTok", "Instagram", "Threads"];

export default function HashtagPage() {
  const [form, setForm] = useState({ business: "", area: "", audience: "" });
  const [platforms, setPlatforms] = useState(["Facebook", "TikTok"]);
  const [submit, busy, error] = useSubmitJob("hashtag");
  const set = (field: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const toggle = (p: string) => setPlatforms((list) => (list.includes(p) ? list.filter((x) => x !== p) : [...list, p]));

  return (
    <SkillShell id="hashtag">
      <form className="form-card" onSubmit={(e) => { e.preventDefault(); submit({ ...form, platforms }); }} noValidate>
        <Field label="Quán / sản phẩm của bạn">
          <input className="input-lg" value={form.business} onChange={set("business")} placeholder="Quán lẩu bò bình dân" autoComplete="off" required autoFocus />
        </Field>
        <div className="row">
          <Field label="Khu vực (tuỳ chọn)">
            <input value={form.area} onChange={set("area")} placeholder="Quận 3, TP.HCM" autoComplete="off" />
          </Field>
          <Field label="Khách hàng (tuỳ chọn)">
            <input value={form.audience} onChange={set("audience")} placeholder="Dân văn phòng, nhóm bạn trẻ" autoComplete="off" />
          </Field>
        </div>
        <div className="field">
          <span className="field-label">Nền tảng</span>
          <div className="flex flex-wrap gap-1.5">
            {PLATFORMS.map((p) => (
              <label key={p} className={cx("relative inline-flex cursor-pointer items-center rounded-full border px-[15px] py-2 text-[14px] font-medium [transition:background_.15s,color_.15s,border-color_.15s] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-[color:var(--tone,var(--ink))] [&_input]:absolute [&_input]:inset-0 [&_input]:m-0 [&_input]:cursor-pointer [&_input]:opacity-0", platforms.includes(p) ? "border-(--ink) bg-(--ink) text-(--paper)" : "border-(--line-strong) bg-(--field) hover:border-(--ink)")}>
                <input type="checkbox" checked={platforms.includes(p)} onChange={() => toggle(p)} />
                {p}
              </label>
            ))}
          </div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <SubmitRow busy={busy} label="Gợi ý hashtag" eta="dưới 1 phút" />
        <Notes items={["4 bộ hashtag: tiếp cận rộng, khách quanh khu vực, ngách dễ lên top, thương hiệu riêng.", "Khung giờ đăng là điểm khởi đầu để thử, xem bài nào chạy tốt rồi điều chỉnh."]} />
      </form>
    </SkillShell>
  );
}

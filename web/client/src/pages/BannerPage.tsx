import { useEffect, useRef, useState } from "react";

import { Field } from "../components/Form.tsx";
import SkillShell, { Notes } from "../components/SkillShell.tsx";
import FilePick from "../components/FilePick.tsx";
import { loadImage } from "../lib/image.ts";
import { getLang } from "../lib/i18n.js";
import { cx } from "../lib/cx.ts";
import { OPTIONS, TOOL_LAYOUT, TOOL_PREVIEW, option } from "../components/ui.ts";

/** An occasion button: a small gradient tile in the occasion's colours, then its name. */
const OCCASION = "flex cursor-pointer items-center gap-[9px] rounded-xl border-[1.5px] bg-(--field) px-2.5 py-2 text-left [font-family:inherit] [line-height:inherit] text-[13px] font-semibold text-(--ink) [&_span]:size-[22px] [&_span]:flex-none [&_span]:rounded-[7px] [&_span]:bg-[linear-gradient(135deg,var(--bn-a),var(--bn-b))] [&_span]:shadow-[inset_0_0_0_3px_color-mix(in_srgb,var(--bn-c)_70%,transparent)]";
import { LAYOUTS, OCCASIONS, SIZES, drawBanner } from "../lib/banner.ts";

const words = (id: string) => {
  const occ = OCCASIONS.find((x) => x.id === id) ?? OCCASIONS[0];
  return getLang() === "en" ? occ.en : occ.vi;
};

/** "Banner sự kiện và lễ": the occasion's colours and ornaments around the shop's dish photo and words. Free, in the browser. */
export default function BannerPage() {
  const [occasion, setOccasion] = useState("tet");
  const [size, setSize] = useState("post");
  const [layout, setLayout] = useState("frame");
  const [photoFile, setPhotoFile] = useState<any>(null);
  const [logoFile, setLogoFile] = useState<any>(null);
  const [photo, setPhoto] = useState<any>(null);
  const [logo, setLogo] = useState<any>(null);
  const [form, setForm] = useState(() => {
    const [headline, sub] = words("tet");
    return { headline, sub, offer: "", footer: "" };
  });
  const [seed, setSeed] = useState(7);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const canvas = useRef<any>(null);
  const set = (k: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const sizeRow = SIZES.find((s) => s[0] === size) ?? SIZES[0];

  // The canvas uses the page fonts: wait for them once, or the first drawing falls back to Georgia.
  useEffect(() => {
    Promise.all(["600 80px Fraunces", '500 40px "Be Vietnam Pro"', '700 40px "Be Vietnam Pro"'].map((f) => document.fonts?.load(f))).finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (!photoFile) return setPhoto(null);
    loadImage(photoFile).then(setPhoto, (e) => setError(e.message));
  }, [photoFile]);
  useEffect(() => {
    if (!logoFile) return setLogo(null);
    loadImage(logoFile).then(setLogo, (e) => setError(e.message));
  }, [logoFile]);

  useEffect(() => {
    if (!ready || !canvas.current) return;
    drawBanner(canvas.current, { occasion, size: [sizeRow[2], sizeRow[3]], layout, photo, logo, seed, ...form });
  }, [ready, occasion, size, layout, photo, logo, form, seed]); // eslint-disable-line react-hooks/exhaustive-deps

  function pick(id: string) {
    // Swap the suggested words only if the user has not written their own.
    const [oldHead, oldSub] = words(occasion);
    const [headline, sub] = words(id);
    setForm((f) => ({ ...f, headline: !f.headline || f.headline === oldHead ? headline : f.headline, sub: !f.sub || f.sub === oldSub ? sub : f.sub }));
    setOccasion(id);
  }

  function download() {
    const a = document.createElement("a");
    a.href = canvas.current.toDataURL("image/png");
    a.download = `banner-${occasion}-${size}.png`;
    a.click();
  }

  return (
    <SkillShell id="event-banner" wide>
      <div className={TOOL_LAYOUT}>
        <div className="form-card">
          <Field label="Dịp">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-[7px]" role="radiogroup">
              {OCCASIONS.map((o) => (
                <button key={o.id} type="button" role="radio" aria-checked={occasion === o.id} className={cx(OCCASION, occasion === o.id ? "border-(--tone) shadow-[0_0_0_3px_var(--tone-soft)]" : "border-(--line)")} style={{ "--bn-a": o.bg[0], "--bn-b": o.bg[1], "--bn-c": o.accent }} onClick={() => pick(o.id)}>
                  <span aria-hidden="true" />
                  {o.name}
                </button>
              ))}
            </div>
          </Field>
          <div className="field">
            <span className="field-label">Ảnh món (tuỳ chọn)</span>
            <FilePick accept="image/png,image/jpeg,image/webp" file={photoFile} onChange={setPhotoFile} placeholder="Chọn ảnh món hoặc ảnh quán" kind="image" />
          </div>
          <Field label="Bố cục">
            <div className={OPTIONS} role="radiogroup">
              {LAYOUTS.map(([id, name, hint]) => (
                <button key={id} type="button" role="radio" aria-checked={layout === id} disabled={id !== "text" && !photo} className={option(layout === id || (!photo && id === "text"))} onClick={() => setLayout(id)}>
                  <b>{name}</b>
                  <small>{id !== "text" && !photo ? "Cần ảnh món" : hint}</small>
                </button>
              ))}
            </div>
          </Field>
          <Field label="Câu chính"><input className="input-lg" value={form.headline} onChange={set("headline")} maxLength={60} autoComplete="off" /></Field>
          <Field label="Dòng phụ"><input value={form.sub} onChange={set("sub")} maxLength={100} autoComplete="off" /></Field>
          <div className="row">
            <Field label="Ưu đãi (tuỳ chọn)" hint="Chỉ ghi ưu đãi có thật."><input value={form.offer} onChange={set("offer")} placeholder="Giảm 10% hoá đơn từ 28/1 đến 5/2" maxLength={80} autoComplete="off" /></Field>
            <Field label="Chân banner (tuỳ chọn)"><input value={form.footer} onChange={set("footer")} placeholder="Phở Cali · 12 Lê Thánh Tôn, Q.1" maxLength={100} autoComplete="off" /></Field>
          </div>
          <div className="field">
            <span className="field-label">Logo (tuỳ chọn)</span>
            <FilePick accept="image/png,image/jpeg,image/webp" file={logoFile} onChange={setLogoFile} placeholder="Chọn logo quán" kind="image" />
          </div>
          <Notes items={["Miễn phí, không trừ credit. Banner vẽ ngay trên trình duyệt của bạn.", "Không thích vị trí hoạ tiết thì bấm Đổi hoạ tiết.", "Ảnh bìa Facebook để chữ bên trái, ảnh bên phải, tránh ảnh đại diện che chữ trên điện thoại."]} />
        </div>
        <aside className={TOOL_PREVIEW}>
          <div className="flex flex-wrap gap-[5px]" role="radiogroup" aria-label="Khổ ảnh">
            {SIZES.map(([id, name]) => (
              <button key={id} type="button" role="radio" aria-checked={size === id} className={cx("cursor-pointer rounded-full border px-[11px] py-1.5 [font-family:inherit] [line-height:inherit] text-[12.5px] font-semibold", size === id ? "border-(--tone) bg-(--tone) text-(--tone-on)" : "border-(--line-strong) bg-(--field) text-(--ink)")} onClick={() => setSize(String(id))}>{name}</button>
            ))}
          </div>
          <div className="grid place-items-center rounded-2xl bg-(--surface-2) p-2.5 [&_canvas]:h-auto [&_canvas]:max-h-[62vh] [&_canvas]:w-full [&_canvas]:rounded-lg [&_canvas]:object-contain [&_canvas]:shadow-[0_12px_28px_-16px_rgb(0_0_0/.45)]">
            <canvas ref={canvas} aria-label="Xem trước banner" />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="grid grid-cols-[auto_1fr] gap-2 [&_.btn]:justify-center">
            <button type="button" className="btn" onClick={() => setSeed((s) => s + 1)}>Đổi hoạ tiết</button>
            <button type="button" className="btn primary" onClick={download}>Tải PNG {sizeRow[2]}×{sizeRow[3]}</button>
          </div>
        </aside>
      </div>
    </SkillShell>
  );
}

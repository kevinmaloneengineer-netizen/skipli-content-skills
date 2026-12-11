import { useEffect, useRef, useState } from "react";

import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { Field, valueOf } from "../components/Form.tsx";
import type { FieldInput } from "../components/Form.tsx";
import SkillShell, { Notes } from "../components/SkillShell.tsx";
import FilePick from "../components/FilePick.tsx";
import MenuView, { menuText, parseMenu } from "../components/MenuView.tsx";
import { api } from "../lib/api.ts";
import { crop, loadImage } from "../lib/image.ts";
import { useCopy, useToast } from "../context/ToastContext.tsx";
import { getLang } from "../lib/i18n.js";
import { cx } from "../lib/cx.ts";
import { COLOR_PICK, COLOR_ROW, TOOL_LAYOUT, TOOL_PREVIEW, colorDot } from "../components/ui.ts";

/** A saved-menu chip; the selected one takes the tool's colour. */
const chip = (on: boolean) => cx("cursor-pointer rounded-full border px-[13px] py-1.5 [font-family:inherit] [line-height:inherit] text-[13.5px] font-semibold", on ? "border-(--tone) bg-(--tone) text-(--tone-on)" : "border-(--line-strong) bg-(--field) text-(--ink)");
/** A menu style card: a mini swatch of the paper over its name. */
const THEME = "grid cursor-pointer gap-[7px] rounded-[14px] border-[1.5px] bg-(--field) p-2 text-left [font-family:inherit] [line-height:inherit] text-[12.5px] text-(--ink)";
const SWATCH = "grid gap-1 rounded-[9px] bg-(--mb-paper) px-2 py-[9px] [&_i]:block [&_i]:h-[5px] [&_i]:rounded-[3px] [&_i]:bg-(--mb-ink) [&_i]:opacity-55 [&_i:first-child]:mx-auto [&_i:first-child]:mt-0 [&_i:first-child]:mb-[3px] [&_i:first-child]:h-1.5 [&_i:first-child]:w-[60%] [&_i:first-child]:bg-(--menu-accent) [&_i:first-child]:opacity-100";
/** The print / web preview switch. */
const tab = (on: boolean) => cx("cursor-pointer rounded-[9px] border-0 p-2 [font-family:inherit] [line-height:inherit] text-[13.5px] font-semibold", on ? "bg-(--surface) text-(--ink) shadow-[0_1px_3px_rgb(0_0_0/.12)]" : "bg-transparent text-(--muted)");

const THEMES = [
  ["cream", "Kem cổ điển", "#c2451f"],
  ["noir", "Đen sang trọng", "#d4a64a"],
  ["garden", "Xanh vườn", "#2e6b4f"],
  ["street", "Phố đỏ", "#d23a2a"],
];
const COLORS = ["#c2451f", "#d4a64a", "#2e6b4f", "#d23a2a", "#2f5bd3", "#7d3a6c", "#1c1a16"];
const SAMPLE = `# Món chính
Phở bò tái - 65.000đ - Nước dùng hầm xương 12 tiếng, bánh phở tươi *
Phở gà ta - 60.000đ
Bún bò Huế - 65.000đ - Cay nhẹ, có chả cua

# Món thêm
Quẩy - 10.000đ
Trứng chần - 8.000đ

# Đồ uống
Trà đá - 5.000đ
Cà phê sữa đá - 25.000đ`;
// The English interface starts from a US menu.
const SAMPLE_EN = `# Pizza
Deep dish sausage - $32 - Wisconsin mozzarella, chunky tomato *
Tavern thin crust - $19 - Cracker-thin, cut in squares
Italian beef pizza - $24 - Giardiniera, sweet peppers

# Sides
Garlic knots - $7
Caesar salad - $9

# Drinks
Fountain soda - $3
Iced tea - $3`;
const START = getLang() === "en" ? SAMPLE_EN : SAMPLE;
const LOGO_MAX = 120_000; // characters of the data URL, the same cap as the server
const EMPTY = { name: "", tagline: "", note: "", contact: "", theme: "cream", color: "#c2451f", logo: "" };
const link = (id: string) => `${window.location.origin}/m/${id}`;

/** "Menu in & menu điện tử": one menu, printed on A4 (PDF) and as a phone page guests open from a QR code. Free. */
export default function MenuBoardPage() {
  const toast = useToast();
  const copy = useCopy();
  const [info, setInfo] = useState(EMPTY);
  const [text, setText] = useState(START);
  const [logoFile, setLogoFile] = useState<any>(null);
  const [view, setView] = useState("print");
  const [saved, setSaved] = useState<any[]>([]); // the account's menus
  const [id, setId] = useState<any>(null); // the menu being edited (null = new)
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState("");
  // "Chụp menu giấy": the photo is read on the server (1 credit); the old text stays one click away.
  const scanRef = useRef<any>(null);
  const [scanning, setScanning] = useState(false);
  const [beforeScan, setBeforeScan] = useState<any>(null);
  async function scanMenu(file: Blob | MediaSource | undefined) {
    if (!file) return;
    setScanning(true);
    try {
      const img = await loadImage(file);
      const dataUrl = crop(img, 0, 0, img.naturalWidth, img.naturalHeight, 2000, "image/jpeg"); // big enough for small print
      const { text: read } = await api("/menus/scan", { method: "POST", body: { dataUrl } });
      setBeforeScan(text);
      setText(read);
      toast(`Đã đọc ${parseMenu(read).reduce((a, s) => a + s.items.length, 0)} món từ ảnh. Kiểm tra lại tên và giá trước khi lưu.`);
    } catch (e: any) {
      toast(e.message, { kind: "error" });
    } finally {
      setScanning(false);
      if (scanRef.current) scanRef.current.value = "";
    }
  }
  const set = (k: string) => (e: FieldInput) => setInfo((f) => ({ ...f, [k]: valueOf(e) }));
  const sections = parseMenu(text, getLang() === "en" ? "Must try" : "Nên thử");
  const menu = { ...info, sections };
  const count = sections.reduce((a, s) => a + s.items.length, 0);
  const sheet = useRef<any>(null);

  useEffect(() => {
    api("/menus").then(({ menus }) => setSaved(menus), () => {});
  }, []);

  // The logo is kept inside the menu (small picture), so the online page needs no upload that expires. It must
  // fit the server's cap (LOGO_MAX): a photo-like logo is too big as a 256 px PNG, so smaller sizes and WebP
  // (keeps transparency) are tried until one fits.
  useEffect(() => {
    if (!logoFile) return;
    loadImage(logoFile).then(
      (img) => {
        const tries: [number, string][] = [[256, "image/png"], [256, "image/webp"], [192, "image/png"], [192, "image/webp"], [160, "image/jpeg"]];
        const logo = tries.map(([size, type]) => crop(img, 0, 0, img.naturalWidth, img.naturalHeight, size, type)).find((d) => d.length <= LOGO_MAX);
        if (!logo) return toast("Logo quá chi tiết, hãy dùng ảnh logo đơn giản hơn (PNG nền trong suốt).", { kind: "error" });
        setInfo((f) => ({ ...f, logo }));
      },
      (e) => toast(e.message, { kind: "error" }),
    );
  }, [logoFile]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!id) return setQr("");
    QRCode.toDataURL(link(id), { errorCorrectionLevel: "M", margin: 2, width: 600, color: { dark: "#1c1a16", light: "#ffffff" } }).then(setQr, () => setQr(""));
  }, [id]);

  function open(m: any) {
    setId(m.id);
    setInfo({ ...EMPTY, ...m.menu, sections: undefined });
    setText(menuText(m.menu.sections));
    setLogoFile(null);
  }
  function startNew() {
    setId(null);
    setInfo(EMPTY);
    setText("");
    setLogoFile(null);
  }

  async function save() {
    if (!count) return toast("Nhập ít nhất một món", { kind: "error" });
    setBusy(true);
    try {
      const body = { ...info, sections };
      const out = id ? await api(`/menus/${id}`, { method: "PUT", body }) : await api("/menus", { method: "POST", body });
      setId(out.menu.id);
      setSaved((list) => [out.menu, ...list.filter((m) => m.id !== out.menu.id)]);
      setView("web");
      toast(id ? "Đã cập nhật menu điện tử. Mã QR cũ vẫn dùng được." : "Đã tạo menu điện tử");
    } catch (e: any) {
      toast(e.message, { kind: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!id || !window.confirm("Xoá menu này? Link và mã QR của nó sẽ không mở được nữa.")) return;
    try {
      await api(`/menus/${id}`, { method: "DELETE" });
      setSaved((list) => list.filter((m) => m.id !== id));
      startNew();
      toast("Đã xoá menu");
    } catch (e: any) {
      toast(e.message, { kind: "error" });
    }
  }

  function print() {
    if (!count) return toast("Nhập ít nhất một món", { kind: "error" });
    document.documentElement.classList.add("printing-menu");
    const done = () => {
      document.documentElement.classList.remove("printing-menu");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  function downloadQr() {
    const a = document.createElement("a");
    a.href = qr;
    a.download = "qr-menu.png";
    a.click();
  }

  return (
    <SkillShell id="menu-board" wide>
      <div className={TOOL_LAYOUT}>
        <div className="form-card">
          {saved.length > 0 && (
            <div className="mb-1 grid gap-2">
              <span className="field-label">Menu đã lưu</span>
              <div className="flex flex-wrap gap-1.5">
                {saved.map((m) => (
                  <button key={m.id} type="button" className={chip(m.id === id)} onClick={() => open(m)}>{m.title}</button>
                ))}
                <button type="button" className={cx(chip(!id), "border-dashed")} onClick={startNew}>+ Menu mới</button>
              </div>
            </div>
          )}
          <div className="row">
            <Field label="Tên quán"><input className="input-lg" value={info.name} onChange={set("name")} placeholder="Phở Cali" maxLength={60} autoComplete="off" /></Field>
            <Field label="Dòng giới thiệu (tuỳ chọn)"><input value={info.tagline} onChange={set("tagline")} placeholder="Phở nấu chậm, tươi mỗi ngày" maxLength={120} autoComplete="off" /></Field>
          </div>
          <div className="mx-0 mt-0 mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] bg-(--ok-soft) px-3 py-2.5 [&_small]:flex-[1_1_260px] [&_small]:text-(--muted)">
            <button type="button" className="btn small" onClick={() => scanRef.current?.click()} disabled={scanning}>{scanning ? "Đang đọc menu…" : "Chụp menu giấy"}</button>
            <small>AI đọc tên món và giá từ ảnh menu hoặc bảng giá, điền sẵn vào ô bên dưới. 1 credit, không đọc được thì không trừ.</small>
            {beforeScan != null && !scanning && <button type="button" className="btn small ghost" onClick={() => { setText(beforeScan); setBeforeScan(null); }}>Hoàn tác</button>}
            <input ref={scanRef} type="file" accept="image/png,image/jpeg,image/webp" capture="environment" hidden onChange={(e) => scanMenu(e.target.files?.[0])} />
          </div>
          <Field label={`Món (${count})`} hint='Dòng bắt đầu bằng # là tên nhóm. Mỗi món một dòng: Tên món - giá - mô tả. Thêm " *" ở cuối để gắn nhãn Nên thử.'>
            <textarea className="[font:500_14px/1.6_ui-monospace,'SF_Mono',Menlo,monospace]!" rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder={START} spellCheck={false} />
          </Field>
          <div className="row">
            <Field label="Ghi chú cuối menu (tuỳ chọn)"><input value={info.note} onChange={set("note")} placeholder="Giá đã gồm VAT" maxLength={200} autoComplete="off" /></Field>
            <Field label="Địa chỉ, điện thoại (tuỳ chọn)"><input value={info.contact} onChange={set("contact")} placeholder="12 Lê Thánh Tôn, Q.1 · 0909 123 456" maxLength={160} autoComplete="off" /></Field>
          </div>
          <Field label="Kiểu menu">
            <div className="grid grid-cols-4 gap-2 mid:grid-cols-2" role="radiogroup">
              {THEMES.map(([tid, name, accent]) => (
                <button key={tid} type="button" role="radio" aria-checked={info.theme === tid} className={cx(THEME, `theme-${tid}`, info.theme === tid ? "border-(--tone) shadow-[0_0_0_3px_var(--tone-soft)]" : "border-(--line)")} onClick={() => setInfo((f) => ({ ...f, theme: tid, color: accent }))}>
                  <span className={SWATCH} style={{ "--menu-accent": accent }}><i /><i /><i /></span>
                  <b>{name}</b>
                </button>
              ))}
            </div>
          </Field>
          <Field label="Màu nhấn">
            <div className={COLOR_ROW}>
              {COLORS.map((c) => (
                <button key={c} type="button" className={colorDot(c === info.color)} style={{ background: c }} onClick={() => setInfo((f) => ({ ...f, color: c }))} aria-label={`Màu ${c}`} />
              ))}
              <label className={COLOR_PICK} title="Màu khác"><input type="color" value={info.color} onChange={set("color")} />+</label>
            </div>
          </Field>
          <div className="field">
            <span className="field-label">Logo (tuỳ chọn)</span>
            <FilePick accept="image/png,image/jpeg,image/webp" file={logoFile} onChange={(f: File | null) => { setLogoFile(f); if (!f) setInfo((x) => ({ ...x, logo: "" })); }} placeholder={info.logo ? "Đang dùng logo đã lưu, chọn để đổi" : "Chọn logo quán"} kind="image" />
          </div>
          <Notes items={["Miễn phí, không trừ credit.", "Menu điện tử có link cố định: sửa giá hay thêm món rồi bấm Cập nhật, mã QR đã in vẫn mở đúng menu mới.", "Bản in: bấm In / Lưu PDF, chọn khổ A4. Menu dài tự sang trang thứ hai."]} />
        </div>

        <aside className={cx(TOOL_PREVIEW, "[&>.btn]:w-full [&>.btn]:justify-center")}>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-(--surface-2) p-1" role="tablist">
            <button type="button" role="tab" aria-selected={view === "print"} className={tab(view === "print")} onClick={() => setView("print")}>Menu in (A4)</button>
            <button type="button" role="tab" aria-selected={view === "web"} className={tab(view === "web")} onClick={() => setView("web")}>Menu điện tử</button>
          </div>
          {view === "print" ? (
            <>
              <div className="@container relative aspect-[210/297] overflow-x-hidden overflow-y-auto rounded-md bg-[#e9e4da] shadow-[inset_0_0_0_1px_var(--line)]" ref={sheet}>
                <div className="w-[794px] origin-top-left [transform:scale(calc(100cqw/794px))] not-supports-[container-type:inline-size]:[transform:scale(.48)]">
                  <MenuView menu={menu} mode="print" />
                </div>
              </div>
              <button type="button" className="btn primary" onClick={print}>In / Lưu PDF</button>
            </>
          ) : (
            <>
              <div className="w-[290px] justify-self-center rounded-[38px] bg-[#1c1a16] p-2.5 shadow-[0_24px_48px_-24px_rgb(0_0_0/.6)]">
                <div className="h-[560px] overflow-auto rounded-[29px] [scrollbar-width:none]">
                  <MenuView menu={menu} mode="web" />
                </div>
              </div>
              <button type="button" className="btn primary" onClick={save} disabled={busy}>{busy ? "Đang lưu…" : id ? "Cập nhật menu điện tử" : "Lưu và tạo link menu"}</button>
              {id && (
                <div className="grid grid-cols-[96px_1fr] items-center gap-3 rounded-[14px] bg-(--surface-2) p-2.5 [&_img]:size-24 [&_img]:rounded-lg [&_img]:bg-white">
                  {qr && <img src={qr} alt="Mã QR mở menu" />}
                  <div>
                    <a className="block text-[13.5px] font-semibold break-all text-(--ink)" href={link(id)} target="_blank" rel="noreferrer">{link(id).replace(/^https?:\/\//, "")}</a>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button type="button" className="btn small" onClick={() => copy(link(id))}>Sao chép link</button>
                      <button type="button" className="btn small" onClick={downloadQr} disabled={!qr}>Tải mã QR</button>
                      <button type="button" className="btn small text-(--err)!" onClick={remove}>Xoá</button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </aside>
      </div>
      {/* What the printer gets: the A4 menu alone, full size (see .printing-menu in the CSS). */}
      {createPortal(
        <div className="mb-print-only" aria-hidden="true">
          <MenuView menu={menu} mode="print" />
        </div>,
        document.body,
      )}
    </SkillShell>
  );
}

import type { ChangeEvent, FormEvent } from "react";
import { useEffect, useRef, useState } from "react";

import { Field, Segmented, SubmitRow, useSubmitJob, valueOf } from "../components/Form.tsx";
import type { FieldInput } from "../components/Form.tsx";
import { GpuCard, PhotoPick, PhotosPick } from "../components/GpuCard.tsx";
import SkillShell, { Notes } from "../components/SkillShell.tsx";
import { api } from "../lib/api.ts";
import { cutGrid, loadImage, upload } from "../lib/image.ts";
import { uploadAudio } from "../lib/api.ts";
import { useDrop } from "../lib/drop.ts";
import FilePick from "../components/FilePick.tsx";
import FromBanner from "../components/FromBanner.tsx";
import { dataUrlFromImage, firstPost, useFromJob } from "../lib/handoff.ts";
import MapLinkField from "../components/MapLinkField.tsx";
import TemplateTexts from "../components/TemplateTexts.tsx";
import { DISH_TEMPLATES, FEATURED, OFFER_TEMPLATES, SAMPLE_VERSION, TEMPLATES, sampleOf } from "../lib/videoTemplates.ts";
import { cx } from "../lib/cx.ts";

const MODES = { slideshow: "Trình chiếu ảnh", topic: "Kịch bản tự do", storyboard: "Story Board", story: "Kể chuyện" };
const SLIDE_SECONDS = { 15: "15 giây", 30: "30 giây" };
const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** One template: its sample as a 9:16 thumbnail that plays on hover (the picked one plays on the big screen). */
function TemplateCard({ id, title, on, onPick }: { id: string; title?: any; on?: any; onPick: (...args: any[]) => any; }) {
  const ref = useRef<any>(null);
  const [hover, setHover] = useState(false);
  const live = hover && !on && !calm();
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (live) v.play().catch(() => {});
    else {
      v.pause();
      v.currentTime = 0;
    }
  }, [live]);
  return (
    <button type="button" role="radio" aria-checked={on} className={cx("group grid cursor-pointer gap-[7px] border-0 bg-transparent p-0 text-left [font:inherit] text-(--ink) [&_b]:text-[13.5px] [&_b]:leading-[1.3]", on && "[&_b]:text-(--tone)")} onClick={onPick} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}>
      <span className={cx("relative block aspect-[9/16] overflow-hidden rounded-[14px] bg-[#111] [transition:transform_.2s_ease,box-shadow_.2s_ease] group-hover:[transform:translateY(-3px)] [&_video]:block [&_video]:size-full [&_video]:object-cover", on ? "shadow-[0_0_0_3px_var(--tone),0_14px_26px_-16px_rgb(0_0_0/.45)]" : "shadow-[0_0_0_1.5px_var(--line)] group-hover:shadow-[0_0_0_1.5px_var(--line-strong),0_14px_26px_-16px_rgb(0_0_0/.45)]")}>
        <video ref={ref} src={`${sampleOf(id)}.mp4?v=${SAMPLE_VERSION}`} poster={`${sampleOf(id)}.jpg?v=${SAMPLE_VERSION}`} muted loop playsInline preload="none" aria-hidden="true" />
        {on && <i className="absolute top-[7px] right-[7px] grid size-[22px] place-items-center rounded-full bg-(--tone) [font:700_12px_var(--text)] text-white not-italic" aria-hidden="true">✓</i>}
        {FEATURED.has(id) && <em className="tpl-hot">Nổi bật</em>}
      </span>
      <b>{title}</b>
    </button>
  );
}

/** All templates as a gallery on the left; the picked one plays on a big screen beside it. */
function TemplatePicker({ value, onChange }: { value?: any; onChange: (...args: any[]) => any; }) {
  const shown = TEMPLATES.find(([id]) => id === value) ?? TEMPLATES[0];
  const still = calm();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(260px,340px)] [align-items:start] gap-[22px] [@media(max-width:720px)]:grid-cols-[1fr]">
      <div className="grid grid-cols-4 gap-x-2.5 gap-y-3 [@media(max-width:720px)]:grid-cols-3" role="radiogroup" aria-label="Mẫu video">
        {TEMPLATES.map(([id, title]) => (
          <TemplateCard key={id} id={id} title={title} on={value === id} onPick={() => onChange(id)} />
        ))}
      </div>
      <figure className="sticky top-[84px] m-0 grid gap-2.5 [@media(max-width:720px)]:static [@media(max-width:720px)]:[order:-1] [@media(max-width:720px)]:w-[min(260px,72%)] [@media(max-width:720px)]:justify-self-center [&_video]:block [&_video]:aspect-[9/16] [&_video]:w-full [&_video]:rounded-[22px] [&_video]:bg-[#111] [&_video]:object-cover [&_video]:shadow-[0_0_0_6px_#1c1a16,0_24px_48px_-20px_rgb(0_0_0/.55)]">
        <video key={shown[0]} src={`${sampleOf(shown[0])}-hd.mp4?v=${SAMPLE_VERSION}`} poster={`${sampleOf(shown[0])}-hd.jpg?v=${SAMPLE_VERSION}`} muted loop playsInline autoPlay={!still} controls={still} aria-label={`Video mẫu: ${shown[1]}`} />
        <figcaption className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 px-1 pt-1 pb-0 [&_b]:text-[15px] [&_small]:col-span-full [&_small]:text-[12.5px] [&_small]:leading-[1.4] [&_small]:text-(--muted)">
          <span className="flex-none rounded-full bg-(--tone-soft) px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-(--tone)">Video mẫu</span>
          <b>{shown[1]}</b>
          <small>{shown[2]}</small>
        </figcaption>
      </figure>
    </div>
  );
}

const STYLES = { real: "Chân thực", cinematic: "Điện ảnh", anime: "Anime", pixar: "Hoạt hình 3D", clay: "Đất sét", cyberpunk: "Cyberpunk" };
const TONES = { warm: "Nhẹ nhàng", fun: "Vui nhộn", emotional: "Cảm động", dramatic: "Kịch tính", inspiring: "Truyền cảm hứng" };
const RATIOS = { "9:16": "Dọc 9:16", "16:9": "Ngang 16:9", "1:1": "Vuông 1:1" };
const VOICES = { female: "Giọng nữ", male: "Giọng nam" };
const AUDIO = { voice: "Giọng đọc", music: "Nhạc nền không lời" };
const KINDS = { story: "Có người dẫn", showcase: "Showcase món ăn và quán" };
const SECONDS = { 15: "15 giây", 30: "30 giây", 45: "45 giây", 60: "60 giây" };
const NARRATOR = { 0: "0%", 20: "20%", 40: "40%", 60: "60%", 100: "100%" };
const MAX_WORDS = 350;

function StoryboardPick({ panels, onChange }: { panels?: any; onChange: (...args: any[]) => any; }) {
  const [img, setImg] = useState<any>(null);
  const [grid, setGrid] = useState({ rows: "2", cols: "5", trim: true });
  const [error, setError] = useState("");

  useEffect(() => {
    if (img) onChange(cutGrid(img, Number(grid.rows), Number(grid.cols), grid.trim ? 0.14 : 0));
  }, [img, grid]); // eslint-disable-line react-hooks/exhaustive-deps

  const drop = useDrop({ accept: "image/png,image/jpeg,image/webp", onFiles: ([f]) => use(f), onReject: setError });
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await use(file);
  }
  async function use(file: Blob | MediaSource) {
    if (!file) return;
    setError("");
    try {
      setImg(await loadImage(file));
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="field">
      <span className="field-label">Ảnh storyboard</span>
      <label className={drop.over ? "drop is-over" : "drop"} {...drop.props}>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} />
        <span>{drop.over ? "Thả ảnh vào đây" : img ? "Chọn ảnh khác" : "Chọn hoặc kéo thả ảnh storyboard (một ảnh gồm nhiều ô)"}</span>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {img && (
        <>
          <div className="flex flex-wrap items-center gap-3.5 text-[13.5px] font-semibold [&_.check]:flex [&_.check]:items-center [&_.check]:gap-1.5 [&_.check_input]:w-auto [&_select]:ml-1.5 [&_select]:w-auto [&_select]:px-2.5 [&_select]:py-1.5">
            <label>Số hàng <select value={grid.rows} onChange={(e) => setGrid((g) => ({ ...g, rows: e.target.value }))}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
            <label>Số cột <select value={grid.cols} onChange={(e) => setGrid((g) => ({ ...g, cols: e.target.value }))}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select></label>
            <label className="check"><input type="checkbox" checked={grid.trim} onChange={(e) => setGrid((g) => ({ ...g, trim: e.target.checked }))} /> Bỏ dòng chữ dưới mỗi ô</label>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2 [&_button]:absolute [&_button]:top-1 [&_button]:right-1 [&_button]:size-[22px] [&_button]:cursor-pointer [&_button]:rounded-full [&_button]:border-0 [&_button]:bg-[rgb(0_0_0/.55)] [&_button]:leading-none [&_button]:text-white [&_figcaption]:absolute [&_figcaption]:top-1.5 [&_figcaption]:left-1.5 [&_figcaption]:rounded-full [&_figcaption]:bg-(--tone) [&_figcaption]:px-[7px] [&_figcaption]:py-px [&_figcaption]:[font:700_11px_var(--text)] [&_figcaption]:text-(--tone-on) [&_figure]:relative [&_figure]:m-0 [&_img]:block [&_img]:aspect-[3/4] [&_img]:w-full [&_img]:rounded-[10px] [&_img]:border [&_img]:border-(--line) [&_img]:object-cover">
            {panels.map((p: any, i: any) => (
              <figure key={i}>
                <img src={p} alt={`Cảnh ${i + 1}`} />
                <figcaption>{i + 1}</figcaption>
                <button type="button" aria-label={`Bỏ cảnh ${i + 1}`} onClick={() => onChange(panels.filter((_: any, k: any) => k !== i))}>×</button>
              </figure>
            ))}
          </div>
          <small>{panels.length} cảnh, mỗi cảnh khoảng 8 giây. Bấm × để bỏ ô không dùng.</small>
        </>
      )}
    </div>
  );
}

export default function VideoPage() {
  const [gpu, setGpu] = useState<any>(null);
  const [mode, setMode] = useState("slideshow"); // photo show of the dishes and the place: the most asked for
  const [form, setForm] = useState({ topic: "", narration: "", brief: "", seconds: "30", style: "real", tone: "warm", ratio: "9:16", voice: "female", narratorPct: "20", audio: "voice", kind: "story", name: "", city: "", address: "", phone: "", layout: "top3", review: true, dishes: "", offer: "", texts: {}, tagline: "", mapLink: "" });
  const [mapReady, setMapReady] = useState(false); // the Google Maps link was read (the "Chỉ đường" template)
  const [logo, setLogo] = useState<any>(null);
  const [photos, setPhotos] = useState<any[]>([]); // real photos for a slideshow
  const [photo, setPhoto] = useState<any>(null);
  useEffect(() => {
    if (mode === "slideshow") setForm((f) => ({ ...f, seconds: f.seconds === "30" && f.topic ? f.seconds : "15" })); // slideshows default to 15 s
  }, [mode]);
  const [panels, setPanels] = useState<any[]>([]);
  const [ownVoice, setOwnVoice] = useState<any>(null); // the viewer's own narration, instead of the AI voice
  const [voiceError, setVoiceError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState("");
  const [submit, busy, error] = useSubmitJob("video");
  // "Làm tiếp": a fixed dish photo opens a slideshow with it; a written post becomes the script's idea.
  const from = useFromJob();
  useEffect(() => {
    if (!from) return;
    if (from.type === "photo-fix" && from.photos?.fixed) {
      setMode("slideshow");
      setForm((f) => ({ ...f, topic: from.input?.label || f.topic, seconds: "15" }));
      dataUrlFromImage(from.photos.fixed).then((d) => setPhotos([d]), () => {});
    } else if (["write", "gbp-post", "weather-post", "story-behind", "dish-riddle", "menu", "livestream"].includes(from.type)) {
      setMode("topic");
      setForm((f) => ({ ...f, topic: (from.input?.topic || from.input?.dish || from.input?.promote || from.title).slice(0, 300), brief: firstPost(from).slice(0, 2000) }));
    }
  }, [from]);
  const set = (field: string) => (e: FieldInput) => setForm((f) => ({ ...f, [field]: valueOf(e) }));
  const words = form.narration.split(/\s+/).filter(Boolean).length;

  useEffect(() => {
    api("/video/worker").then(setGpu, () => setGpu({ ok: false, configured: false, error: "Không gọi được máy chủ" }));
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError("");
    if (mode === "storyboard" && panels.length < 2) return setLocalError("Chọn ảnh storyboard có ít nhất 2 ô");
    if (mode === "slideshow" && form.layout === "map" && !mapReady) return setLocalError("Mẫu Chỉ đường cần link Google Maps của quán (đợi dòng \"Đã đọc được vị trí quán\" hiện ra)");
    setUploading(true);
    try {
      const input: Record<string, any> = { mode, ...form, audio: mode === "story" ? "voice" : form.audio, seconds: Number(form.seconds), narratorPct: Number(form.narratorPct) };
      if (mode === "storyboard") input.panelIds = await Promise.all(panels.map(upload));
      if (ownVoice && (mode === "slideshow" || input.audio === "voice")) {
        const up = await uploadAudio(ownVoice, mode === "slideshow" ? "music" : "voice");
        input.audioId = up.id;
        if (mode !== "slideshow") input.seconds = Math.round(up.seconds); // a narrated video lasts as long as the recording
      }
      else if (mode === "slideshow") {
        if (logo) input.logoId = await upload(logo);
        if (photos.length) input.photoIds = await Promise.all(photos.map(upload));
      }
      else if (photo) input.referenceImageId = await upload(photo);
      await submit(input);
    } catch (err: any) {
      setLocalError(err.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <SkillShell id="video">
      <GpuCard status={gpu} onChange={setGpu} />
      <form className="form-card" onSubmit={onSubmit} noValidate>
        <FromBanner job={from} />
        <div className="field">
          <span className="field-label">Cách làm video</span>
          <Segmented name="mode" label="Cách làm video" options={MODES} value={mode} onChange={setMode} />
        </div>

        {mode === "topic" && (
          <>
            <Field label="Chủ đề video" hint="Viết ngắn gọn, AI tự viết từng cảnh.">
              <input className="input-lg" value={form.topic} onChange={set("topic")} placeholder="3 mẹo giúp quán ăn đông khách hơn" autoComplete="off" required autoFocus />
            </Field>
            <div className="field">
              <span className="field-label">Độ dài</span>
              <Segmented name="seconds" label="Độ dài" options={SECONDS} value={form.seconds} onChange={set("seconds")} />
            </div>
            <PhotoPick label="Ảnh nhân vật hoặc sản phẩm (tuỳ chọn)" hint="Giúp nhân vật/sản phẩm giống nhau ở các cảnh." value={photo} onChange={setPhoto} />
          </>
        )}

        {mode === "storyboard" && (
          <>
            <StoryboardPick panels={panels} onChange={setPanels} />
            <Field label="Câu chuyện nói về gì" hint="AI viết lời thoại cho từng ô theo đúng thứ tự.">
              <input value={form.topic} onChange={set("topic")} placeholder="Người cha lặng lẽ hy sinh để con được đi học" autoComplete="off" required />
            </Field>
          </>
        )}

        {mode === "story" && (
          <>
            <Field label={`Lời kể (${words}/${MAX_WORDS} từ)`} hint="Chỉ dán lời kể, không mô tả cảnh. AI giữ nguyên từng chữ và tự chia cảnh.">
              <textarea rows={7} value={form.narration} onChange={set("narration")} placeholder="Sau đây tôi xin kể cho bạn câu chuyện về cô bạn hàng xóm dễ mến…" required autoFocus />
            </Field>
            <PhotoPick label="Ảnh người kể chuyện (tuỳ chọn)" hint="Ảnh chân dung rõ mặt, nhìn thẳng." value={photo} onChange={setPhoto} />
            <div className="field">
              <span className="field-label">Tỉ lệ cảnh có người kể</span>
              <Segmented name="narratorPct" label="Tỉ lệ cảnh có người kể" options={NARRATOR} value={form.narratorPct} onChange={set("narratorPct")} />
            </div>
          </>
        )}

        {mode === "slideshow" && (
          <>
            <Field label="Quán và món ăn" hint="Video chiếu ảnh tĩnh: bên ngoài quán, bên trong quán, bàn đầy món, món đặc trưng chụp tầm trung và cận cảnh. Không người, không xe, không chữ, có nhạc nhẹ.">
              <input className="input-lg" value={form.topic} onChange={set("topic")} placeholder="Texas BBQ restaurant in Austin: brisket, ribs, mac and cheese" autoComplete="off" required autoFocus />
            </Field>
            <Field label="Món hoặc không gian muốn có (tuỳ chọn)">
              <textarea rows={2} value={form.brief} onChange={set("brief")} placeholder="Brisket cắt lát, sườn heo sốt BBQ, lò hun khói, phòng ăn gỗ ấm cúng, mặt tiền lúc hoàng hôn" />
            </Field>
            <div className="field">
              <span className="field-label">Mẫu video</span>
              <TemplatePicker value={form.layout} onChange={set("layout")} />
              <small>Bấm vào mẫu để xem video mẫu trên màn hình lớn và chọn mẫu đó. Ảnh đứng yên, chỉ có hiệu ứng trượt và chuyển cảnh. Điền tên quán để có tên và địa chỉ ở cảnh cuối; mẫu Ghép ảnh còn mở đầu bằng ô tìm kiếm.</small>
            </div>
            {DISH_TEMPLATES[form.layout as keyof typeof DISH_TEMPLATES] && (
              <Field label={DISH_TEMPLATES[form.layout as keyof typeof DISH_TEMPLATES]} hint="Viết dạng: Tên món - giá. Không ghi giá thì video không hiện giá. Để trống thì AI tự chọn món, không ghi giá.">
                <textarea rows={4} value={form.dishes} onChange={set("dishes")} placeholder={"Beef pho - $14.95\nBanh mi - $9.50\nSpring rolls - $7"} />
              </Field>
            )}
            {OFFER_TEMPLATES.has(form.layout) && (
              <Field label="Câu ưu đãi (bắt buộc)" hint="Chỉ ghi ưu đãi có thật, video không tự thêm ưu đãi nào.">
                <input value={form.offer} onChange={set("offer")} placeholder="Free spring rolls with any 2 bowls of pho" maxLength={120} required />
              </Field>
            )}
            {form.layout === "map" && <MapLinkField value={form.mapLink} onChange={set("mapLink")} onReady={setMapReady} />}
            {form.layout !== "single" && <TemplateTexts layout={form.layout} texts={form.texts} onTexts={set("texts")} tagline={form.tagline} onTagline={set("tagline")} />}
            <label className="check-row">
              <input type="checkbox" checked={form.review} onChange={(e) => setForm((f) => ({ ...f, review: e.target.checked }))} />
              <span>Duyệt ảnh trước khi dựng video (vẽ lại hoặc thay ảnh chưa ưng)</span>
            </label>
            <div className="field">
              <span className="field-label">Âm thanh của bạn (tuỳ chọn)</span>
              <FilePick accept="audio/*,video/mp4" file={ownVoice} onChange={setOwnVoice} placeholder="Chọn nhạc hoặc giọng đọc (MP3, M4A, WAV)" kind="audio" clearLabel="Bỏ file, dùng nhạc nền tự tạo" />
              <small>Bài dài cũng được: video dùng đoạn đầu, cắt vừa độ dài video và nhỏ dần ở cuối. Ngắn hơn video thì phát lặp lại. Chỉ dùng nhạc bạn có quyền sử dụng.</small>
            </div>
            <PhotosPick label="Ảnh thật của quán (tuỳ chọn)" hint={["top3", "menu", "spotlight", "chalk"].includes(form.layout) ? "Ảnh món ăn xếp đúng thứ tự các món đã nhập ở trên. AI chỉ vẽ phần còn thiếu." : "Ảnh món ăn, bên trong hoặc bên ngoài quán. AI chỉ vẽ thêm cho đủ số ảnh; đủ ảnh thì không vẽ."} value={photos} onChange={setPhotos} max={form.layout !== "single" || Number(form.seconds) === 30 ? 6 : 5} />
            <fieldset className="slide-card-fields">
              <legend>Thông tin quán ở ảnh đầu (tuỳ chọn)</legend>
              <p className="hint">Hiện trên ảnh đầu tiên như bìa video. Để trống tên quán thì video chỉ có ảnh.</p>
              <div className="row">
                <Field label="Tên quán">
                  <input value={form.name} onChange={set("name")} placeholder="Phở Cali" autoComplete="off" maxLength={60} />
                </Field>
                <Field label="Thành phố, bang">
                  <input value={form.city} onChange={set("city")} placeholder="Milwaukee, Wisconsin" autoComplete="off" maxLength={60} />
                </Field>
              </div>
              <div className="row">
                <Field label="Địa chỉ (mỗi dòng một ý)">
                  <textarea rows={2} value={form.address} onChange={set("address")} placeholder={"4756 S 27th St\nMilwaukee, WI 53221"} maxLength={160} />
                </Field>
                <Field label="Số điện thoại">
                  <input value={form.phone} onChange={set("phone")} placeholder="(414) 282-8090" autoComplete="off" maxLength={30} />
                </Field>
              </div>
              <PhotoPick label="Logo quán" hint="Ảnh vuông, nền trắng hoặc trong suốt là đẹp nhất." value={logo} onChange={setLogo} png />
            </fieldset>
            <div className="row">
              <div className="field">
                <span className="field-label">Độ dài</span>
                <Segmented name="slideSeconds" label="Độ dài" options={SLIDE_SECONDS} value={form.seconds === "30" ? "30" : "15"} onChange={set("seconds")} />
              </div>
              <div className="field">
                <span className="field-label">Khung hình</span>
                <Segmented name="slideRatio" label="Khung hình" options={RATIOS} value={form.ratio} onChange={set("ratio")} />
              </div>
            </div>
          </>
        )}

        {mode !== "slideshow" && <>
        <div className="row">
          <Field label="Phong cách">
            <select value={form.style} onChange={set("style")}>{Object.entries(STYLES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          </Field>
          <Field label="Tone cảm xúc">
            <select value={form.tone} onChange={set("tone")}>{Object.entries(TONES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          </Field>
        </div>
        <div className="row">
          <div className="field">
            <span className="field-label">Khung hình</span>
            <Segmented name="ratio" label="Khung hình" options={RATIOS} value={form.ratio} onChange={set("ratio")} />
          </div>
        </div>
        {mode === "topic" && (
          <div className="field">
            <span className="field-label">Loại video</span>
            <Segmented name="kind" label="Loại video" options={KINDS} value={form.kind} onChange={set("kind")} />
          </div>
        )}
        <div className="row">
          {mode !== "story" && (
            <div className="field">
              <span className="field-label">Âm thanh</span>
              <Segmented name="audio" label="Âm thanh" options={AUDIO} value={form.audio} onChange={set("audio")} />
            </div>
          )}
          {(mode === "story" || form.audio === "voice") && (
            <div className="field">
              <span className="field-label">Giọng đọc</span>
              <Segmented name="voice" label="Giọng đọc" options={VOICES} value={form.voice} onChange={set("voice")} />
            </div>
          )}
        </div>
        <label className="check-row">
          <input type="checkbox" checked={form.review} onChange={(e) => setForm((f) => ({ ...f, review: e.target.checked }))} />
          <span>Duyệt và thêm ảnh cho từng cảnh trước khi dựng (tuỳ chọn: ảnh của bạn thay ảnh AI vẽ)</span>
        </label>
        {mode !== "slideshow" && form.audio === "voice" && (
          <div className="field">
            <span className="field-label">Giọng đọc của bạn (tuỳ chọn)</span>
            <FilePick accept="audio/*,video/mp4" file={ownVoice} onChange={(f: File | null) => { setOwnVoice(f); setVoiceError(""); }} placeholder="Chọn file ghi âm (MP3, M4A, WAV, tối đa 90 giây)" kind="audio" clearLabel="Bỏ file, dùng giọng AI" />
            {voiceError && <p className="form-error">{voiceError}</p>}
          </div>
        )}
        {mode !== "story" && form.audio === "music" && <p className="hint">Không có giọng đọc: mỗi cảnh khoảng 3 giây kèm một dòng chữ ngắn (tên món, lời mời), nhạc nền vui không lời được tạo riêng cho video, không lo bản quyền.</p>}
        </>}
        {(error || localError) && <p className="form-error" role="alert">{localError || error}</p>}
        <SubmitRow busy={busy || uploading} label="Tạo video" eta="2 đến 5 phút" />
        <Notes
          items={[
            "Chạy bằng model mã nguồn mở trên GPU miễn phí (Kaggle, Hugging Face), không tốn phí API. Vẫn cần kết nối GPU Kaggle để vẽ ảnh, đọc giọng và ghép video.",
            "Mỗi cảnh là một ảnh AI vẽ (hoặc ô storyboard, ảnh của bạn), kèm giọng đọc và phụ đề (nhập tiếng Anh thì đọc giọng Mỹ), hoặc nhạc nền không lời. Các cảnh ghép thành một file MP4.",
            "Cảnh người kể dùng đúng ảnh chân dung bạn tải lên.",
          ]}
        />
      </form>
    </SkillShell>
  );
}

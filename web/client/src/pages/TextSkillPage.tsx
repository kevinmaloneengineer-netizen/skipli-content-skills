import type { FormEvent } from "react";
import type { Job } from "../lib/types.ts";
import { useEffect, useState } from "react";

import FromBanner from "../components/FromBanner.tsx";
import { businessOf, fileFromImage, firstPost, points, section, useFromJob } from "../lib/handoff.ts";
import { Field, SubmitRow, useSubmitJob } from "../components/Form.tsx";
import SkillShell, { Notes } from "../components/SkillShell.tsx";
import { crop, loadImage, upload } from "../lib/image.ts";
import FilePick from "../components/FilePick.tsx";

/** A form with a few text fields that submits one job; the page is set by its config (lib/textSkills.js). */
export default function TextSkillPage({ config }: { config?: any; }) {
  const [values, setValues] = useState(() => Object.fromEntries(config.fields.map((f: any) => [f.name, f.default ?? (f.kind === "select" ? f.options[0][0] : "")])));
  const [submit, busy, error] = useSubmitJob(config.type);
  const set = (name: any) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value }));
  const [photo, setPhoto] = useState<any>(null);
  const [photoError, setPhotoError] = useState("");
  const [uploading, setUploading] = useState(false);
  // "Làm tiếp": fill this tool's form from a finished run (see prefill below).
  const from = useFromJob();
  useEffect(() => {
    if (!from) return;
    const fill = prefill(config.type, from);
    if (fill.values) setValues((v) => ({ ...v, ...Object.fromEntries(Object.entries(fill.values).filter(([, x]) => x)) }));
    if (fill.photo) fileFromImage(fill.photo).then(setPhoto, () => {});
  }, [from, config.type]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPhotoError("");
    let photoId;
    if (photo) {
      setUploading(true);
      try {
        const img = await loadImage(photo);
        photoId = await upload(crop(img, 0, 0, img.naturalWidth, img.naturalHeight, 1280));
      } catch (err: any) {
        setPhotoError(err.message || "Không tải được ảnh. Thử ảnh khác nhé.");
        return;
      } finally {
        setUploading(false);
      }
    }
    submit({ ...values, ...(photoId ? { photoId } : {}) });
  }

  return (
    <SkillShell id={config.type}>
      <form className="form-card" onSubmit={onSubmit} noValidate>
        <FromBanner job={from} />
        {config.fields.map((f: any, i: any) => (
          <Field key={f.name} label={f.label} hint={f.hint}>
            {f.kind === "area" ? (
              <textarea rows={f.rows ?? 4} value={values[f.name]} onChange={set(f.name)} placeholder={f.placeholder} required={f.required} autoFocus={i === 0} />
            ) : f.kind === "select" ? (
              <select value={values[f.name]} onChange={set(f.name)}>
                {f.options.map(([value, label]: any) => <option key={value} value={value}>{label}</option>)}
              </select>
            ) : (
              <input className={i === 0 ? "input-lg" : undefined} value={values[f.name]} onChange={set(f.name)} placeholder={f.placeholder} autoComplete="off" required={f.required} autoFocus={i === 0} />
            )}
          </Field>
        ))}
        {config.photo && (
          <div className="field">
            <span className="field-label">Ảnh món (tuỳ chọn)</span>
            <FilePick accept="image/png,image/jpeg,image/webp" file={photo} onChange={(f: File | null) => { setPhoto(f); setPhotoError(""); }} placeholder="Chọn ảnh món từ máy" kind="image" disabled={busy || uploading} />
          </div>
        )}
        {(photoError || error) && <p className="form-error" role="alert">{photoError || error}</p>}
        <SubmitRow busy={busy || uploading} label={uploading ? "Đang tải ảnh…" : config.label} eta={config.eta} />
        <Notes items={config.notes} />
      </form>
    </SkillShell>
  );
}

/** What a finished run gives each text tool's form: { values, photo } (photo = a picture the app made). */
function prefill(type: string, job: Job) {
  const business = businessOf(job);
  const fixed = job.type === "photo-fix" ? job.photos?.fixed : null;
  if (type === "post-score") return { values: { post: firstPost(job), business, platform: job.input?.platform } };
  if (type === "dish-riddle") return { values: { business, dish: job.input?.label || job.input?.dish }, photo: fixed };
  if (type === "gbp-post") {
    if (job.type === "maps" || job.type === "yelp") {
      const good = points(section(job.result, "Khách khen gì"));
      return { values: { business, promote: good.length ? `Những điều khách khen nhiều nhất: ${good.join("; ")}` : "" } };
    }
    if (job.type === "photo-fix") return { values: { promote: job.input?.label ? `Món: ${job.input.label}` : "" } };
    return { values: { business, promote: firstPost(job).slice(0, 600) } };
  }
  return {};
}

import { useEffect, useMemo, useState } from "react";
import { useDrop } from "../lib/drop.ts";
import { cx } from "../lib/cx.ts";

/** The picker box; the file input covers it so a click anywhere opens the file chooser. */
const BOX = "relative flex items-center rounded-2xl border-[1.5px] text-[14.5px] [transition:border-color_.15s,background_.15s,transform_.15s] [&_input]:absolute [&_input]:inset-0 [&_input]:size-full [&_input]:cursor-pointer [&_input]:opacity-0";
const EMPTY = "min-h-[92px] cursor-pointer flex-col justify-center gap-1 border-dashed border-(--line-strong) bg-(--field) p-4 text-center text-(--muted)";
const CHOSEN = "min-h-[76px] cursor-default flex-row flex-wrap justify-start gap-3 border-solid border-[color:color-mix(in_srgb,var(--tone,var(--ink))_55%,var(--line))] bg-[color:color-mix(in_srgb,var(--tone,var(--ink))_7%,var(--field))] px-4 py-3.5 text-left text-(--ink)";
const OVER = "border-solid border-[color:var(--tone,var(--ink))] bg-[color:color-mix(in_srgb,var(--tone,var(--ink))_9%,var(--field))] text-(--ink) [transform:scale(1.01)]";

const ICONS = {
  video: <path d="M4 6h11v12H4zM15 10l5-3v10l-5-3" />,
  audio: <path d="M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />,
  image: <path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01" />,
};

/**
 * A drop-style file picker: click to choose, or drag a file onto it. Once a file is chosen it turns into a
 * card that shows the file (icon, name, size), a × to remove it, and for audio a player to listen before
 * sending; dropping another file on the card replaces it.
 */
export default function FilePick({ accept, file, onChange, placeholder, kind = "video", disabled = false, clearLabel = "Bỏ file này" }: { accept?: any; file?: any; onChange: (...args: any[]) => any; placeholder?: any; kind?: any; disabled?: any; clearLabel?: any; }) {
  const url = useMemo(() => (file && kind === "audio" ? URL.createObjectURL(file) : null), [file, kind]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  const [wrong, setWrong] = useState("");
  const { over, props } = useDrop({ accept, disabled, onFiles: ([f]) => { setWrong(""); onChange(f); }, onReject: setWrong });
  // While a file is dragged over, the box takes the tool's colour and grows a little.
  const shell = (chosen: boolean) => cx(BOX, chosen ? CHOSEN : EMPTY, over ? OVER : chosen ? "hover:border-(--ink)" : "hover:border-(--ink) hover:text-(--ink)");

  if (file) {
    return (
      <div className={shell(true)} {...props}>
        <span className="grid size-11 flex-none place-items-center rounded-[14px] bg-[color:var(--tone,var(--ink))] text-[color:var(--tone-on,#fff)] [&_svg]:size-[22px] [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 [&_svg]:[stroke-linecap:round] [&_svg]:[stroke-linejoin:round]" aria-hidden="true"><svg viewBox="0 0 24 24">{ICONS[kind as keyof typeof ICONS] ?? ICONS.video}</svg></span>
        <span className="grid min-w-0 flex-1 gap-0.5 [&_b]:truncate [&_b]:text-[14.5px] [&_small]:text-[12.5px] [&_small]:text-(--muted)">
          <b>{file.name}</b>
          <small>{(file.size / 1048576).toFixed(1)} MB · đã chọn</small>
        </span>
        <button type="button" className="grid size-[34px] flex-none cursor-pointer place-items-center rounded-full border-0 bg-(--surface) [font-family:inherit] text-[20px] leading-none text-(--muted) hover:bg-(--err-soft) hover:text-(--err)" onClick={() => onChange(null)} disabled={disabled} aria-label={clearLabel} title={clearLabel}>×</button>
        {url && <audio className="h-9 w-full basis-full" controls src={url} preload="metadata" />}
      </div>
    );
  }
  return (
    <label className={shell(false)} {...props}>
      <input type="file" accept={accept} disabled={disabled} onChange={(e) => { setWrong(""); onChange(e.target.files?.[0] ?? null); }} />
      <span>{over ? "Thả file vào đây" : placeholder}</span>
      <small className="text-(--muted) opacity-80">{wrong || "hoặc kéo thả file vào ô này"}</small>
    </label>
  );
}

import { dateShort, num } from "../lib/format.ts";

// Tailwind pieces of the small charts (they sit in a competitor card).
const FIGURE = "col-span-full m-0 grid gap-1.5 [&_svg]:h-auto [&_svg]:w-full [&_svg]:max-w-[420px] [&_svg]:overflow-visible";
const EMPTY = "col-span-full mx-0 mt-1 mb-0 text-[12.5px] text-(--muted) italic";
/** The line draws itself once (keyframes "draw" in styles.css), unless the user asked for less motion. */
const LINE = "fill-none stroke-(--run) stroke-[2.2] [stroke-dasharray:1] [stroke-dashoffset:0] [stroke-linecap:round] [stroke-linejoin:round] motion-safe:animate-[draw_1.2s_ease_both]";
const K_LINE = "inline-block h-[3px] w-3 rounded-[2px] bg-(--run)";
const K_BAR = "ml-1.5 inline-block h-2.5 w-[7px] rounded-[2px] bg-[color-mix(in_srgb,var(--err)_35%,transparent)]";
// Weekly charts of a followed competitor (the "Đối thủ" page): a Facebook channel or a Google Maps place.
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));

/** Weekly trend of a watched channel: usual engagement per reel (line) and new reels per check (bars). */
export function Trend({ history = [] }: { history?: any; }) {
  if (history.length < 2) return <p className={EMPTY}>Biểu đồ xu hướng hiện sau lần kiểm tra thứ 2.</p>;
  const W = 280, H = 70, pad = 6;
  const max = Math.max(1, ...history.map((h: any) => h.median ?? 0));
  const maxNew = Math.max(1, ...history.map((h: any) => h.fresh ?? 0));
  const x = (i: number) => pad + (i * (W - 2 * pad)) / (history.length - 1);
  const y = (v: any) => H - pad - ((v ?? 0) / max) * (H - 2 * pad - 10);
  const line = history.map((h: any, i: any) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(h.median).toFixed(1)}`).join(" ");
  const last = history.at(-1).median ?? 0;
  const prev = history.at(-2).median ?? 0;
  const change = prev ? Math.round(((last - prev) / prev) * 100) : 0;
  const day = dateShort;
  return (
    <figure className={FIGURE}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Tương tác trung vị qua ${history.length} lần kiểm tra`}>
        {history.map((h: any, i: any) => {
          const bh = ((h.fresh ?? 0) / maxNew) * 22;
          return <rect key={`b${i}`} className="fill-[color-mix(in_srgb,var(--err)_35%,transparent)]" x={x(i) - 4} y={H - pad - bh} width="8" height={bh} rx="2"><title>{`${day(h.at)}: ${h.fresh ?? 0} reel mới`}</title></rect>;
        })}
        <path className={LINE} d={line} pathLength="1" />
        {history.map((h: any, i: any) => (
          <circle key={`d${i}`} className="fill-(--surface) stroke-(--run) stroke-2" cx={x(i)} cy={y(h.median)} r="3"><title>{`${day(h.at)}: tương tác trung vị ${short(h.median ?? 0)}${h.viral ? `, ${h.viral} reel viral` : ""}`}</title></circle>
        ))}
      </svg>
      <figcaption className="flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-(--muted) [&_b]:text-(--ink)">
        <span>Tương tác thường gặp mỗi reel: <b>{short(last)}</b></span>
        {change !== 0 && <span className={change > 0 ? "font-bold text-(--ok)" : "font-bold text-(--err)"}>{change > 0 ? "▲" : "▼"} {Math.abs(change)}% so với lần trước</span>}
        <span className="inline-flex items-center gap-[5px]"><i className={K_LINE} />trung vị <i className={K_BAR} />reel mới</span>
      </figcaption>
    </figure>
  );
}

/** Weekly trend of a watched Google Maps place: its stars (line) and new reviews per check (bars). */
export function RatingTrend({ history = [] }: { history?: any; }) {
  const points = history.filter((h: any) => h.rating != null);
  if (points.length < 2) return <p className={EMPTY}>Biểu đồ số sao hiện sau lần kiểm tra thứ 2.</p>;
  const W = 280, H = 70, pad = 6;
  // Stars move by tenths: the scale is the range seen, not 0 to 5, or the line would look flat.
  const lo = Math.min(...points.map((h: any) => h.rating)) - 0.1;
  const hi = Math.max(...points.map((h: any) => h.rating)) + 0.1;
  const maxNew = Math.max(1, ...points.map((h: any) => h.fresh ?? 0));
  const x = (i: number) => pad + (i * (W - 2 * pad)) / (points.length - 1);
  const y = (v: number) => H - pad - ((v - lo) / (hi - lo)) * (H - 2 * pad - 10);
  const line = points.map((h: any, i: any) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(h.rating).toFixed(1)}`).join(" ");
  const last = points.at(-1);
  const change = Math.round((last.rating - points.at(-2).rating) * 10) / 10;
  const day = dateShort;
  const star = (n: number) => n.toFixed(1).replace(".", ",");
  return (
    <figure className={FIGURE}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Số sao qua ${points.length} lần kiểm tra`}>
        {points.map((h: any, i: any) => {
          const bh = ((h.fresh ?? 0) / maxNew) * 22;
          return <rect key={`b${i}`} className="fill-[color-mix(in_srgb,var(--err)_35%,transparent)]" x={x(i) - 4} y={H - pad - bh} width="8" height={bh} rx="2"><title>{`${day(h.at)}: ${h.fresh ?? 0} đánh giá mới${h.low ? `, ${h.low} bài 1-3 sao` : ""}`}</title></rect>;
        })}
        <path className={LINE} d={line} pathLength="1" />
        {points.map((h: any, i: any) => (
          <circle key={`d${i}`} className="fill-(--surface) stroke-(--run) stroke-2" cx={x(i)} cy={y(h.rating)} r="3"><title>{`${day(h.at)}: ${star(h.rating)} sao, ${h.reviews} đánh giá`}</title></circle>
        ))}
      </svg>
      <figcaption className="flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-(--muted) [&_b]:text-(--ink)">
        <span>Số sao: <b>{star(last.rating)}</b> · {num(last.reviews)} đánh giá</span>
        {change !== 0 && <span className={change > 0 ? "font-bold text-(--ok)" : "font-bold text-(--err)"}>{change > 0 ? "▲" : "▼"} {star(Math.abs(change))} so với lần trước</span>}
        <span className="inline-flex items-center gap-[5px]"><i className={K_LINE} />số sao <i className={K_BAR} />đánh giá mới</span>
      </figcaption>
    </figure>
  );
}


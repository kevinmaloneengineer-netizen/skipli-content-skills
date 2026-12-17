import { Link } from "react-router-dom";
import type { Job } from "../lib/types.ts";

/** "Điền sẵn từ kết quả: …" above a form opened with ?from=<job id>. */
export default function FromBanner({ job }: { job: Job; }) {
  if (!job) return null;
  return (
    <p className="mx-0 mt-0 mb-4 flex items-baseline gap-2 rounded-xl border border-dashed border-[color:color-mix(in_srgb,var(--tone,var(--ink))_40%,var(--line))] bg-[color:color-mix(in_srgb,var(--tone,var(--ink))_8%,var(--field))] px-3.5 py-2.5 text-[13.5px] text-(--muted) [&_a]:font-bold [&_a]:text-(--ink)">
      <span aria-hidden="true">↪</span>
      Đã điền sẵn từ kết quả <Link to={`/aisocialmedia/runs/${job.id}`}>{job.title}</Link>. Sửa lại nếu cần rồi bấm chạy.
    </p>
  );
}

import { Link, Navigate, useParams } from "react-router-dom";
import SkillShell from "../components/SkillShell.tsx";
import { SKILLS } from "../lib/constants.js";

/** Placeholder for skills listed on the home screen but not built yet. */
export default function ComingSoonPage() {
  const { id } = useParams();
  const skill = SKILLS.find((s) => s.id === id && s.status === "soon");
  if (!skill) return <Navigate to="/" replace />;

  const ready = SKILLS.filter((s) => s.status !== "soon");

  return (
    <SkillShell id={skill.id}>
      <section className="form-card text-left [&_h2]:mx-0 [&_h2]:mt-4 [&_h2]:mb-1.5">
        <span className="inline-block rounded-full bg-(--tone-soft) px-3 py-[5px] text-[12.5px] font-bold tracking-[.08em] text-(--ink) uppercase">Đang phát triển</span>
        <h2>Tính năng này sắp có</h2>
        <p className="mx-0 mt-0 mb-3.5 text-(--muted)">Chúng tôi đang hoàn thiện công cụ này. Khi ra mắt, bạn sẽ có thể:</p>
        <ul className="m-0 grid list-none gap-2.5 p-0 [&_li]:relative [&_li]:rounded-[14px] [&_li]:border [&_li]:border-(--line) [&_li]:bg-(--field) [&_li]:py-3 [&_li]:pr-4 [&_li]:pl-11 [&_li]:before:absolute [&_li]:before:top-1/2 [&_li]:before:left-4 [&_li]:before:mt-[-7px] [&_li]:before:size-3.5 [&_li]:before:rounded-[4px] [&_li]:before:border-2 [&_li]:before:border-dashed [&_li]:before:border-(--tone) [&_li]:before:content-['']">
          {(skill.plan ?? []).map((p: string) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <div className="mt-6 grid gap-3 [border-top:1px_dashed_var(--line-strong)] pt-[18px] text-[14px] text-(--muted)">
          <span>Trong lúc chờ, thử các công cụ đã sẵn sàng:</span>
          <div className="actions">
            {ready.map((s) => (
              <Link key={s.id} className="btn" to={s.path} data-tone={s.tone}>
                <span className="tone-dot" aria-hidden="true" />
                {s.short}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </SkillShell>
  );
}

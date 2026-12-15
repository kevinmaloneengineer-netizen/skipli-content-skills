import { useState } from "react";
import { Link } from "react-router-dom";
import { SKILLS } from "../lib/constants.js";
import { FAQ, GUIDE_STEPS } from "../lib/workflows.js";
import { openSupport } from "./Footer.tsx";

const SvgIcon = ({ d }: { d?: any; }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** Home page only, above the footer: how to use it, FAQ. */
export default function HomeExtras() {
  const topics = [...new Set(FAQ.map(([t]) => t))];
  const [topic, setTopic] = useState("");

  return (
    <section className="home-extras">
      <div className="hx-band hx-warm">
        <div className="hx-wrap hx-guide">
          <div className="hx-head hx-head-row">
            <div>
              <span className="hx-tag">Cách dùng</span>
              <h2>3 bước cho một tuần content</h2>
            </div>
            <p className="hx-lead">Không cần biết hết {SKILLS.length} công cụ. Đi theo đúng thứ tự này, mỗi tuần bạn có đủ bài để đăng mà vẫn bám sát những gì khách đang thích.</p>
          </div>
          <ol>
            {GUIDE_STEPS.map((s) => (
              <li key={s.n}>
                <div className="hx-step-top">
                  <span className="hx-n">{s.n}</span>
                  <span className="hx-step-icon"><SvgIcon d={s.icon} /></span>
                  <span className="hx-time">{s.time}</span>
                </div>
                <b>{s.title}</b>
                <p>{s.text}</p>
                <div className="hx-tools">
                  {s.tools.map((id) => {
                    const t = SKILLS.find((x) => x.id === id);
                    return t ? (
                      <Link key={id} to={t.path} data-tone={t.tone} className={t.status === "soon" ? "is-soon" : undefined}>
                        <i aria-hidden="true" />
                        {t.short}
                      </Link>
                    ) : null;
                  })}
                </div>
                <p className="hx-tip"><span>Mẹo</span>{s.tip}</p>
                <Link className="hx-cta" to={s.to}>{s.cta} →</Link>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="hx-band hx-light">
        <div className="hx-wrap hx-faq" id="faq">
          <div className="hx-faq-side">
            <span className="hx-tag">Hỏi đáp</span>
            <h2>Câu hỏi thường gặp</h2>
            <p className="hx-lead">Những điều người dùng hay hỏi khi mới bắt đầu: cách công cụ hoạt động, AI có chép bài không, kết quả nằm ở đâu.</p>
            <div className="hx-topics" role="group" aria-label="Lọc theo chủ đề">
              {["", ...topics].map((t) => (
                <button key={t || "all"} type="button" className={topic === t ? "on" : undefined} onClick={() => setTopic(t)}>
                  {t || "Tất cả"}
                </button>
              ))}
            </div>
            <div className="hx-ask">
              <b>Không thấy câu trả lời?</b>
              <p>Nhắn cho đội ngũ, mỗi góp ý đều được đọc và trả lời.</p>
              <button type="button" className="btn primary" onClick={openSupport}>Hỏi đội ngũ</button>
            </div>
          </div>
          <div className="hx-faq-list">
            {FAQ.filter(([t]) => !topic || t === topic).map(([t, q, a]) => (
              <details key={q}>
                <summary>
                  <span className="hx-q-topic">{t}</span>
                  <span className="hx-q">{q}</span>
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

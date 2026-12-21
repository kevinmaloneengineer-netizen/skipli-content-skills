import { Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import SkillArt from "../components/SkillArt.tsx";
import { CATEGORIES } from "../lib/constants.js";
import { translate } from "../lib/i18n.js";
import { CATALOG, TOPICS } from "../lib/toolCatalog.js";

/** Lower case, no Vietnamese accents: "Quét" and "quet" match. */
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

/** Searchable text of a tool: the Vietnamese source and its English (what the visitor reads). */
const haystack = (parts: string[]) => fold(parts.flatMap((p) => [p, translate(p) ?? ""]).join(" "));

/**
 * /ai-social-media/tools: every tool in one catalog (opened from the navbar's "All 45 tools").
 * Search, one group at a time on the left, any number of topics; cards open the tool (guests sign in first).
 * Local state only: this page is also copied into the shared landing site, which has no router hooks.
 */
export default function ToolsCatalogPage() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [topics, setTopics] = useState<string[]>([]);

  const needle = fold(q.trim());

  // A new filter shows its list from the top: when the page is scrolled past the start of the list,
  // go back to it at once (the sidebar stays where it was), instead of letting the shorter page jump.
  const bodyRef = useRef<HTMLDivElement>(null);
  // The browser's scroll anchoring would also move the page when the list changes height: off while on this page.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflowAnchor;
    root.style.overflowAnchor = "none";
    return () => {
      root.style.overflowAnchor = before;
    };
  }, []);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const body = bodyRef.current;
    if (!body) return;
    const side = body.querySelector<HTMLElement>(".tc-side");
    const offset = (side && parseFloat(getComputedStyle(side).top)) || 0;
    const top = Math.round(body.getBoundingClientRect().top + window.scrollY - offset);
    if (window.scrollY > top) window.scrollTo({ top, behavior: "instant" });
  }, [needle, cat, topics]);
  const searched = useMemo(
    () => CATALOG.filter((t) => !needle || haystack([t.skill.title, t.skill.pitch, t.topic.title]).includes(needle)),
    [needle],
  );
  const inCat = searched.filter((t) => !cat || t.category === cat);
  const shown = inCat.filter((t) => !topics.length || topics.includes(t.topic.id));
  const count = shown.length;
  const toggle = (id: string) => setTopics((on) => (on.includes(id) ? on.filter((x) => x !== id) : [...on, id]));
  const clear = () => {
    setQ("");
    setCat("");
    setTopics([]);
  };

  return (
    <div className="tc">
      <header className="tc-hero">
        <span className="tc-pill">Công cụ AI Social Media</span>
        <h1>
          Công cụ cho mạng xã hội
          <br />
          chạy bằng AI
        </h1>
        <p>Nghiên cứu đối thủ, tạo nội dung, đăng bài và chăm khách, tất cả ở một chỗ.</p>
        <label className="tc-search">
          <Search aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm công cụ" aria-label="Tìm công cụ" />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Xoá tìm kiếm">
              <X aria-hidden="true" />
            </button>
          )}
        </label>
      </header>

      <div className="tc-body" ref={bodyRef}>
        <aside className="tc-side">
          <h2>{`${count} kết quả`}</h2>

          <h3>Danh mục</h3>
          <div className="tc-cats">
            {[{ id: "", title: "Tất cả" }, ...CATEGORIES].map((c) => (
              <button key={c.id || "all"} type="button" className={cat === c.id ? "tc-cat on" : "tc-cat"} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
                <span>{c.title}</span>
                <em>{c.id ? searched.filter((t) => t.category === c.id).length : searched.length}</em>
              </button>
            ))}
          </div>

          <h3>Chủ đề</h3>
          <div className="tc-topics">
            {TOPICS.map((t) => {
              const n = inCat.filter((x) => x.topic.id === t.id).length;
              return (
                <label key={t.id} className={n ? "tc-topic" : "tc-topic is-empty"}>
                  <input type="checkbox" checked={topics.includes(t.id)} onChange={() => toggle(t.id)} />
                  <span>{t.title}</span>
                  <em>{n}</em>
                </label>
              );
            })}
          </div>
        </aside>

        {count ? (
          <ul className="tc-grid">
            {shown.map(({ skill, topic }) => (
              <li key={skill.id}>
                <Link to={skill.path} className="tc-card" data-tone={skill.tone}>
                  <SkillArt id={skill.id} />
                  <div className="tc-card-body">
                    <small>{topic.title}</small>
                    <b>{skill.title}</b>
                    <p>{skill.pitch}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="tc-empty">
            <p>Không có công cụ nào khớp.</p>
            <button type="button" className="btn small ghost" onClick={clear}>
              Xoá bộ lọc
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

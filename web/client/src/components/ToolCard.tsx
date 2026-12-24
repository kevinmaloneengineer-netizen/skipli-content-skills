import { ArrowRight, Play, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Skill } from "../lib/constants.js";
import { translate } from "../lib/i18n.js";
import { tutorialFor } from "../lib/tutorials.ts";
import SkillArt from "./SkillArt.tsx";

/** Tools with a 6 s hover clip + poster in public/tool-videos (cut from the English demos, same set as the Virral landing). */
const CLIPS = new Set([
  "campaign", "clone", "combos", "compare", "delivery-menu", "dish-riddle", "dub", "event-banner", "fanpage", "gbp-post", "hashtag", "image", "inbox",
  "instagram", "library", "live-recap", "livestream", "maps", "menu-board", "menu", "nearby", "news", "nextdoor-post", "photo-fix", "post-score",
  "promo-plan", "qr", "reel-cut", "reels", "review-compare", "review", "sales-insight", "schedule", "shop-about", "story-behind", "survey", "threads",
  "tiktok", "trends", "us-occasions", "video", "weather-post", "write", "yelp", "zalo-message",
]);
/** Screen readers get the English name too (attributes aren't swapped on screen like text is). */
const en = (s: string) => translate(s)?.trim() || s;
const clipUrl = (id: string, ext: "mp4" | "jpg") => `${import.meta.env.BASE_URL}tool-videos/${id}.${ext}`;

export type CardTool = { skill: Skill; topic: string; badge?: string };

/**
 * One tool in the grid: the poster at rest, a short muted clip while the mouse is over the card,
 * a ▶ button for the full tutorial. The card itself opens the tool.
 */
export function ToolCard({ tool, onPlay }: { tool: CardTool; onPlay: (t: CardTool) => void }) {
  const { skill, topic, badge } = tool;
  const [hovered, setHovered] = useState(false);
  const clip = useRef<HTMLVideoElement>(null);
  const hasClip = CLIPS.has(skill.id);
  const tutorial = tutorialFor(skill.id);
  const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const playing = hovered && hasClip && !still;

  useEffect(() => {
    const v = clip.current;
    if (!v) return;
    if (playing) v.play().catch(() => {});
    else {
      v.pause();
      v.currentTime = 0;
    }
  }, [playing]);

  return (
    <div className="tc-card" data-tone={skill.tone} onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)} onPointerLeave={() => setHovered(false)}>
      <Link to={skill.path} className="tc-card-link" aria-label={en(skill.title)} />
      <span className="tc-thumb">
        {hasClip ? (
          <span className="tc-media" data-playing={playing ? "" : undefined}>
            <img src={clipUrl(skill.id, "jpg")} alt="" width={640} height={360} loading="lazy" decoding="async" className="tc-media-poster" />
            <video ref={clip} className="tc-media-clip" src={clipUrl(skill.id, "mp4")} muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1} />
          </span>
        ) : (
          <SkillArt id={skill.id} />
        )}
        {badge && <em className="tc-badge">{badge}</em>}
        {tutorial && (
          <button type="button" className="tc-media-play" onClick={() => onPlay(tool)} aria-label={`Watch the ${en(skill.title)} tutorial`} title="Watch the tutorial">
            <Play aria-hidden="true" />
          </button>
        )}
      </span>
      <span className="tc-card-body">
        <small>{topic}</small>
        <b>{skill.title}</b>
        <span className="tc-card-pitch">{skill.pitch}</span>
      </span>
    </div>
  );
}

/** Full-screen tutorial player: closes with Esc, the close button or a click outside the video. */
export function ToolVideoModal({ tool, onClose }: { tool: CardTool | null; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const open = Boolean(tool);
  useEffect(() => {
    const d = box.current;
    if (!d || !open) return;
    d.showModal();
    return () => {
      if (d.open) d.close();
    };
  }, [open]);
  const id = tool && tutorialFor(tool.skill.id);

  return (
    <dialog
      ref={box}
      className="tc-player"
      aria-label={tool ? `${en(tool.skill.title)} tutorial` : "Tutorial"}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {tool && id && (
        <div className="tc-player-box">
          <header className="tc-player-head">
            <div>
              <small>{tool.topic}</small>
              <b>{tool.skill.title}</b>
            </div>
            <Link className="tc-player-cta" to={tool.skill.path} onClick={onClose}>
              Open tool
              <ArrowRight aria-hidden="true" />
            </Link>
            <button type="button" className="tc-player-close" onClick={onClose} aria-label="Close video">
              <X aria-hidden="true" />
            </button>
          </header>
          <div className="tc-player-frame">
            <iframe
              key={tool.skill.id}
              src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
              title={`${en(tool.skill.title)} tutorial`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        </div>
      )}
    </dialog>
  );
}

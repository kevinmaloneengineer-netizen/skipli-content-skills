import {
  AtSign, BadgePercent, Bike, BookOpen, Building2, CalendarHeart, CalendarRange, Camera, CircleHelp, Clapperboard, CloudSun, Copy,
  FileSpreadsheet, Gauge, GitCompare, Hash, Home, ImagePlus, Languages, LayoutTemplate, ListVideo, MapPin, MessageCircle, Music,
  PartyPopper, PenLine, QrCode, Radio, Scale, Scissors, Sparkles, Star, Store, TrendingUp, UtensilsCrossed, Users, ClipboardList, Video, Library,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import SkillArt from "../components/SkillArt.tsx";
import { skillById } from "./constants.js";

/** One lucide icon per tool (VIRRAL spec §4: lucide, 16–18px, ink-subtle). Keyed by skill id. */
export const TOOL_ICONS: Record<string, LucideIcon> = {
  reels: Clapperboard, fanpage: Users, tiktok: Music, instagram: Camera, threads: AtSign, compare: GitCompare, nearby: MapPin, trends: TrendingUp,
  write: PenLine, clone: Copy, campaign: CalendarRange, image: ImagePlus, "photo-fix": Sparkles, "event-banner": PartyPopper, "post-score": Gauge,
  "dish-riddle": CircleHelp, "story-behind": BookOpen, "weather-post": CloudSun, hashtag: Hash, menu: UtensilsCrossed, "delivery-menu": Bike,
  "us-occasions": CalendarHeart, "nextdoor-post": Home, "zalo-message": MessageCircle, "promo-plan": BadgePercent, "sales-insight": FileSpreadsheet,
  "menu-board": LayoutTemplate, qr: QrCode, survey: ClipboardList, maps: Star, yelp: Store, "review-compare": Scale, "gbp-post": Building2,
  "shop-about": Store, video: Video, "reel-cut": Scissors, dub: Languages, livestream: Radio, "live-recap": ListVideo, library: Library, combos: Sparkles,
};

export function ToolIcon({ id, size = 18, className }: { id?: string; size?: number; className?: string }) {
  const I = (id ? TOOL_ICONS[id] : undefined) ?? Sparkles;
  return <I size={size} className={className} aria-hidden="true" />;
}

/** A tool's own illustration (components/SkillArt.jsx) as a small tile, in the tool's colours. */
export function ToolArt({ id, size = "md" }: { id?: string; size?: any; }) {
  const skill = skillById(id);
  return (
    <span className={`vx-art is-${size}`} data-tone={skill?.tone} aria-hidden="true">
      <SkillArt id={id} />
    </span>
  );
}

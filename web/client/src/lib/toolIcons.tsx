import {
  AtSign, BadgePercent, Bike, BookOpen, Building2, CalendarHeart, CalendarRange, Camera, CircleHelp, Clapperboard, CloudSun, Copy,
  FileSpreadsheet, Gauge, GitCompare, Hash, Home, ImagePlus, Languages, LayoutTemplate, ListVideo, MapPin, MessageCircle, Music, Newspaper,
  PartyPopper, PenLine, QrCode, Radio, Scale, Scissors, Sparkles, Star, Store, TrendingUp, UtensilsCrossed, Users, ClipboardList, Video, Library,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import SkillArt from "../components/SkillArt.tsx";
import { skillById } from "./constants.js";

/** One lucide icon per tool (VIRRAL spec §4: lucide, 16–18px, ink-subtle). Keyed by skill id. */
export const TOOL_ICONS: Record<string, LucideIcon> = {
  reels: Clapperboard, fanpage: Users, tiktok: Music, instagram: Camera, threads: AtSign, compare: GitCompare, nearby: MapPin, trends: TrendingUp,
  write: PenLine, clone: Copy, campaign: CalendarRange, image: ImagePlus, "photo-fix": Sparkles, "event-banner": PartyPopper, "post-score": Gauge,
  "dish-riddle": CircleHelp, "story-behind": BookOpen, "weather-post": CloudSun, news: Newspaper, hashtag: Hash, menu: UtensilsCrossed, "delivery-menu": Bike,
  "us-occasions": CalendarHeart, "nextdoor-post": Home, "zalo-message": MessageCircle, "promo-plan": BadgePercent, "sales-insight": FileSpreadsheet,
  "menu-board": LayoutTemplate, qr: QrCode, survey: ClipboardList, maps: Star, yelp: Store, "review-compare": Scale, "gbp-post": Building2,
  "shop-about": Store, video: Video, "reel-cut": Scissors, dub: Languages, livestream: Radio, "live-recap": ListVideo, library: Library, combos: Sparkles,
};

export function ToolIcon({ id, size = 18, className }: { id?: string; size?: number; className?: string }) {
  const I = (id ? TOOL_ICONS[id] : undefined) ?? Sparkles;
  return <I size={size} className={className} aria-hidden="true" />;
}

const ART = "vx-art grid shrink-0 place-items-center overflow-hidden bg-(--art-bg) [&_svg]:size-full [&_.skill-art]:size-full [&_.skill-art]:[background:none] [&_.skill-art]:after:hidden [&_.skill-art_svg]:max-w-none";
const ART_SIZES = {
  sm: "h-10 w-16 rounded-lg",
  md: "h-14 w-[88px] rounded-lg",
  lg: "h-15 w-24 rounded-[10px]",
  history: "h-[50px] w-20 rounded-lg [@media(max-width:700px)]:h-10 [@media(max-width:700px)]:w-16", // a History row
};

/**
 * A tool's own illustration (components/SkillArt.jsx) as a small tile, in the tool's colours.
 * `vx-art` stays as a hook: the page header and the History rows' CSS look for it.
 */
export function ToolArt({ id, size = "md" }: { id?: string; size?: keyof typeof ART_SIZES }) {
  const skill = skillById(id);
  return (
    <span className={`${ART} ${ART_SIZES[size]}`} data-tone={skill?.tone} aria-hidden="true">
      <SkillArt id={id} />
    </span>
  );
}

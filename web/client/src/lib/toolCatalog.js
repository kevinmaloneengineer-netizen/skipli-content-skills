// The public tool catalog (/ai-social-media/tools): every tool of the landing's three groups
// (CATEGORIES in constants.js), each with one topic for the sidebar filter and the card label.
import { CATEGORIES, skillById } from "./constants.js";

/** Topics, in sidebar order. Each tool has exactly one. */
export const TOPICS = [
  { id: "channels", title: "Phân tích kênh", tools: ["reels", "threads", "tiktok", "fanpage", "instagram", "compare"] },
  { id: "reviews", title: "Review & Google", tools: ["maps", "yelp", "nearby", "review-compare", "gbp-post", "shop-about"] },
  { id: "trends", title: "Xu hướng & dịp lễ", tools: ["trends", "news", "weather-post", "us-occasions", "hashtag"] },
  { id: "writing", title: "Viết bài", tools: ["write", "campaign", "combos", "clone", "dish-riddle", "story-behind", "post-score", "nextdoor-post"] },
  { id: "video", title: "Video & livestream", tools: ["video", "reel-cut", "dub", "livestream", "live-recap"] },
  { id: "images", title: "Ảnh & thiết kế", tools: ["photo-fix", "image", "event-banner"] },
  { id: "menu", title: "Menu & bán hàng", tools: ["menu", "delivery-menu", "promo-plan", "sales-insight", "menu-board", "qr"] },
  { id: "customers", title: "Chăm khách", tools: ["review", "inbox", "zalo-message", "survey"] },
  { id: "planning", title: "Lịch & thư viện", tools: ["schedule", "library"] },
];

/**
 * @typedef {{ skill: import("./constants.js").Skill, category: string, topic: (typeof TOPICS)[number] }} CatalogTool
 */
/** Every tool once, in landing order, with its group and topic. @type {CatalogTool[]} */
export const CATALOG = CATEGORIES.flatMap((c) =>
  c.skills.flatMap((id) => {
    const skill = skillById(id);
    const topic = TOPICS.find((t) => t.tools.includes(id));
    return skill && topic ? [{ skill, category: c.id, topic }] : [];
  }),
);

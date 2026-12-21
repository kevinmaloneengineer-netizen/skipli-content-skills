// The shared Virral landing navbar: the same items on every landing page (Home, the three services,
// Pricing, Contact). Each service opens a dropdown of what it does. This app is "AI Social Media";
// the other pages live in the shared landing site.
//
// VITE_LANDING_URL = that site's address (e.g. https://getvirral.com). Unset in production means
// same domain; in dev it falls back to the local prototype (~/Downloads/virral-landing, port 5190).
const ENV = import.meta.env ?? {};
const LANDING = (ENV.VITE_LANDING_URL || (ENV.DEV ? "http://localhost:5190" : "")).replace(/\/$/, "");

export type NavFeature = { icon: string; title: string; text: string; href: string };
export type NavItem = {
  id: "home" | "website" | "social" | "messaging" | "pricing" | "contact";
  label: string;
  href: string;
  /** This app's own page (router link instead of a full page load). */
  here?: boolean;
  features?: NavFeature[];
  more?: { label: string; href: string };
};

const web = `${LANDING}/ai-website`;
const msg = `${LANDING}/ai-email-sms`;

/** Feature lists follow the real products: Skipli-Canvas (website) and Skipli Mail (email & SMS). */
export const VIRRAL_NAV: NavItem[] = [
  { id: "home", label: "Home", href: `${LANDING}/` },
  {
    id: "website",
    label: "AI Website",
    href: web,
    features: [
      { icon: "sparkles", title: "Build from one sentence", text: "AI picks a style, writes the copy and builds the site in seconds.", href: web },
      { icon: "message", title: "Chat to change it", text: "A new layout, colours or an extra section from one message.", href: web },
      { icon: "pointer", title: "Click to edit", text: "Change text and images on the page, drag sections into place.", href: web },
      { icon: "download", title: "Preview and download", text: "Desktop and phone preview, a share link and the HTML file.", href: web },
    ],
    more: { label: "Explore AI Website", href: web },
  },
  // Its dropdown lists the tool categories of this app (lib/constants.js CATEGORIES).
  { id: "social", label: "AI Social Media", href: "/", here: true },
  {
    id: "messaging",
    label: "AI Email & SMS",
    href: msg,
    features: [
      { icon: "mail", title: "AI-written emails", text: "Describe the offer, tone and language; AI drafts the email.", href: msg },
      { icon: "phone", title: "SMS campaigns", text: "Send now or schedule, with a live character and segment count.", href: msg },
      { icon: "flow", title: "Automations", text: "Send when someone joins a list or opens an email, with waits and If/Else.", href: msg },
      { icon: "chart", title: "Reports", text: "Delivered, open rate and click rate for every campaign.", href: msg },
    ],
    more: { label: "Explore AI Email & SMS", href: msg },
  },
  { id: "pricing", label: "Pricing", href: `${LANDING}/pricing` },
  { id: "contact", label: "Contact", href: `${LANDING}/contact` },
];

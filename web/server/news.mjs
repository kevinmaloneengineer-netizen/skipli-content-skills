// "Tin tức hôm nay": 1 to 5 world-news posts, found, checked, written and illustrated here, then handed to
// Skipli Social in one batch (GET /api/content/runs/<id>/social-batch).
//
// Steps: the last 24 h of stories from the outlets' RSS feeds (Google News RSS search where an outlet has
// none), the same story grouped across outlets, the model picks the biggest ones, the articles are read
// (directly, or a syndicated copy found through Bing News when the outlet blocks), the model writes each
// post from facts at least two outlets share, a free-license photo comes from Wikimedia Commons (or
// Pexels when PEXELS_API_KEY is set), and news_card.py draws the 1080x1350 image.
// Never the outlet's own photo, never an AI picture: no photo found means the post has no image.

import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { complete } from "./llm.mjs";
import { safeFetch } from "./safeFetch.mjs";

const run = promisify(execFile);
const CARD = path.join(path.dirname(fileURLToPath(import.meta.url)), "overlay", "news_card.py");
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const BOT_UA = "SkipliContent/1.0 (news image search)"; // Wikimedia asks automated clients to say who they are
const FEED_UA = "SkipliContent/1.0 (RSS reader)";

export const DEFAULT_SOURCES = ["reuters.com/world", "apnews.com/world-news", "bbc.com/news/world", "aljazeera.com/news", "theguardian.com/world"];
export const MAX_POSTS = 5;

// Outlets with a public RSS feed; the others are listed through Google News RSS search.
const FEEDS = {
  "bbc.com": "https://feeds.bbci.co.uk/news/world/rss.xml",
  "bbc.co.uk": "https://feeds.bbci.co.uk/news/world/rss.xml",
  "aljazeera.com": "https://www.aljazeera.com/xml/rss/all.xml",
  "theguardian.com": "https://www.theguardian.com/world/rss",
  "npr.org": "https://feeds.npr.org/1004/rss.xml",
  "cbsnews.com": "https://www.cbsnews.com/latest/rss/world",
  "nytimes.com": "https://rss.nytimes.com/services/xml/rss/nyt/World.xml",
  "dw.com": "https://rss.dw.com/rdf/rss-en-world",
  "france24.com": "https://www.france24.com/en/rss",
};
const NAMES = {
  "reuters.com": "Reuters", "apnews.com": "AP", "bbc.com": "BBC", "bbc.co.uk": "BBC", "aljazeera.com": "Al Jazeera", "theguardian.com": "The Guardian",
  "npr.org": "NPR", "cbsnews.com": "CBS News", "nytimes.com": "The New York Times", "dw.com": "DW", "france24.com": "France 24", "cnn.com": "CNN",
  "nbcnews.com": "NBC News", "abcnews.go.com": "ABC News", "washingtonpost.com": "The Washington Post", "yahoo.com": "Yahoo News", "news.yahoo.com": "Yahoo News",
  "aljazeera.net": "Al Jazeera", "independent.co.uk": "The Independent", "theguardian.co.uk": "The Guardian", "cbc.ca": "CBC", "abc.net.au": "ABC News (Australia)",
  "pbs.org": "PBS", "euronews.com": "Euronews", "axios.com": "Axios", "latimes.com": "Los Angeles Times", "wsj.com": "The Wall Street Journal", "ft.com": "Financial Times",
  "bloomberg.com": "Bloomberg", "usatoday.com": "USA Today", "politico.com": "Politico", "politico.eu": "Politico", "scmp.com": "South China Morning Post",
  "sky.com": "Sky News", "news.sky.com": "Sky News", "voanews.com": "VOA", "afp.com": "AFP", "theglobeandmail.com": "The Globe and Mail", "japantimes.co.jp": "The Japan Times",
  "straitstimes.com": "The Straits Times", "thehindu.com": "The Hindu", "kyodonews.net": "Kyodo News", "aa.com.tr": "Anadolu Agency", "ctvnews.ca": "CTV News", "globalnews.ca": "Global News",
  "time.com": "TIME", "economist.com": "The Economist", "smh.com.au": "The Sydney Morning Herald", "yna.co.kr": "Yonhap", "rfi.fr": "RFI", "lemonde.fr": "Le Monde",
};

// Outlets whose reporting counts as a source. Copies found by search elsewhere are not read or cited.
const REPUTABLE = new Set(Object.keys(NAMES));
/** True for a link on an outlet in REPUTABLE (or one the owner listed as a source). */
export const reputable = (url, extra = []) => {
  const h = hostOf(url);
  return [...REPUTABLE, ...extra].some((k) => h === k || h.endsWith(`.${k}`));
};
/** "https://www.bbc.com/news/world" or "bbc.com/news/world" → "bbc.com". */
export const hostOf = (s) => {
  try {
    return new URL(/^https?:\/\//.test(s) ? s : `https://${s}`).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
/** The outlet's name for a link or host ("apnews.com" → "AP"); unknown hosts keep their domain. */
export const outletName = (urlOrHost) => {
  const h = hostOf(urlOrHost);
  const key = Object.keys(NAMES).find((k) => h === k || h.endsWith(`.${k}`));
  return key ? NAMES[key] : h;
};

// ---------- RSS ----------

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", mdash: "—", ndash: "–", hellip: "…" };
export const decode = (s) =>
  String(s ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()] ?? m));
// Tags out, entities decoded, then tags out again (feeds often escape the HTML of their summaries).
const strip = (html) => decode(String(html ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tag = (xml, name) => xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"))?.[1] ?? "";

/** RSS 2.0 / RDF items → { title, link, published, summary, outlet }. Google News titles end in " - Outlet". */
export function parseRss(xml, fallbackOutlet = "") {
  const out = [];
  for (const m of String(xml).matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const it = m[0];
    let title = strip(tag(it, "title"));
    const link = strip(tag(it, "link")) || it.match(/<link[^>]*href="([^"]+)"/i)?.[1] || "";
    const sourceName = strip(tag(it, "source"));
    const sourceUrl = it.match(/<source[^>]*url="([^"]+)"/i)?.[1] ?? "";
    let outlet = sourceName || fallbackOutlet || outletName(link);
    if (sourceName && title.endsWith(` - ${sourceName}`)) title = title.slice(0, -(sourceName.length + 3)).trim();
    const date = strip(tag(it, "pubDate")) || strip(tag(it, "dc:date"));
    const published = date ? Date.parse(date) : NaN;
    if (!title || !link) continue;
    if (sourceUrl && NAMES[hostOf(sourceUrl)]) outlet = outletName(sourceUrl); // "AP News" in Google's feed → "AP", as everywhere else
    out.push({ title, link, published: Number.isNaN(published) ? null : published, summary: strip(tag(it, "description")).slice(0, 400), outlet, google: /news\.google\.com/.test(link) });
  }
  return out;
}

/** GET with a browser User-Agent; 429 / 503 wait and try again (2 s, 6 s, 15 s). */
async function getText(url, { signal, fetchFn, headers = {}, tries = 4, safe = true } = {}) {
  const waits = [2000, 6000, 15000];
  for (let i = 0; ; i++) {
    const init = { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", ...headers }, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000) };
    const res = safe ? await safeFetch(url, init, fetchFn ? { fetchFn } : {}) : await (fetchFn ?? fetch)(url, init);
    if (res.ok) return res.text();
    if ((res.status === 429 || res.status === 503) && i < tries - 1) {
      await new Promise((r) => setTimeout(r, waits[Math.min(i, waits.length - 1)]));
      continue;
    }
    throw new Error(`HTTP ${res.status} at ${hostOf(url)}`);
  }
}

const googleNews = (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;

/** The last 24 h of stories from each source (its feed, else Google News search for the site). */
export async function listStories(sources, { signal, fetchFn, now = Date.now(), log = console } = {}) {
  const all = [];
  const failed = [];
  for (const src of sources) {
    const host = hostOf(src);
    if (!host) continue;
    const feedKey = Object.keys(FEEDS).find((k) => host === k || host.endsWith(`.${k}`));
    const name = outletName(host);
    try {
      // Feeds are read as what we are (some refuse a browser User-Agent); a feed that refuses → Google News search.
      let xml = feedKey ? await getText(FEEDS[feedKey], { signal, fetchFn, headers: { "User-Agent": FEED_UA }, tries: 2 }).catch((e) => (signal?.aborted ? Promise.reject(e) : null)) : null;
      const direct = !!xml;
      xml ??= await getText(googleNews(`site:${host} when:1d`), { signal, fetchFn });
      const items = parseRss(xml, name).map((x) => ({ ...x, outlet: direct ? name : x.outlet || name }));
      all.push(...items);
    } catch (e) {
      if (signal?.aborted) throw e;
      failed.push(name);
      log.warn?.(`news: ${host}: ${e.message}`);
    }
  }
  const fresh = all.filter((x) => !x.published || now - x.published < 26 * 3600_000);
  return { items: fresh, failed };
}

// ---------- grouping the same story ----------

const STOP = new Set("the a an and or but of to in on at for from by with as is are was were be been has have had it its this that these those after before over under into amid about says said say new news live latest update updates more than who what why how when where will would could can may might not no his her their they them he she we you your our out up down off top first last world us u.s. video watch photos".split(" "));
export const tokens = (title) =>
  new Set(
    title
      .toLowerCase()
      .replace(/[’']s\b/g, "")
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP.has(w)),
  );

/** Same story across outlets: titles sharing enough words land in one group (greedy, best match). */
export function groupStories(items) {
  const groups = [];
  for (const item of items) {
    const t = tokens(item.title);
    let best = null;
    let bestScore = 0;
    for (const g of groups) {
      const shared = [...t].filter((w) => g.words.has(w)).length;
      const score = shared / Math.min(t.size || 1, g.core.size || 1);
      if (shared >= 2 && score >= 0.4 && score > bestScore) {
        best = g;
        bestScore = score;
      }
    }
    if (best) {
      best.items.push(item);
      for (const w of t) best.words.add(w);
    } else groups.push({ items: [item], words: new Set(t), core: t });
  }
  return groups.map((g) => ({ items: g.items, outlets: [...new Set(g.items.map((x) => x.outlet))], newest: Math.max(...g.items.map((x) => x.published ?? 0)) }));
}

/** Stories covered by the most outlets first, then the newest. */
export const rankGroups = (groups) => [...groups].sort((a, b) => b.outlets.length - a.outlets.length || b.newest - a.newest);

// ---------- reading articles ----------

/** Main text of an article page: its paragraphs, without scripts, menus and captions. */
export function articleText(html) {
  const body = String(html)
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|figure|form)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const scope = body.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? body;
  const paras = [...scope.matchAll(/<p[\s>][\s\S]*?<\/p>/gi)].map((m) => strip(m[0])).filter((p) => p.length > 60 && !/^(sign up|subscribe|advertisement|read more|follow us|copyright|©)/i.test(p));
  return paras.join("\n").slice(0, 6000);
}

/** Bing News RSS for a headline: direct links (the "url" parameter of Bing's click link), incl. syndicated copies. */
export async function searchCopies(title, { signal, fetchFn } = {}) {
  const xml = await getText(`https://www.bing.com/news/search?q=${encodeURIComponent(title)}&format=rss&setlang=en-US`, { signal, fetchFn, tries: 2 });
  return parseRss(xml).map((x) => {
    let link = x.link;
    try {
      const u = new URL(link);
      if (/bing\.com$/.test(u.hostname) && u.searchParams.get("url")) link = u.searchParams.get("url");
    } catch {
      /* keep as is */
    }
    return { ...x, link, outlet: outletName(link) };
  });
}

/** bbc.co.uk does not answer from some networks; the same article is on bbc.com. */
const readable = (url) => url.replace(/^https:\/\/(www\.)?bbc\.co\.uk\//, "https://www.bbc.com/");

/**
 * Up to `max` readable texts for a story: its direct links first, then copies of the headline on reputable
 * outlets found through Bing News. Also returns direct links found per outlet (to replace Google News links).
 */
async function readStory(group, { signal, fetchFn, log, max = 3, own = [] }) {
  const texts = [];
  const links = new Map(); // outlet → a direct article link
  const tried = new Set();
  const tryRead = async (item) => {
    if (texts.length >= max || tried.has(item.link) || item.google) return;
    tried.add(item.link);
    try {
      const text = articleText(await getText(readable(item.link), { signal, fetchFn, tries: 1 }));
      if (text.length >= 400 && !texts.some((t) => t.outlet === item.outlet)) texts.push({ outlet: item.outlet, url: item.link, text });
    } catch (e) {
      if (signal?.aborted) throw e;
      log.warn?.(`news: read ${hostOf(item.link)}: ${e.message}`);
    }
  };
  for (const item of group.items) await tryRead(item);
  const googleOnly = group.items.some((x) => x.google);
  if (texts.length < 2 || googleOnly) {
    const copies = (await searchCopies(group.items[0].title, { signal, fetchFn }).catch(() => [])).filter((c) => reputable(c.link, own));
    for (const c of copies) if (!links.has(c.outlet)) links.set(c.outlet, c.link);
    if (texts.length < 2) for (const c of copies.slice(0, 8)) await tryRead(c);
  }
  return { texts, links };
}

// ---------- the model ----------

async function askJson(system, user, { signal, maxTokens = 1500 }) {
  const msg = await complete({ messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_object" }, temperature: 0.2 }, { signal, maxTokens });
  const raw = String(msg.content ?? "").replace(/^```(?:json)?|```$/g, "").trim();
  try {
    return { data: JSON.parse(raw), usage: msg.usage };
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) return { data: JSON.parse(m[0]), usage: msg.usage };
    throw new Error("AI không trả về JSON hợp lệ");
  }
}

const PICK_SYSTEM = `You are the editor of a neutral world-news Facebook page for a US and international audience.
From the numbered story list, pick the stories to post today. Prefer, in this order: covered by several outlets; broad impact; US or international interest; likely to have a usable free photo (a known place, building, person in public office, flag, map-able event); will not be stale within a few hours. Avoid celebrity gossip, sports scores, opinion pieces, live blogs and duplicates of the same story.
Answer JSON only: {"picks":[{"n":<number from the list>,"why":"<one short reason>"}]}`;

const WRITE_SYSTEM = `You write one Facebook post for a neutral world-news page, in natural US English, from the article texts given.
RULES (strict):
- Every fact you state must appear in at least TWO of the given texts (different outlets). A fact in only one text: attribute it ("according to Reuters") or drop it. Details the texts disagree on: leave them out.
- Never invent numbers, names, dates or quotes. Short verbatim quotes only (under 12 words), and only if they appear in a text.
- Neutral tone: no opinion, no loaded words (shocking, evil, slams, destroys), no clickbait that the facts do not support.
- No graphic detail. Casualty numbers only as the texts give them.
- If the story is still developing, set "developing": true.
OUTPUT JSON only:
{"headline":"<image headline, at most 70 characters, plain, no emoji>",
 "hook":"<one full sentence that makes people want to read, factual, ending with a period>",
 "facts":["<1 or 2 short full sentences of key verified facts that ADD to the hook (never repeat it), each ending with a period>"],
 "emoji":"<at most one emoji fitting the story, or empty>",
 "outlets":["<names of the outlets whose texts back the facts>"],
 "developing":true|false,
 "hashtags":["#worldnews","#news","<1 to 3 more, specific to the story, no spaces>"],
 "image_query":"<2 to 4 words to find a real, free photo on Wikimedia Commons of the main place, building or public figure, e.g. 'Kremlin Moscow' or 'Paul Martin Canada'>",
 "generic_query":"<2 to 3 words for a generic illustrative stock photo, e.g. 'container ship port'>"}`;

// ---------- photos ----------

const FREE_LICENSE = /^(cc0|cc[ -]by(-sa)?[ -]\d(\.\d)?|cc[ -]by(-sa)?\b|public domain|pd\b|pd-|no restrictions)/i;

/** Free-license photos on Wikimedia Commons for a query: { url, width, height, author, license, page }. */
export async function commonsPhotos(query, { signal, fetchFn } = {}) {
  const q = new URLSearchParams({ action: "query", format: "json", generator: "search", gsrsearch: `${query} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "12", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1600", origin: "*" });
  const text = await getText(`https://commons.wikimedia.org/w/api.php?${q}`, { signal, fetchFn, headers: { "User-Agent": BOT_UA }, tries: 2 });
  const pages = Object.values(JSON.parse(text).query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const out = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    const meta = info?.extmetadata ?? {};
    const license = strip(meta.LicenseShortName?.value ?? "");
    const cats = strip(meta.Categories?.value ?? "");
    if (!info || !/^image\/(jpeg|png)$/.test(info.mime) || info.width < 900 || info.height < 600) continue;
    if (!FREE_LICENSE.test(license)) continue;
    if (/\bAI[- ]generated|artificial intelligence|DALL|Midjourney|Stable Diffusion/i.test(`${cats} ${p.title}`)) continue;
    const author = strip(meta.Artist?.value ?? "").replace(/\s*\(talk\)$/i, "").slice(0, 60) || "Unknown author";
    const about = strip(meta.ImageDescription?.value ?? "").slice(0, 160) || p.title.replace(/^File:/, "").replace(/\.\w+$/, "").replace(/_/g, " ");
    out.push({ url: info.thumburl ?? info.url, width: info.thumbwidth ?? info.width, height: info.thumbheight ?? info.height, author, license, page: info.descriptionurl, source: "Wikimedia Commons", about });
  }
  return out;
}

/** Pexels (only with PEXELS_API_KEY): generic stock, always labelled illustrative. */
async function pexelsPhotos(query, { signal, fetchFn } = {}) {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];
  const text = await getText(`https://api.pexels.com/v1/search?${new URLSearchParams({ query, per_page: "5", orientation: "portrait" })}`, { signal, fetchFn, headers: { Authorization: key }, tries: 2 });
  return (JSON.parse(text).photos ?? []).map((p) => ({ url: p.src?.large2x ?? p.src?.original, width: p.width, height: p.height, author: p.photographer || "Pexels", license: "Pexels License", page: p.url, source: "Pexels", about: p.alt || query }));
}

/** A photo for the post: a real one of the subject, else generic stock labelled "Illustrative", else null. */
export async function findPhoto(post, { signal, fetchFn, log = console } = {}) {
  const tries = [
    [post.image_query, false, commonsPhotos],
    [post.generic_query, true, commonsPhotos],
    [post.generic_query, true, pexelsPhotos],
  ];
  for (const [query, illustrative, search] of tries) {
    if (!query) continue;
    try {
      const [hit] = await search(String(query).slice(0, 80), { signal, fetchFn });
      if (hit) return { ...hit, illustrative };
    } catch (e) {
      if (signal?.aborted) throw e;
      log.warn?.(`news: photo search "${query}": ${e.message}`);
    }
  }
  return null;
}

/** Never a photo of the event itself: a picture of the place or person is a file photo, stock is illustrative. */
export const creditOf = (photo) => {
  const note = photo.illustrative ? " (Illustrative)" : " (File photo)";
  return photo.source === "Pexels" ? `Photo: ${photo.author} / Pexels${note}` : `Photo: ${photo.author} / ${photo.license} via Wikimedia Commons${note}`;
};

/** Draw the 1080x1350 card into `out` (photo optional: demo cards are plain navy). */
export async function renderCard(out, { photoFile = null, headline, credit = "", label = "World" }) {
  const dir = await mkdtemp(path.join(tmpdir(), "news-card-"));
  try {
    const spec = path.join(dir, "spec.json");
    await writeFile(spec, JSON.stringify({ photo: photoFile, headline, credit, label }));
    await run(process.env.PYTHON ?? "python3", [CARD, out, spec], { timeout: 60_000 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---------- the post ----------

const dayLabel = (now) => new Date(now).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

/** Caption: hook (+ emoji), 1 to 3 fact lines, "as of", Source line, photo credit, 3 to 5 hashtags. */
export function captionOf(w, { sources, credit, now = Date.now() }) {
  const hook = String(w.hook ?? "").trim();
  const words = (s) => new Set(s.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const hookWords = words(hook);
  // A fact line that only says the hook again is dropped (small models repeat it).
  const facts = (Array.isArray(w.facts) ? w.facts : []).map((f) => String(f).trim()).filter((f) => {
    const fw = [...words(f)];
    return f && fw.filter((x) => hookWords.has(x)).length / (fw.length || 1) < 0.8;
  });
  const lines = [`${hook}${w.emoji ? ` ${String(w.emoji).trim().slice(0, 4)}` : ""}`, ...facts.slice(0, 2)];
  if (w.developing) lines.push(`(As of ${dayLabel(now)}, developing story.)`);
  const tags = [...new Set(["#worldnews", "#news", ...(w.hashtags ?? []).map((h) => `#${String(h).replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "")}`).filter((h) => h.length > 2)])].slice(0, 5);
  return [lines.filter(Boolean).join("\n"), "", `Source: ${sources.join(", ")}`, credit ? credit : null, "", tags.join(" ")].filter((l) => l !== null).join("\n").trim();
}

/** Headline for the image: at most 70 characters, cut at a word. */
export const shortHeadline = (s) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= 70) return t;
  return `${t.slice(0, 70).replace(/\s+\S*$/, "")}…`;
};

/**
 * The whole run. deps: { imagesDir, fileName(i) → "<job id>-n<i>.png", fetchFn, mock, log }.
 * @returns {{ result: string, fields: { news: { title, posts } } }}
 */
export async function runNews(job, { setPhase, signal }, { imagesDir, fileName, fetchFn, mock = false, log = console, now = Date.now() }) {
  const input = job.input ?? {};
  const count = Math.min(MAX_POSTS, Math.max(1, Number(input.count) || 4));
  const title = `Today's news · ${dayLabel(now)}`;
  if (mock) return mockNews(job, { imagesDir, fileName, count, title, setPhase });

  let candidates;
  const notes = [];
  const ownHosts = (input.sources?.length ? input.sources : DEFAULT_SOURCES).map(hostOf).filter(Boolean);
  if (input.url) {
    await setPhase("Đang đọc bài báo bạn dán…");
    const html = await getText(input.url, { signal, fetchFn, tries: 2 }).catch(() => "");
    const head = strip(html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1] ?? tag(html, "title")).replace(/\s*[|–-]\s*[^|–-]+$/, "");
    if (!head) throw new Error("Không đọc được bài báo này. Thử dán link bài khác, hoặc để trống để tự chọn tin.");
    candidates = [{ items: [{ title: head, link: input.url, outlet: outletName(input.url), published: now }], outlets: [outletName(input.url)] }];
  } else {
    await setPhase("Đang lấy tin 24 giờ qua từ các trang báo…");
    const { items, failed } = await listStories(input.sources?.length ? input.sources : DEFAULT_SOURCES, { signal, fetchFn, now, log });
    if (failed.length) notes.push(`Không lấy được tin từ: ${failed.join(", ")}.`);
    if (!items.length) throw new Error("Không lấy được tin nào từ các trang đã chọn. Thử lại sau ít phút.");
    const ranked = rankGroups(groupStories(items)).slice(0, 25);
    await setPhase(`Đã có ${items.length} tin, ${ranked.length} sự kiện. AI đang chọn ${count} tin lớn nhất…`);
    const list = ranked.map((g, i) => `${i + 1}. ${g.items[0].title} (${g.outlets.length} outlets: ${g.outlets.join(", ")})`).join("\n");
    const { data } = await askJson(PICK_SYSTEM, `Pick ${Math.min(count + 2, ranked.length)} stories, best first.\n\n${list}`, { signal, maxTokens: 800 });
    const picked = (data.picks ?? []).map((p) => ranked[Number(p.n) - 1]).filter(Boolean);
    candidates = [...new Set([...picked, ...ranked])].slice(0, count + 3); // spares in case a story cannot be checked
  }

  const posts = [];
  for (const group of candidates) {
    if (posts.length >= count) break;
    const n = posts.length + 1;
    await setPhase(`Tin ${n}/${count}: đang đọc và đối chiếu các nguồn…`);
    const { texts, links } = await readStory(group, { signal, fetchFn, log, own: ownHosts });
    // Two outlets needed. One readable text + other outlets' headlines still lets single-source facts be attributed.
    const headlines = group.items.filter((x) => !texts.some((t) => t.outlet === x.outlet)).slice(0, 6).map((x) => `- ${x.outlet}: ${x.title}${x.summary ? `. ${x.summary.slice(0, 200)}` : ""}`);
    if (texts.length < 2 && !(texts.length === 1 && headlines.length >= 1)) {
      notes.push(`Bỏ tin "${group.items[0].title.slice(0, 80)}": không đọc được đủ 2 nguồn.`);
      continue;
    }
    await setPhase(`Tin ${n}/${count}: AI đang viết bài…`);
    const user = [
      `Today is ${dayLabel(now)} (US Eastern).`,
      ...texts.map((t, i) => `=== TEXT ${i + 1} (${t.outlet}) ===\n${t.text.slice(0, texts.length > 2 ? 2600 : 3800)}`),
      headlines.length ? `=== OTHER OUTLETS' HEADLINES (they confirm only what they say) ===\n${headlines.join("\n")}` : "",
    ].filter(Boolean).join("\n\n");
    let w;
    try {
      w = (await askJson(WRITE_SYSTEM, user, { signal, maxTokens: 900 })).data;
    } catch (e) {
      if (signal?.aborted) throw e;
      notes.push(`Bỏ tin "${group.items[0].title.slice(0, 80)}": AI không viết được (${e.message}).`);
      continue;
    }
    if (!w.hook || !Array.isArray(w.facts)) continue;
    // Sources: the outlets the model named that we actually read or listed, in the order read.
    // Later entries win: the article actually read beats a direct feed link, which beats a Google News link.
    const known = new Map([...group.items.map((x) => [x.outlet, x.link]), ...links, ...group.items.filter((x) => !x.google).map((x) => [x.outlet, x.link]), ...texts.map((t) => [t.outlet, t.url])]);
    const named = (w.outlets ?? []).map(String).filter((o) => known.has(o));
    const sourceNames = [...new Set([...named, ...texts.map((t) => t.outlet)])].slice(0, 4);
    const sources = sourceNames.map((name) => ({ name, url: known.get(name) }));

    await setPhase(`Tin ${n}/${count}: đang tìm ảnh có giấy phép tự do…`);
    const photo = await findPhoto(w, { signal, fetchFn, log });
    const headline = shortHeadline(w.headline || group.items[0].title);
    let image = null;
    if (photo) {
      const dir = await mkdtemp(path.join(tmpdir(), "news-photo-"));
      try {
        const res = await safeFetch(photo.url, { headers: { "User-Agent": BOT_UA }, signal }, fetchFn ? { fetchFn } : {});
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const src = path.join(dir, "photo");
        await writeFile(src, Buffer.from(await res.arrayBuffer()));
        const file = fileName(n);
        const credit = creditOf(photo);
        await setPhase(`Tin ${n}/${count}: đang làm ảnh bài đăng…`);
        await renderCard(path.join(imagesDir, file), { photoFile: src, headline, credit, label: photo.illustrative ? "Illustrative" : "World" });
        // Alt describes the picture actually used (the model only knows the story, not the photo).
        image = { file, width: 1080, height: 1350, alt: `${photo.illustrative ? "Illustrative photo" : "File photo"}: ${photo.about}. Headline: ${headline}`.slice(0, 300), credit, page: photo.page, illustrative: photo.illustrative };
      } catch (e) {
        if (signal?.aborted) throw e;
        log.warn?.(`news: image for post ${n}: ${e.message}`);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
    if (!image) notes.push(`Tin ${n}: chưa có ảnh có giấy phép phù hợp, hãy tự thêm ảnh khi đăng.`);
    posts.push({ id: `p${n}`, title: headline, caption: captionOf(w, { sources: sourceNames, credit: image?.credit, now }), image, sources, developing: !!w.developing });
  }
  if (!posts.length) throw new Error("Không có tin nào đủ 2 nguồn để đăng. Thử lại sau, hoặc dán link một bài báo.");
  return {
    result: posts.map((p, i) => `## Tin ${i + 1}: ${p.title}\n\n${p.caption}\n\nNguồn: ${p.sources.map((s) => s.url).join(" , ")}`).join("\n\n"),
    fields: { news: { title, posts }, ...(notes.length ? { notice: notes.join(" ") } : {}) },
  };
}

/** Demo mode: canned posts on plain cards, so the page and the Social handoff can be tried offline. */
async function mockNews(job, { imagesDir, fileName, count, title, setPhase }) {
  const canned = [
    { title: "Paul Martin, Canada's 21st prime minister, dies at 88", hook: "Former Canadian Prime Minister Paul Martin has died at 88.", facts: ["Martin led Canada from 2003 to 2006 after nearly a decade as finance minister.", "Tributes came from across party lines on Sunday."], emoji: "🇨🇦", sources: [["Reuters", "https://www.reuters.com/world/americas/"], ["CBC", "https://www.cbc.ca/news"]], tags: ["#Canada", "#PaulMartin"] },
    { title: "EU leaders meet in Brussels on Ukraine funding", hook: "EU leaders are meeting in Brussels to decide on new funding for Ukraine.", facts: ["The package needs the backing of all 27 member states.", "A decision is expected by Friday."], emoji: "🇪🇺", sources: [["AP", "https://apnews.com/world-news"], ["BBC", "https://www.bbc.com/news/world"]], tags: ["#EU", "#Ukraine"], developing: true },
    { title: "Strong earthquake shakes northern Japan, no tsunami warning", hook: "A strong earthquake shook northern Japan early Monday.", facts: ["Japan's weather agency said no tsunami warning was issued.", "There were no immediate reports of serious damage."], emoji: "", sources: [["Al Jazeera", "https://www.aljazeera.com/news/"], ["The Guardian", "https://www.theguardian.com/world"]], tags: ["#Japan", "#earthquake"], developing: true },
    { title: "UN climate talks end with a deal on adaptation funds", hook: "UN climate talks closed with a deal to raise adaptation funding.", facts: ["Delegates agreed to a new target after two extra days of talks."], emoji: "🌍", sources: [["Reuters", "https://www.reuters.com/world/"], ["AP", "https://apnews.com/world-news"]], tags: ["#climate", "#UN"] },
    { title: "Panama Canal traffic returns to normal after drought limits", hook: "Ships are moving through the Panama Canal at normal levels again.", facts: ["The canal authority lifted the last drought limits this week."], emoji: "🚢", sources: [["BBC", "https://www.bbc.com/news/world"], ["Reuters", "https://www.reuters.com/world/"]], tags: ["#PanamaCanal", "#shipping"] },
  ];
  const posts = [];
  for (const [i, c] of canned.slice(0, count).entries()) {
    const n = i + 1;
    await setPhase(`Tin ${n}/${count}: đang làm ảnh bài đăng (chế độ demo)…`);
    const file = fileName(n);
    const credit = "Demo image (no photo in demo mode)";
    await renderCard(path.join(imagesDir, file), { headline: c.title, credit, label: "Demo" });
    const w = { hook: c.hook, facts: c.facts, emoji: c.emoji, hashtags: c.tags, developing: c.developing };
    posts.push({ id: `p${n}`, title: c.title, caption: captionOf(w, { sources: c.sources.map(([s]) => s), credit }), image: { file, width: 1080, height: 1350, alt: c.title, credit }, sources: c.sources.map(([name, url]) => ({ name, url })), developing: !!c.developing });
  }
  return {
    result: posts.map((p, i) => `## Tin ${i + 1}: ${p.title}\n\n${p.caption}`).join("\n\n"),
    fields: { news: { title, posts }, notice: "Chế độ demo: tin và ảnh là mẫu, không lấy từ báo thật." },
  };
}

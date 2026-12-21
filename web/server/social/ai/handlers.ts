/**
 * The two AI routes. The server owns the prompts and the tool list, so the
 * browser can't turn the keys into a general-purpose AI proxy.
 */
import { AGENT_TOOLS, type AiContext, type AiMessage, type CaptionsBody, type CaptionsResult, type ChatBody, type ChatResult, type PlanBody, type PlanResult, type RepliesBody, type RepliesResult } from '@social/api/ai-protocol'
import type { PlannedPost } from '@social/api/types'
import { complete } from './providers'

const VOICE: Record<string, string> = {
  friendly: 'warm and friendly, like a host greeting regulars',
  casual: 'casual and relaxed',
  professional: 'polished and professional',
  witty: 'witty and playful, with light humor',
  persuasive: 'persuasive, giving people a clear reason to come in or order now',
  inspirational: 'uplifting and heartfelt',
  formal: 'formal and refined',
}
const LENGTH: Record<string, string> = { short: '1–2 short sentences', medium: '3–4 sentences', long: '5–7 sentences' }
const EMOJI: Record<string, string> = { none: 'no emoji at all', minimal: 'at most 1 emoji', moderate: '2–3 emoji', high: '4–6 emoji' }
const PLATFORM: Record<string, string> = {
  facebook: 'a Facebook Page post',
  instagram: 'an Instagram feed post (hashtags welcome, max 2,200 characters)',
  threads: 'a Threads post (max 500 characters, conversational, 0–1 hashtags)',
  tiktok: 'a TikTok video caption (short, punchy, 3–5 hashtags)',
  google: 'a Google Business Profile update (informative, no hashtags, max 1,500 characters)',
}

/** Who the page belongs to, in the words each prompt uses. */
const KIND = {
  restaurant: { page: 'a US restaurant', label: 'Restaurant', facts: 'Never invent prices, dates, discounts or menu items.' },
  news: {
    page: 'a news page that shares verified world news',
    label: 'News page',
    facts:
      'Never invent facts, numbers, names, dates or quotes. Keep every source credit and link the user gave. Neutral, factual tone: no hype or "shocking"-type words, no opinions, no clickbait.',
  },
  business: { page: 'a local business', label: 'Business', facts: 'Never invent prices, dates, discounts, products or services.' },
} as const
const kindOf = (c: AiContext) => KIND[c.pageKind ?? 'restaurant'] ?? KIND.restaurant

function restaurantLines(c: AiContext) {
  const r = c.restaurant
  return [`${kindOf(c).label}: ${r.name}`, r.address && `Address: ${r.address}`, r.phone && `Phone: ${r.phone}`, r.orderUrl && `Online ordering: ${r.orderUrl}`, r.website && `Website: ${r.website}`]
    .filter(Boolean)
    .join('\n')
}

export async function captions(body: CaptionsBody): Promise<CaptionsResult> {
  const { request: q, context } = body
  const system = [
    `You write social media captions for ${kindOf(context).page}. Write in American English.`,
    restaurantLines(context),
    '',
    'Rules:',
    `- Tone: ${VOICE[q.voice] ?? q.voice}.`,
    `- Length: ${LENGTH[q.length] ?? q.length}, plus hashtags if they fit the platform.`,
    `- Emoji: ${EMOJI[q.emoji] ?? q.emoji}.`,
    `- Format for ${q.platform ? PLATFORM[q.platform] : 'Facebook and Instagram'}.`,
    `- Only state facts the user gave you or that are listed above. ${kindOf(context).facts}`,
    '- Plain text: no Markdown, no quotation marks around the caption.',
    '- Write 3 clearly different options (different opening and angle).',
    'Reply with JSON only, in this shape: {"captions": ["...", "...", "..."]}',
  ].join('\n')
  const ask = q.draft?.trim()
    ? `Rewrite and improve this caption${q.prompt ? `, focusing on: ${q.prompt}` : ''}:\n\n${q.draft}`
    : `Write captions about: ${q.prompt || (context.pageKind === 'news' ? 'today’s top story' : 'today’s special')}`

  const out = await complete({ system, messages: [{ role: 'user', text: ask }], json: true, label: 'captions' })
  let list: unknown
  try {
    list = JSON.parse(out.text.slice(out.text.indexOf('{'), out.text.lastIndexOf('}') + 1)).captions
  } catch {
    list = null
  }
  const clean = Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).map((c) => c.trim()) : []
  if (!clean.length) throw new Error('The AI reply could not be read. Please try again.')
  return { captions: clean.slice(0, 3), provider: out.provider }
}

export async function chat(body: ChatBody): Promise<ChatResult> {
  const { context } = body
  const system = [
    `You are Skipli AI, the assistant inside Skipli Social. This workspace belongs to ${kindOf(context).page}. Owners and their staff use the app to write posts and publish them to Facebook, Instagram, Threads, TikTok and Google Business Profile, with an approval step for staff posts.`,
    restaurantLines(context),
    `You are talking with ${context.user.name} (${context.user.role}). It is now ${context.now} (${context.restaurant.timezone}).`,
    '',
    'How to answer:',
    '- Be brief and friendly: a few short sentences or a short list. Plain text only, no Markdown (no **, #, tables). Start list lines with "• ".',
    '- For anything about this page’s posts, schedule, approvals, channels or results, call a tool first. Never make up posts, numbers or dates.',
    `- When asked for a caption or post idea, write it directly in the reply. Only state facts the user gave or that tools returned. ${kindOf(context).facts}`,
    '- When the user asks to create, save or start a draft or post, call create_draft with the complete caption, then say it was saved.',
    '- You cannot publish, schedule, approve, reject or delete posts. Say where in the app to do it (Approvals, Calendar, Posts, Channels).',
    '- The app turns tool results into buttons, so never paste links, URLs or IDs.',
    '- Reply in the language the user writes in.',
  ].join('\n')

  const out = await complete({ system, messages: trim(body.messages), tools: AGENT_TOOLS, label: 'chat' })
  return { message: { text: out.text, toolCalls: out.toolCalls.length ? out.toolCalls : undefined }, provider: out.provider }
}

/** Keeps requests small: the last ~30 messages, never starting on a tool result. */
function trim(messages: AiMessage[]) {
  let list = messages.slice(-30)
  while (list.length && list[0].role !== 'user') list = list.slice(1)
  return list
}

/** Reads the {...} object out of a model reply (models sometimes wrap JSON in text or code fences). */
function jsonOf(text: string): any {
  try {
    return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  } catch {
    return null
  }
}

const addDays = (ymd: string, n: number) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

const PLAN_TIMES = {
  restaurant: '- Pick times restaurants get attention: lunch posts 10:30–11:30, dinner posts 16:30–18:30, weekend brunch 9:00–10:00. Times are local time, 24-hour HH:mm.',
  news: '- Pick times people check the news: morning 7:00–9:00, lunch 12:00–13:00, evening 18:00–21:00. Times are local time, 24-hour HH:mm.',
  business: '- Pick times people browse: late morning 10:00–12:00 or early evening 17:00–19:00. Times are local time, 24-hour HH:mm.',
} as const
const PLAN_VARIETY = {
  restaurant: '- Build the plan around what the owner wrote. Mix in variety (a dish photo idea, behind the scenes, a thank-you to regulars, a reason to visit this week) when the brief is short.',
  news: '- Build the plan around the stories the user wrote. Do not make up news: if the brief is short, plan explainers, recaps or "what to watch this week" posts about the topics given, and leave facts for the user to fill in.',
  business: '- Build the plan around what the owner wrote. Mix in variety (a product or service, behind the scenes, a customer thank-you, a reason to visit this week) when the brief is short.',
} as const

export async function plan(body: PlanBody): Promise<PlanResult> {
  const { request: q, context } = body
  const start = /^\d{4}-\d{2}-\d{2}$/.test(q.startDate) ? q.startDate : new Date().toISOString().slice(0, 10)
  const end = addDays(start, 6)
  const count = Math.min(7, Math.max(3, Math.round(Number(q.count) || 5)))
  const platforms = (q.platforms ?? []).map((p) => PLATFORM[p]).filter(Boolean)
  const system = [
    `You plan a week of social media posts for ${kindOf(context).page}. Write in American English.`,
    restaurantLines(context),
    `It is now ${context.now} (${context.restaurant.timezone}).`,
    '',
    'Rules:',
    `- Plan exactly ${count} posts between ${start} and ${end} (inclusive). Spread them out; never two on the same day unless there are more than 7.`,
    PLAN_TIMES[context.pageKind ?? 'restaurant'] ?? PLAN_TIMES.restaurant,
    PLAN_VARIETY[context.pageKind ?? 'restaurant'] ?? PLAN_VARIETY.restaurant,
    `- Tone: ${VOICE[q.voice] ?? 'warm and friendly'}. 2–4 sentences per caption, 1–2 emoji, 2–4 hashtags at the end.`,
    platforms.length ? `- The posts go to: ${platforms.join('; ')}. Keep every caption under 500 characters so it fits all of them.` : '- Keep every caption under 500 characters.',
    `- Only state facts the owner gave you or that are listed above. ${kindOf(context).facts}`,
    '- Plain text in captions: no Markdown.',
    'Reply with JSON only: {"posts": [{"date": "YYYY-MM-DD", "time": "HH:mm", "title": "short idea name", "caption": "..."}]}',
  ].join('\n')
  const out = await complete({ system, messages: [{ role: 'user', text: `What's happening this week:\n${q.brief || 'Nothing special, plan a normal week.'}` }], json: true, label: 'plan' })
  const raw = jsonOf(out.text)?.posts
  const posts: PlannedPost[] = (Array.isArray(raw) ? raw : [])
    .map((p: any) => ({
      date: String(p?.date ?? ''),
      time: String(p?.time ?? '').padStart(5, '0'),
      title: String(p?.title ?? '').trim().slice(0, 80),
      caption: String(p?.caption ?? '').trim().slice(0, 2200),
    }))
    .filter((p) => p.caption && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.date >= start && p.date <= end && /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, count)
  if (!posts.length) throw new Error('The AI plan could not be read. Please try again.')
  return { posts: posts.map((p) => ({ ...p, title: p.title || p.caption.split(/[.!?\n]/)[0].slice(0, 60) })), provider: out.provider }
}

export async function replies(body: RepliesBody): Promise<RepliesResult> {
  const { comment: c, context } = body
  const review = c.kind === 'review'
  const system = [
    `You write replies for ${kindOf(context).page} to ${review ? 'a Google review' : `a comment on its ${c.platform} post`}. Write in the language the customer used.`,
    restaurantLines(context),
    '',
    'Rules:',
    context.pageKind === 'news'
      ? '- Sound like the page’s editor: polite, neutral, short (1–3 sentences). Never argue about politics or take sides. If they point out a mistake, thank them and say the team will check it.'
      : '- Sound like the owner: warm, human, short (1–3 sentences). Use the customer’s first name once if it looks like a name.',
    review && (c.rating ?? 5) <= 3
      ? '- This is a low rating: thank them, apologize without excuses, and invite them to contact the restaurant directly (phone above, if listed) so you can make it right. Never argue.'
      : '- Thank them and add one specific, friendly detail from what they wrote.',
    '- If they asked a question you can’t answer from the facts above, say you’ll message them or ask them to call. Never invent hours, prices, deals or policies.',
    '- No hashtags. At most 1 emoji. Plain text.',
    '- Write 3 clearly different options.',
    'Reply with JSON only: {"replies": ["...", "...", "..."]}',
  ]
    .filter(Boolean)
    .join('\n')
  const ask = `${review ? `Review (${c.rating ?? '?'} stars)` : 'Comment'} from ${c.author}:\n${c.text}`
  const out = await complete({ system, messages: [{ role: 'user', text: ask }], json: true, label: 'replies' })
  const list = jsonOf(out.text)?.replies
  const clean = Array.isArray(list) ? list.filter((r): r is string => typeof r === 'string' && r.trim().length > 0).map((r) => r.trim().slice(0, 1000)) : []
  if (!clean.length) throw new Error('The AI reply could not be read. Please try again.')
  return { replies: clean.slice(0, 3), provider: out.provider }
}

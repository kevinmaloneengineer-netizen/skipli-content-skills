import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { addHours, format, parseISO, startOfHour } from 'date-fns'
import { AlertTriangle, ArrowUpRight, ClipboardCheck, ImageOff } from 'lucide-react'
import { useAccounts, useSavePost, useSession, useSettings } from '@social/api/hooks'
import { copyContentImage } from '@social/api'
import type { Platform } from '@social/api/types'
import { Button } from '@social/components/ui/Button'
import { Checkbox, Chip, Field, Input, Select, Textarea } from '@social/components/ui/Field'
import { Card, EmptyState, Skeleton } from '@social/components/ui/Misc'
import { errorMessage, useToast } from '@social/components/ui/Toast'
import { PageHeader } from '@social/components/PageHeader'
import { PlatformIcon } from '@social/components/PlatformIcon'
import { PLATFORM_RULES, defaultOptions } from '@social/domain/platforms'
import { canPublishDirectly } from '@social/domain/permissions'
import { CONTENT_URL } from '@social/lib/apps'
import { pluralize } from '@social/lib/format'
import { fromLocal, iso, now, zoneLabel } from '@social/lib/zone'

/** One finished post from a Skipli Content batch (GET /api/content/runs/:id/social-batch). */
interface BatchPost {
  id: string
  title: string
  caption: string
  image: { url: string; width?: number; height?: number; alt?: string; credit?: string } | null
  sources: { name: string; url: string }[]
}
interface Batch {
  runId: string
  kind: string
  title: string
  posts: BatchPost[]
}
interface Row extends BatchPost {
  picked: boolean
  date: string
  time: string
}

const MAX_POSTS = 5
const HOURS_APART = [2, 3, 4, 6, 8, 12, 24]

/**
 * Turns a batch of finished posts from Skipli Content (e.g. "Today's news") into scheduled posts
 * that wait for approval. Content links here with ?from=content&run=<id>&token=<token>.
 */
export function ImportPostsPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data: accounts = [] } = useAccounts()
  const { data: session } = useSession()
  const { data: settings } = useSettings()
  const save = useSavePost()
  const batch = useBatch(params.get('run'), params.get('token'))

  const connected = accounts.filter((a) => a.status === 'connected')
  const [accountIds, setAccountIds] = useState<string[] | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [start, setStart] = useState(() => nextSlot())
  const [gap, setGap] = useState(6)
  const [adding, setAdding] = useState(false)

  // News posts go to the Facebook Page by default.
  const chosen = accountIds ?? connected.filter((a) => a.platform === 'facebook').map((a) => a.id)
  const platforms = [...new Set(connected.filter((a) => chosen.includes(a.id)).map((a) => a.platform))] as Platform[]
  const toggle = (id: string) => setAccountIds(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])

  // Spread the posts out from the start time, `gap` hours apart (re-run when either changes).
  useEffect(() => {
    if (!batch.data) return
    const first = fromLocal(start.date, start.time)
    setRows((old) =>
      batch.data!.posts.map((p, i) => {
        const at = addHours(first, i * gap)
        return { ...p, picked: old?.find((o) => o.id === p.id)?.picked ?? true, caption: old?.find((o) => o.id === p.id)?.caption ?? p.caption, date: format(at, 'yyyy-MM-dd'), time: format(at, 'HH:mm') }
      }),
    )
  }, [batch.data, start, gap])

  const update = (id: string, patch: Partial<Row>) => setRows((r) => r && r.map((x) => (x.id === id ? { ...x, ...patch } : x)))
  const picked = (rows ?? []).filter((r) => r.picked && r.caption.trim() && !isPast(r))
  const needsPhoto = platforms.some((p) => PLATFORM_RULES[p].requiresMedia)
  const direct = session && settings ? canPublishDirectly(session.user, settings) : false

  const addAll = async () => {
    if (!picked.length) return
    if (!platforms.length) return toast.error('Pick at least one channel.')
    setAdding(true)
    const targets = connected.filter((a) => chosen.includes(a.id))
    const options = Object.assign({}, ...platforms.map((p) => defaultOptions(p)))
    const title = batch.data!.title
    let done = 0
    let uncopied = 0
    try {
      for (const r of picked) {
        const name = `${(r.title || 'post').replace(/[^\w -]+/g, '').slice(0, 60) || 'post'}.png`
        // Keep our own copy of the photo; if that fails, the post still uses Content's link.
        const photo = r.image ? ((await copyContentImage(r.image.url, name)) ?? (uncopied++, r.image.url)) : null
        await save.mutateAsync({
          input: {
            caption: r.caption.trim(),
            media: photo ? [{ assetId: null, url: photo, type: 'image', name }] : [],
            targets: targets.map((a) => ({ accountId: a.id, caption: null })),
            options,
            scheduledAt: iso(fromLocal(r.date, r.time)),
            recurrence: null,
            campaignId: null,
            source: { app: 'content', title: r.title || title, runId: batch.data!.runId, links: r.sources },
          },
          intent: 'submit',
        })
        done++
      }
      toast.success(`${pluralize(done, 'post')} sent for approval. Approve them and they go out at their times.`)
      if (uncopied) toast.info(`${pluralize(uncopied, 'photo')} couldn’t be copied to Skipli and still load from Skipli Content. Keep Skipli Content online until they’re published.`)
      navigate('/aisocialmedia/approvals')
    } catch (e) {
      toast.error(done ? `Added ${done} of ${picked.length}. ${errorMessage(e)}` : errorMessage(e))
      setAdding(false)
    }
  }

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Posts', to: '/aisocialmedia/posts' }, { label: 'From Skipli Content' }]}
        title={batch.data?.title || 'Posts from Skipli Content'}
        description="Check each post and its sources, pick the times, then send them for approval. Nothing is published until a reviewer approves it."
      />
      {batch.error ? (
        <Card>
          <EmptyState icon={<AlertTriangle className="size-5" />} title="These posts couldn’t be loaded" description={batch.error} action={<Link to="/aisocialmedia/posts" className="text-sm font-medium text-brand-700 hover:underline">Go to Posts</Link>} />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          <Card className="h-fit space-y-5 p-5">
            <div className="grid grid-cols-2 gap-3">
              <Field label="First post">
                <Input type="date" value={start.date} min={format(now(), 'yyyy-MM-dd')} onChange={(e) => e.target.value && setStart({ ...start, date: e.target.value })} />
              </Field>
              <Field label="At">
                <Input type="time" value={start.time} onChange={(e) => e.target.value && setStart({ ...start, time: e.target.value })} />
              </Field>
            </div>
            <Field label="Then every">
              <Select value={gap} onChange={(e) => setGap(Number(e.target.value))}>
                {HOURS_APART.map((h) => (
                  <option key={h} value={h}>
                    {h} hours
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Post to">
              {connected.length ? (
                <div className="flex flex-wrap gap-2">
                  {connected.map((a) => (
                    <Chip key={a.id} selected={chosen.includes(a.id)} onClick={() => toggle(a.id)} icon={<PlatformIcon platform={a.platform} className="size-3.5" />}>
                      {a.name}
                    </Chip>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-ink-muted">
                  <Link to="/aisocialmedia/channels" className="font-medium text-brand-700 hover:underline">Connect a channel</Link> first.
                </p>
              )}
            </Field>
            <p className="text-xs text-ink-subtle">
              Times are in {zoneLabel()}. You can still change each post’s time.
              {direct && ' As a reviewer you can approve them right after on the Approvals page.'}
            </p>
          </Card>

          <div className="min-w-0 space-y-3">
            {batch.loading || !rows ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />)
            ) : rows.length === 0 ? (
              <Card>
                <EmptyState title="This batch has no posts" description="Go back to Skipli Content and run the tool again." />
              </Card>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-ink-muted">
                    {picked.length} of {rows.length} picked.
                  </p>
                  <Button variant="primary" icon={<ClipboardCheck className="size-4" />} onClick={addAll} loading={adding} disabled={!picked.length || !platforms.length}>
                    Send {pluralize(picked.length, 'post')} for approval
                  </Button>
                </div>
                {rows.map((r) => (
                  <ImportCard key={r.id} row={r} platforms={platforms} needsPhoto={needsPhoto} onChange={(patch) => update(r.id, patch)} />
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}

function ImportCard({ row, platforms, needsPhoto, onChange }: { row: Row; platforms: Platform[]; needsPhoto: boolean; onChange: (patch: Partial<Row>) => void }) {
  const past = isPast(row)
  const limit = platforms.length ? Math.min(...platforms.map((p) => PLATFORM_RULES[p].captionLimit)) : 63206
  const over = row.caption.length > limit
  return (
    <Card className={clsx('p-4', (!row.picked || past) && 'opacity-60')}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Checkbox checked={row.picked && !past} disabled={past} onChange={(v) => onChange({ picked: v })} label={row.title || 'Post'} />
        <div className="ml-auto flex items-center gap-2">
          <Input type="date" value={row.date} min={format(now(), 'yyyy-MM-dd')} onChange={(e) => e.target.value && onChange({ date: e.target.value })} className="w-40" aria-label="Day" />
          <Input type="time" value={row.time} onChange={(e) => e.target.value && onChange({ time: e.target.value })} className="w-28" aria-label="Time" />
        </div>
      </div>
      <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 sm:grid-cols-[144px_minmax(0,1fr)] sm:gap-4">
        {row.image ? (
          <figure className="space-y-1">
            <img src={row.image.url} alt={row.image.alt ?? ''} className="aspect-[4/5] w-full rounded-lg border border-line bg-sunken object-cover" loading="lazy" />
            {row.image.credit && <figcaption className="text-[11px] leading-snug text-ink-subtle">{row.image.credit}</figcaption>}
          </figure>
        ) : (
          <div className={clsx('flex aspect-[4/5] w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed p-3 text-center text-xs', needsPhoto ? 'border-danger-600/40 text-danger-600' : 'border-line text-ink-subtle')}>
            <ImageOff className="size-5" aria-hidden="true" />
            {needsPhoto ? 'No photo yet: Instagram and TikTok need one' : 'No photo'}
          </div>
        )}
        <div className="min-w-0">
          <Textarea rows={7} value={row.caption} onChange={(e) => onChange({ caption: e.target.value })} aria-label={`Caption for ${row.title}`} />
          <div className="mt-1.5 flex justify-between text-xs">
            <span className={past ? 'text-danger-600' : 'text-ink-subtle'}>{past ? 'This time has passed. Pick a later one.' : format(parseISO(row.date), 'EEEE, MMM d')}</span>
            <span className={over ? 'text-danger-600' : 'text-ink-subtle'}>
              {row.caption.length}/{limit}
            </span>
          </div>
          {!!row.sources.length && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-subtle">Sources:</span>
              {row.sources.map((s) => (
                <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-xs text-ink-muted hover:border-line-strong hover:text-ink">
                  {s.name}
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}

/** Loads the batch from Skipli Content. The token in the link is the permission, so no cookies are sent. */
function useBatch(run: string | null, token: string | null) {
  const [state, setState] = useState<{ data?: Batch; error?: string; loading: boolean }>({ loading: true })
  useEffect(() => {
    if (!run || !token) return setState({ loading: false, error: 'This link is missing its run or token. Open it again from Skipli Content.' })
    if (!CONTENT_URL) return setState({ loading: false, error: 'Skipli doesn’t know where Skipli Content is yet (VITE_CONTENT_URL isn’t set).' })
    const ctrl = new AbortController()
    fetch(`${CONTENT_URL}/api/content/runs/${encodeURIComponent(run)}/social-batch?token=${encodeURIComponent(token)}`, { signal: ctrl.signal, credentials: 'omit' })
      .then(async (res) => {
        const body = await res.json().catch(() => null)
        if (!res.ok) throw new Error(res.status === 401 ? 'This link has expired. Send the posts from Skipli Content again.' : res.status === 409 ? 'Skipli Content is still working on these posts. Try again in a minute.' : String(body?.error ?? 'Skipli Content didn’t answer. Try again.'))
        setState({ loading: false, data: readBatch(body, run) })
      })
      .catch((e) => !ctrl.signal.aborted && setState({ loading: false, error: e instanceof TypeError ? 'Can’t reach Skipli Content. Check that it’s running and try again.' : errorMessage(e) }))
    return () => ctrl.abort()
  }, [run, token])
  return state
}

/** Takes only what we use from Content's reply, with limits, so a bad reply can't break the page. */
function readBatch(body: any, run: string): Batch {
  const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
  const https = (v: unknown) => (typeof v === 'string' && /^https:\/\/[^\s]+$/.test(v) ? v : null)
  const posts: BatchPost[] = (Array.isArray(body?.posts) ? body.posts : [])
    .slice(0, MAX_POSTS)
    .map((p: any, i: number) => {
      const url = https(p?.image?.url)
      return {
        id: text(p?.id, 40) || `p${i + 1}`,
        title: text(p?.title, 120),
        caption: text(p?.caption, 5000),
        image: url ? { url, alt: text(p.image.alt, 300), credit: text(p.image.credit, 200) } : null,
        sources: (Array.isArray(p?.sources) ? p.sources : [])
          .map((s: any) => ({ name: text(s?.name, 60), url: https(s?.url) }))
          .filter((s: { url: string | null }) => s.url)
          .slice(0, 8),
      }
    })
    .filter((p: BatchPost) => p.caption)
  return { runId: text(body?.runId, 80) || run, kind: text(body?.kind, 20), title: text(body?.title, 120), posts }
}

function nextSlot() {
  const at = startOfHour(addHours(now(), 1))
  return { date: format(at, 'yyyy-MM-dd'), time: format(at, 'HH:mm') }
}

function isPast(r: Pick<Row, 'date' | 'time'>) {
  return fromLocal(r.date, r.time) < new Date()
}

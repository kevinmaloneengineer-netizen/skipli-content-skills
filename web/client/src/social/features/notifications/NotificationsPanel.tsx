import clsx from 'clsx'
import { AlertTriangle, BellOff, CheckCircle2, Clock3, MessageSquareWarning, Sparkles, Unplug } from 'lucide-react'
import type { Notice } from '@/lib/types.ts'
import { STATUS, skillByType } from '@/lib/constants.js'
import { useNotificationActions, useNotifications } from '@social/api/hooks'
import type { AppNotification, NotificationType } from '@social/api/types'
import { EmptyState, Spinner } from '@social/components/ui/Misc'
import { useNavigate } from 'react-router-dom'
import { timeAgo } from '@social/lib/format'

const ICONS: Record<NotificationType, { icon: React.ComponentType<{ className?: string }>; cls: string }> = {
  approval_requested: { icon: Clock3, cls: 'bg-review-50 text-review-600' },
  approved: { icon: CheckCircle2, cls: 'bg-success-50 text-success-600' },
  changes_requested: { icon: MessageSquareWarning, cls: 'bg-warning-50 text-warning-700' },
  publish_failed: { icon: AlertTriangle, cls: 'bg-danger-50 text-danger-600' },
  account_expired: { icon: Unplug, cls: 'bg-warning-50 text-warning-700' },
}

/** A finished Content run's icon, by how it ended. */
const RUN_ICON = (status: string) =>
  status === 'failed' ? { icon: AlertTriangle, cls: 'bg-danger-50 text-danger-600' } : status === 'done' ? { icon: Sparkles, cls: 'bg-success-50 text-success-600' } : { icon: Clock3, cls: 'bg-review-50 text-review-600' }

type Row = { kind: 'post'; n: AppNotification; at: string } | { kind: 'run'; n: Notice; at: string }

/** Post notifications plus, when given, the Content runs that finished (`runs`, read all at once with `onRunsRead`). */
export function NotificationsPanel({ onNavigate, runs = [], onRunsRead }: { onNavigate: () => void; runs?: Notice[]; onRunsRead?: () => void }) {
  const { data, isLoading } = useNotifications()
  const { markRead, markAllRead } = useNotificationActions()
  const navigate = useNavigate()
  const unread = (data?.filter((n) => !n.read).length ?? 0) + runs.filter((n) => !n.read).length
  const rows: Row[] = [...(data ?? []).map((n): Row => ({ kind: 'post', n, at: n.at })), ...runs.map((n): Row => ({ kind: 'run', n, at: n.at }))].sort((a, b) => b.at.localeCompare(a.at))

  const openRun = (n: Notice) => {
    onRunsRead?.()
    onNavigate()
    navigate(`/aisocialmedia/runs/${n.id}`)
  }
  const readAll = () => {
    if (data?.some((n) => !n.read)) markAllRead.mutate()
    onRunsRead?.()
  }

  const go = (n: AppNotification) => {
    if (!n.read) markRead.mutate(n.id)
    onNavigate()
    if (n.postId) navigate(`/aisocialmedia/posts/${n.postId}`)
    else if (n.accountId) navigate('/aisocialmedia/channels')
  }

  return (
    <div>
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <span className="font-semibold">Notifications</span>
        {unread > 0 && (
          <button className="text-[13px] font-medium text-brand-600 hover:text-brand-700" onClick={readAll}>
            Mark all as read
          </button>
        )}
      </div>
      <div className="scrollbar-thin max-h-[420px] overflow-y-auto p-1.5">
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : !rows.length ? (
          <EmptyState icon={<BellOff className="size-5" />} title="You’re all caught up" className="py-8" />
        ) : (
          rows.map((row) => {
            if (row.kind === 'run') {
              const r = row.n
              const { icon: Icon, cls } = RUN_ICON(r.status)
              return (
                <button key={`run-${r.id}`} onClick={() => openRun(r)} className="flex w-full gap-3 rounded-lg p-2.5 text-left hover:bg-sunken">
                  <span className={clsx('flex size-8 shrink-0 items-center justify-center rounded-full', cls)}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block text-[13px] leading-snug', r.read ? 'text-ink-muted' : 'font-medium text-ink')}>{r.title}</span>
                    <span className="mt-0.5 block text-xs text-ink-subtle">
                      {skillByType(r.type)?.short ?? 'Content'} · {STATUS[r.status as keyof typeof STATUS] ?? r.status} · {timeAgo(r.at)}
                    </span>
                  </span>
                  {!r.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
                </button>
              )
            }
            const n = row.n
            const { icon: Icon, cls } = ICONS[n.type]
            return (
              <button key={n.id} onClick={() => go(n)} className="flex w-full gap-3 rounded-lg p-2.5 text-left hover:bg-sunken">
                <span className={clsx('flex size-8 shrink-0 items-center justify-center rounded-full', cls)}>
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={clsx('block text-[13px] leading-snug', n.read ? 'text-ink-muted' : 'font-medium text-ink')}>{n.message}</span>
                  <span className="mt-0.5 block text-xs text-ink-subtle">{timeAgo(n.at)}</span>
                </span>
                {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}

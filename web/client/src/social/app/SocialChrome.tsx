import { Bell } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useAccounts, useInbox, useNotifications, usePosts, useSession, useSettings } from '@social/api/hooks'
import { isReviewer } from '@social/domain/permissions'
import { NotificationsPanel } from '@social/features/notifications/NotificationsPanel'
import { useJobs } from '@/context/JobsContext.tsx'

/** Sidebar counts, keyed by the item's path: posts waiting for me, unanswered comments, channels to reconnect. */
export type SocialCounts = Record<string, number>

function useSocialCounts(): SocialCounts {
  const { data: accounts = [] } = useAccounts()
  const { data: review = [] } = usePosts({ statuses: ['awaiting_approval'] })
  const { data: session } = useSession()
  const { data: settings } = useSettings()
  const { data: inbox = [] } = useInbox()
  const reviewer = session && settings ? isReviewer(session.user, settings) : false
  return {
    '/aisocialmedia/approvals': reviewer ? review.length : review.filter((p) => p.createdBy === session?.user.id).length,
    '/aisocialmedia/inbox': inbox.filter((c) => !c.reply).length,
    '/aisocialmedia/channels': accounts.filter((a) => a.status === 'expired').length,
  }
}

/**
 * Hands Social's sidebar counts to the Shell. Loaded lazily so Social's data layer stays out of the first download.
 */
export default function SocialSideExtras({ onCounts }: { onCounts: (c: SocialCounts) => void }) {
  const counts = useSocialCounts()
  const key = JSON.stringify(counts)
  useEffect(() => onCounts(JSON.parse(key)), [key, onCounts])
  return null
}

/**
 * The app's one bell: post notifications (approvals, failed publishes, channels) and finished Content runs, newest first.
 * The panel is portalled to <body> with a fixed position, so the scrolling sidebar can't clip it.
 * `side="top"`: opens beside the sidebar, bottom-aligned with the bell; `"bottom"`: drops below it (phone top bar).
 */
export function AppBell({ side = 'top' }: { side?: 'top' | 'bottom' }) {
  const { data: notifications = [] } = useNotifications()
  const { notices, markRead } = useJobs()
  const unread = notifications.filter((n) => !n.read).length + notices.filter((n) => !n.read).length
  const [pos, setPos] = useState<CSSProperties | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const close = () => setPos(null)

  const toggle = () => {
    if (pos || !btn.current) return close()
    const r = btn.current.getBoundingClientRect()
    setPos(side === 'top' ? { left: r.right + 8, bottom: Math.max(8, window.innerHeight - r.bottom) } : { top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) })
  }

  useEffect(() => {
    if (!pos) return
    const onDown = (e: PointerEvent) => !panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node) && close()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
    }
  }, [pos])

  return (
    <span className="social-app contents">
      <button ref={btn} type="button" aria-label={unread ? `${unread} new notifications` : 'Notifications'} title="Notifications" aria-expanded={!!pos} onClick={toggle} className="relative grid size-9 shrink-0 place-items-center rounded-lg text-ink-subtle hover:bg-sunken hover:text-ink">
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 flex min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] leading-4 font-semibold text-white">{unread > 9 ? '9+' : unread}</span>
        )}
      </button>
      {pos &&
        createPortal(
          <div ref={panel} role="dialog" aria-label="Notifications" style={pos} className="social-app fixed z-50 w-[380px] max-w-[calc(100vw-1rem)] animate-pop rounded-xl border border-line bg-surface text-sm shadow-pop">
            <NotificationsPanel onNavigate={close} runs={notices} onRunsRead={markRead} />
          </div>,
          document.body,
        )}
    </span>
  )
}

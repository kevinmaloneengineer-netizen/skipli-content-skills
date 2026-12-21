import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import { useSession } from '@social/api/hooks'
import { ConfirmProvider } from '@social/components/ui/Confirm'
import { PageLoader } from '@social/components/ui/Misc'
import { ToastProvider } from '@social/components/ui/Toast'
import { AssistantWidget } from '@social/features/assistant/AssistantWidget'
import { ChatProvider } from '@social/features/assistant/ChatProvider'
import { setHost } from '@social/lib/host'
import { setZone } from '@social/lib/zone'
import { useAuth } from '../../components/AuthGate.tsx'

/**
 * The Skipli Social pages inside Skipli Social Media (one app with Content's tools), replacing Social's AppLayout:
 * Social's base styles and 14px text (`social-app`, see social.css), toasts, confirms, the AI chat and the restaurant
 * time zone. The data is the signed-in account's own restaurant on the server (server/social); in the offline demo
 * (VITE_API_MODE=mock) the account's names are shown in place of the sample restaurant's.
 */
export default function SocialRoot() {
  const { user } = useAuth()
  const qc = useQueryClient()
  setHost({ businessName: user?.restaurant || undefined, ownerName: user?.name || undefined })
  useEffect(() => {
    qc.invalidateQueries({ queryKey: ['session'] })
  }, [user?.restaurant, user?.name, qc])
  const { data: session, error, refetch } = useSession()
  const timeZone = session?.restaurant.timezone
  // The app's sign-in ended (signed out on another tab, account removed): reload, and the login page shows.
  useEffect(() => {
    const out = () => window.location.reload()
    window.addEventListener('skipli:signed-out', out)
    return () => window.removeEventListener('skipli:signed-out', out)
  }, [])
  setZone(timeZone)
  return (
    <ToastProvider>
      <ConfirmProvider>
        <ChatProvider>
          <div className="social-app text-sm">
            {session ? (
              <Outlet key={timeZone} />
            ) : error ? (
              <div className="grid place-items-center gap-3 py-24 text-center text-ink-muted">
                <p>{error instanceof Error ? error.message : 'Couldn’t load your posts.'}</p>
                <button type="button" onClick={() => refetch()} className="rounded-full border border-line-strong bg-surface px-4 py-2 font-medium text-ink hover:bg-sunken">
                  Try again
                </button>
              </div>
            ) : (
              <PageLoader />
            )}
            <AssistantWidget />
          </div>
        </ChatProvider>
      </ConfirmProvider>
    </ToastProvider>
  )
}

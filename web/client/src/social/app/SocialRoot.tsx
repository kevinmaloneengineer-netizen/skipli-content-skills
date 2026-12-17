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
 * Social's base styles and 14px text (`social-app`, see social.css), toasts, confirms, the AI chat, the restaurant
 * time zone, and the signed-in owner and restaurant shown in place of the demo data's. Until Social's server moves in,
 * Social's data is the demo data kept in this browser.
 */
export default function SocialRoot() {
  const { user } = useAuth()
  const qc = useQueryClient()
  setHost({ businessName: user?.restaurant || undefined, ownerName: user?.name || undefined })
  useEffect(() => {
    qc.invalidateQueries({ queryKey: ['session'] })
  }, [user?.restaurant, user?.name, qc])
  const { data: session } = useSession()
  const timeZone = session?.restaurant.timezone
  setZone(timeZone)
  return (
    <ToastProvider>
      <ConfirmProvider>
        <ChatProvider>
          <div className="social-app text-sm">
            {session ? <Outlet key={timeZone} /> : <PageLoader />}
            <AssistantWidget />
          </div>
        </ChatProvider>
      </ConfirmProvider>
    </ToastProvider>
  )
}

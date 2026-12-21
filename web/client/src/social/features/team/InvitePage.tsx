import clsx from 'clsx'
import { CheckCircle2, Copy, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSession, useTeamActions } from '@social/api/hooks'
import type { Role, TeamInvite } from '@social/api/types'
import { Button } from '@social/components/ui/Button'
import { Field, Input } from '@social/components/ui/Field'
import { Card, PageLoader } from '@social/components/ui/Misc'
import { errorMessage, useToast } from '@social/components/ui/Toast'
import { PageHeader } from '@social/components/PageHeader'
import { canManageWorkspace } from '@social/domain/permissions'
import { BRAND } from '@social/lib/brand'
import { ROLE_INFO } from './TeamSection'

const CRUMBS = [
  { label: 'Settings', to: '/aisocialmedia/settings' },
  { label: 'Team', to: '/aisocialmedia/settings/team' },
]

/** Settings → Team → Invite someone: their email and role; they get an email with a link to join. */
export function InvitePage() {
  const { data: session } = useSession()
  const { invite } = useTeamActions()
  const navigate = useNavigate()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Exclude<Role, 'owner'>>('staff')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<{ invite: TeamInvite; link: string | null } | null>(null)

  if (!session) return <PageLoader />
  if (!canManageWorkspace(session.user)) {
    return (
      <>
        <PageHeader crumbs={[...CRUMBS, { label: 'Invite' }]} title="Invite someone" />
        <Card className="mx-auto max-w-xl p-8 text-sm text-ink-muted">Only owners and managers can invite people.</Card>
      </>
    )
  }
  const roles: Exclude<Role, 'owner'>[] = session.user.role === 'owner' ? ['staff', 'manager'] : ['staff']

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address.')
    invite.mutate({ email: email.trim(), role }, { onSuccess: setSent, onError: (err) => setError(errorMessage(err)) })
  }

  if (sent) {
    return (
      <>
        <PageHeader crumbs={[...CRUMBS, { label: 'Invite' }]} title="Invite someone" />
        <Card className="mx-auto max-w-xl p-8">
          <div className="flex items-center gap-2 text-[13px] font-medium text-success-700">
            <CheckCircle2 className="size-4" /> Invited as {ROLE_INFO[sent.invite.role].label.toLowerCase()}
          </div>
          {sent.link ? (
            <>
              <h2 className="mt-2 text-lg font-semibold">Send {sent.invite.email} this link</h2>
              <p className="mb-4 text-[13px] text-ink-muted">Email isn’t set up on this server, so send the link yourself. It works once, for 7 days.</p>
              <div className="flex gap-2">
                <Input readOnly value={sent.link} onFocus={(e) => e.currentTarget.select()} />
                <Button
                  icon={<Copy className="size-4" />}
                  onClick={() => navigator.clipboard.writeText(sent.link!).then(() => toast.success('Link copied'), () => toast.error('Couldn’t copy. Select the link and copy it.'))}
                >
                  Copy
                </Button>
              </div>
            </>
          ) : (
            <>
              <h2 className="mt-2 text-lg font-semibold">We emailed {sent.invite.email}</h2>
              <p className="text-[13px] text-ink-muted">They open the link, pick a password and they’re in. The link works for 7 days. Until then they show under “Waiting to join”.</p>
            </>
          )}
          <div className="mt-8 flex justify-between gap-3 border-t border-line pt-5">
            <Button
              variant="ghost"
              onClick={() => {
                setSent(null)
                setEmail('')
              }}
            >
              Invite someone else
            </Button>
            <Button variant="primary" onClick={() => navigate('/aisocialmedia/settings/team')}>
              Done
            </Button>
          </div>
        </Card>
      </>
    )
  }

  return (
    <>
      <PageHeader crumbs={[...CRUMBS, { label: 'Invite' }]} title="Invite someone" description="They get an email with a link to join your team with their own password." />
      <Card className="mx-auto max-w-xl p-8">
        <form onSubmit={submit} className="space-y-6">
          <Field label="Their email" htmlFor="member-email" error={error}>
            <Input
              id="member-email"
              type="email"
              autoFocus
              autoComplete="off"
              value={email}
              invalid={!!error}
              placeholder="name@example.com"
              onChange={(e) => {
                setEmail(e.target.value)
                setError(null)
              }}
            />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium">What can they do?</legend>
            <div className="space-y-2">
              {roles.map((r) => (
                <label
                  key={r}
                  className={clsx(
                    'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors',
                    role === r ? 'border-brand-600 bg-brand-50/60' : 'border-line hover:border-line-strong',
                  )}
                >
                  <input type="radio" name="role" className="mt-1 accent-brand-600" checked={role === r} onChange={() => setRole(r)} />
                  <span>
                    <span className="block text-sm font-medium">{ROLE_INFO[r].label}</span>
                    <span className="block text-[13px] text-ink-muted">{ROLE_INFO[r].can}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="flex items-start gap-2 rounded-lg bg-canvas px-3.5 py-3 text-xs text-ink-muted">
            <ShieldCheck className="mt-px size-4 shrink-0 text-success-600" />
            They only get into {BRAND.full}. Your Facebook, Instagram, TikTok and Google logins stay with you. The AI tools they run use your credits; they can’t buy credits.
          </p>
          <div className="flex justify-between gap-3">
            <Button variant="ghost" onClick={() => navigate('/aisocialmedia/settings/team')}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="lg" loading={invite.isPending}>
              Send invite
            </Button>
          </div>
        </form>
      </Card>
    </>
  )
}

import { ChevronRight, Clock, LockKeyhole, Mail, UserPlus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useSession, useTeam, useTeamActions } from '@social/api/hooks'
import type { Role, TeamInvite, TeamMember, User } from '@social/api/types'
import { Button } from '@social/components/ui/Button'
import { useConfirm } from '@social/components/ui/Confirm'
import { Avatar, Badge, PageLoader } from '@social/components/ui/Misc'
import { errorMessage, useToast } from '@social/components/ui/Toast'
import { canManageWorkspace } from '@social/domain/permissions'
import { formatDay } from '@social/lib/format'

export const ROLE_INFO: Record<Role, { label: string; can: string }> = {
  owner: { label: 'Owner', can: 'Everything, including credits, billing and managers.' },
  manager: { label: 'Manager', can: 'Create and publish posts, approve posts, connect channels and invite staff.' },
  staff: { label: 'Staff', can: 'Create posts and drafts. Posts go to a reviewer before they go live.' },
}

/** Settings → Team: everyone on the team (each with their own sign-in) and the invites not accepted yet. */
export function TeamSection() {
  const { data: session } = useSession()
  const canManage = session ? canManageWorkspace(session.user) : false
  const { data: team, isLoading } = useTeam(canManage)
  const navigate = useNavigate()

  return (
    <section className="rounded-2xl border border-line bg-surface p-6 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Team</h2>
          <p className="mt-0.5 max-w-xl text-[13px] text-ink-muted">
            Invite people by email. Each person signs in with their own email and password and posts to your connected channels, without ever getting your Facebook,
            Instagram or Google logins. Their AI tools use your credits.
          </p>
        </div>
        {canManage && (
          <Button variant="primary" icon={<UserPlus className="size-4" />} onClick={() => navigate('/aisocialmedia/settings/team/new')}>
            Invite someone
          </Button>
        )}
      </div>

      {!canManage ? (
        <p className="mt-5 flex items-center gap-2 rounded-lg bg-sunken px-3.5 py-2.5 text-[13px] text-ink-muted">
          <LockKeyhole className="size-4" /> Only owners and managers can invite or remove people.
        </p>
      ) : isLoading || !team ? (
        <PageLoader />
      ) : (
        <>
          <ul className="mt-5 divide-y divide-line rounded-xl border border-line">
            {team.members.map((m) => (
              <MemberRow key={m.id} member={m} me={m.id === session?.user.id} canManage={canChange(session?.user, m)} />
            ))}
          </ul>
          {team.invites.length > 0 && (
            <>
              <h3 className="mt-6 mb-2 text-[13px] font-medium text-ink-muted">Waiting to join</h3>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {team.invites.map((i) => (
                  <InviteRow key={i.id} invite={i} canCancel={session?.user.role === 'owner' || i.role === 'staff'} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}

/** Owners can change anyone but themselves; managers can change staff. */
export function canChange(me: User | undefined, u: User) {
  if (!me || u.id === me.id || u.role === 'owner') return false
  return me.role === 'owner' || (me.role === 'manager' && u.role === 'staff')
}

function MemberRow({ member, me, canManage }: { member: TeamMember; me: boolean; canManage: boolean }) {
  const body = (
    <>
      <Avatar name={member.name} hue={member.avatarHue} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">
          {member.name}
          {me && <span className="ml-1.5 text-xs font-normal text-ink-subtle">(you)</span>}
        </div>
        <div className="truncate text-xs text-ink-subtle">{member.email ?? ROLE_INFO[member.role].label}</div>
      </div>
      <Badge>{ROLE_INFO[member.role].label}</Badge>
      {canManage && <ChevronRight className="size-4 text-ink-subtle" />}
    </>
  )
  return (
    <li>
      {canManage ? (
        <Link to={`/aisocialmedia/settings/team/${member.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-canvas">
          {body}
        </Link>
      ) : (
        <div className="flex items-center gap-3 px-4 py-3">{body}</div>
      )}
    </li>
  )
}

function InviteRow({ invite, canCancel }: { invite: TeamInvite; canCancel: boolean }) {
  const { cancelInvite } = useTeamActions()
  const confirm = useConfirm()
  const toast = useToast()
  const cancel = async () => {
    if (!(await confirm({ title: `Cancel the invite to ${invite.email}?`, message: 'The link in their email stops working.', confirmLabel: 'Cancel invite', danger: true }))) return
    cancelInvite.mutate(invite.id, { onSuccess: () => toast.success('Invite canceled'), onError: (e) => toast.error(errorMessage(e)) })
  }
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-ink-subtle">
        <Mail className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{invite.email}</div>
        <div className="flex items-center gap-1 text-xs text-ink-subtle">
          <Clock className="size-3" /> Invited by {invite.invitedBy} · link works until {formatDay(invite.expiresAt)}
        </div>
      </div>
      <Badge>{ROLE_INFO[invite.role].label}</Badge>
      {canCancel && (
        <Button size="sm" variant="ghost" loading={cancelInvite.isPending} onClick={cancel}>
          Cancel
        </Button>
      )}
    </li>
  )
}

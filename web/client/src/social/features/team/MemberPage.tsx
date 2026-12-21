import clsx from 'clsx'
import { UserX } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useSession, useTeam, useTeamActions } from '@social/api/hooks'
import type { Role } from '@social/api/types'
import { Button } from '@social/components/ui/Button'
import { useConfirm } from '@social/components/ui/Confirm'
import { Avatar, Card, PageLoader } from '@social/components/ui/Misc'
import { errorMessage, useToast } from '@social/components/ui/Toast'
import { PageHeader } from '@social/components/PageHeader'
import { canChange, ROLE_INFO } from './TeamSection'

/** Settings → Team → <member>: change their role or remove them from the team. */
export function MemberPage() {
  const { userId } = useParams()
  const { data: session } = useSession()
  const { data: team } = useTeam()
  const { setRole, remove } = useTeamActions()
  const confirm = useConfirm()
  const toast = useToast()
  const navigate = useNavigate()

  if (!session || !team) return <PageLoader />
  const member = team.members.find((u) => u.id === userId)
  const crumbs = [
    { label: 'Settings', to: '/aisocialmedia/settings' },
    { label: 'Team', to: '/aisocialmedia/settings/team' },
    { label: member?.name ?? 'Team member' },
  ]
  if (!member || !canChange(session.user, member)) {
    return (
      <>
        <PageHeader crumbs={crumbs} title={member?.name ?? 'Team member'} />
        <Card className="mx-auto max-w-xl p-8 text-sm text-ink-muted">{member ? 'You can’t change this person’s access.' : 'This person is no longer on the team.'}</Card>
      </>
    )
  }
  const first = member.name.split(' ')[0]
  const roles: Exclude<Role, 'owner'>[] = session.user.role === 'owner' ? ['staff', 'manager'] : ['staff']

  const pick = (role: Exclude<Role, 'owner'>) => {
    if (role === member.role) return
    setRole.mutate({ userId: member.id, role }, { onSuccess: () => toast.success(`${first} is now ${ROLE_INFO[role].label.toLowerCase()}`), onError: (e) => toast.error(errorMessage(e)) })
  }
  const kick = async () => {
    if (!(await confirm({ title: `Remove ${first} from the team?`, message: 'They can’t open this restaurant any more. Their posts and history stay.', confirmLabel: 'Remove', danger: true }))) return
    remove.mutate(member.id, {
      onSuccess: () => {
        toast.success(`${first} was removed`)
        navigate('/aisocialmedia/settings/team')
      },
      onError: (e) => toast.error(errorMessage(e)),
    })
  }

  return (
    <>
      <PageHeader crumbs={crumbs} title={member.name} description={member.email ?? undefined} />
      <Card className="mx-auto max-w-xl p-8">
        <div className="flex items-center gap-3">
          <Avatar name={member.name} hue={member.avatarHue} size="lg" />
          <div className="min-w-0">
            <div className="truncate font-semibold">{member.name}</div>
            <div className="truncate text-[13px] text-ink-muted">{member.email}</div>
          </div>
        </div>

        <fieldset className="mt-6">
          <legend className="mb-1.5 text-[13px] font-medium">Role</legend>
          <div className="space-y-2">
            {roles.map((r) => (
              <label
                key={r}
                className={clsx(
                  'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors',
                  member.role === r ? 'border-brand-600 bg-brand-50/60' : 'border-line hover:border-line-strong',
                )}
              >
                <input type="radio" name="role" className="mt-1 accent-brand-600" checked={member.role === r} disabled={setRole.isPending} onChange={() => pick(r)} />
                <span>
                  <span className="block text-sm font-medium">{ROLE_INFO[r].label}</span>
                  <span className="block text-[13px] text-ink-muted">{ROLE_INFO[r].can}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mt-8 border-t border-line pt-5">
          <Button variant="ghost" icon={<UserX className="size-4" />} className="text-danger-700 hover:text-danger-700" loading={remove.isPending} onClick={kick}>
            Remove from team
          </Button>
        </div>
      </Card>
    </>
  )
}

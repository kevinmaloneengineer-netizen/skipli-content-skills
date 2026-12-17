import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, ClipboardCheck } from 'lucide-react'
import { useCampaigns, usePostActions, usePosts, useSession, useSettings, useUsers } from '@social/api/hooks'
import { Button } from '@social/components/ui/Button'
import { Card, EmptyState, Skeleton, Tabs } from '@social/components/ui/Misc'
import { errorMessage, useToast } from '@social/components/ui/Toast'
import { PostRow } from '@social/components/PostCard'
import { StatusBadge } from '@social/components/StatusBadge'
import { PageHeader } from '@social/components/PageHeader'
import { isReviewer } from '@social/domain/permissions'
import { formatWhen, timeAgo } from '@social/lib/format'

type View = 'awaiting_approval' | 'changes_requested'

export function ApprovalsPage() {
  const [params, setParams] = useSearchParams()
  const view: View = params.get('view') === 'changes_requested' ? 'changes_requested' : 'awaiting_approval'
  const { data: session } = useSession()
  const { data: settings } = useSettings()
  const { data: users = [] } = useUsers()
  const { data: campaigns = [] } = useCampaigns()
  const { data: posts = [], isLoading } = usePosts({ statuses: ['awaiting_approval', 'changes_requested'] })
  const actions = usePostActions()
  const navigate = useNavigate()
  const toast = useToast()
  const reviewer = session && settings ? isReviewer(session.user, settings) : false
  const mine = posts.filter((p) => reviewer || p.createdBy === session?.user.id)
  const count = (v: View) => mine.filter((p) => p.status === v).length
  // Oldest first: whoever has waited longest gets reviewed first.
  const list = mine.filter((p) => p.status === view).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))

  return (
    <>
      <PageHeader
        title="Approvals"
        description={reviewer ? 'Posts your team sent for review. Oldest first.' : 'Posts you sent for review and their feedback.'}
      />
      <Tabs
        value={view}
        onChange={(v) => setParams(v === 'awaiting_approval' ? {} : { view: v })}
        tabs={[
          { value: 'awaiting_approval', label: reviewer ? 'Needs your review' : 'Waiting for review', count: count('awaiting_approval') },
          { value: 'changes_requested', label: 'Changes requested', count: count('changes_requested') },
        ]}
        className="mb-5"
      />
      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardCheck className="size-5" />}
            title={view === 'awaiting_approval' ? 'Nothing to review' : 'No posts need changes'}
            description={
              view === 'awaiting_approval'
                ? 'When staff submit posts, they show up here. You’ll also get a notification.'
                : 'Posts sent back with notes appear here until they’re resubmitted.'
            }
          />
        </Card>
      ) : (
        <div className="space-y-2">
          {list.map((p) => {
            const event = [...p.activity].reverse().find((e) => e.type === (view === 'awaiting_approval' ? 'submitted' : 'changes_requested'))
            return (
              <PostRow
                key={p.id}
                post={p}
                author={users.find((u) => u.id === p.createdBy)}
                campaign={campaigns.find((c) => c.id === p.campaignId)}
                time={p.scheduledAt ? `For ${formatWhen(p.scheduledAt)}` : 'Publish when approved'}
                onOpen={() => navigate(`/aisocialmedia/posts/${p.id}`)}
                trailing={
                  <>
                    <span className="text-xs text-ink-subtle">{event ? `${view === 'awaiting_approval' ? 'Sent' : 'Returned'} ${timeAgo(event.at)}` : ''}</span>
                    {reviewer && view === 'awaiting_approval' ? (
                      <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <Button size="sm" onClick={() => navigate(`/aisocialmedia/posts/${p.id}`)}>
                          Review
                        </Button>
                        <Button
                          size="sm"
                          variant="success"
                          icon={<Check className="size-3.5" />}
                          loading={actions.approve.isPending && actions.approve.variables?.id === p.id}
                          onClick={() =>
                            actions.approve.mutate(
                              { id: p.id },
                              {
                                onSuccess: (r) => toast.success(r.status === 'scheduled' ? 'Approved and scheduled' : r.status === 'published' ? 'Approved and published' : r.status === 'publishing' ? 'Approved and publishing now' : 'Approved, but some channels failed'),
                                onError: (e) => toast.error(errorMessage(e)),
                              },
                            )
                          }
                        >
                          Approve
                        </Button>
                      </div>
                    ) : view === 'changes_requested' && p.createdBy === session?.user.id ? (
                      <div onClick={(e) => e.stopPropagation()}>
                        <Button size="sm" variant="primary" onClick={() => navigate(`/aisocialmedia/posts/${p.id}/edit`)}>
                          Fix and resubmit
                        </Button>
                      </div>
                    ) : (
                      <StatusBadge status={p.status} />
                    )}
                  </>
                }
              />
            )
          })}
        </div>
      )}
    </>
  )
}

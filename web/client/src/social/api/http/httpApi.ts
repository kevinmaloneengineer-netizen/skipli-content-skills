import { ApiError, type SocialApi } from '../client'
import { readAsset } from '../files'
import type { ConnectCandidate } from '../types'

/**
 * SocialApi over the server: every call goes to /api/social/rpc and runs the same app logic
 * on the server against Firestore (see server/social/api.ts). Who you are comes from the app's
 * own sign-in (the session cookie).
 */
export type HttpSocialApi = SocialApi & { rememberCandidates(list: Omit<ConnectCandidate, 'connected'>[]): Promise<void> }

const BASE = `${import.meta.env.BASE_URL}api/social/`
/** Several calls can fail at once when access ends; only the first reason is shown. */
let signedOutShown = false

async function call<T>(path: string, init?: { body?: unknown; method?: 'GET' | 'POST' }): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method: init?.method ?? 'POST',
      headers: init?.body === undefined ? undefined : { 'content-type': 'application/json' },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: 'same-origin',
    })
  } catch {
    throw new ApiError('Can’t reach Skipli. Check your connection and try again.', 'offline')
  }
  const data = await res.json().catch(() => null)
  if (res.status === 413) throw new ApiError('That file is too big to upload. Try a smaller photo or a shorter video.', 'too_large')
  if (!res.ok) {
    const err = new ApiError(data?.error ?? 'Something went wrong. Please try again.', data?.code ?? 'error')
    if (res.status === 401 && !signedOutShown) {
      signedOutShown = true
      window.dispatchEvent(new CustomEvent('skipli:signed-out', { detail: err.message }))
    }
    throw err
  }
  return data as T
}

const rpc =
  (method: string) =>
  (...args: unknown[]) => {
    // JSON turns a missing argument into null; drop trailing ones so defaults (e.g. list(query = {})) still apply.
    while (args.length && args[args.length - 1] === undefined) args.pop()
    return call('rpc', { body: { method, args } })
  }

/** { list: rpc('posts.list'), … } for the given method names. */
function group<K extends string>(ns: string, names: readonly K[]) {
  return Object.fromEntries(names.map((n) => [n, rpc(`${ns}.${n}`)])) as Record<K, (...args: any[]) => Promise<any>>
}

export function createHttpApi(): HttpSocialApi {
  return {
    session: {
      ...group('session', ['get', 'listUsers']),
      switchUser: () => Promise.reject(new ApiError('Switching users is only in the offline demo.', 'forbidden')),
    },
    // The team lives on the app's own accounts (server/social/host.mjs → team routes), not in the rpc core.
    team: {
      list: () => call('team', { method: 'GET' }),
      invite: (input) => call('team/invite', { body: input }),
      cancelInvite: (id) => call(`team/invites/${encodeURIComponent(id)}/cancel`, { body: {} }),
      setRole: (userId, role) => call(`team/members/${encodeURIComponent(userId)}/role`, { body: { role } }),
      remove: (userId) => call(`team/members/${encodeURIComponent(userId)}/remove`, { body: {} }),
    },
    accounts: group('accounts', ['list', 'authorize', 'connect', 'reconnect', 'disconnect']),
    posts: group('posts', ['list', 'get', 'create', 'update', 'remove', 'duplicate', 'approve', 'requestChanges', 'retry', 'setPaused', 'cancel', 'reschedule']),
    campaigns: group('campaigns', ['list', 'create', 'update', 'remove']),
    media: {
      ...group('media', ['list', 'update', 'remove', 'listFolders', 'saveFolder', 'removeFolder', 'listTags']),
      upload: async (file, folderId) => {
        // The server takes up to 25 MB (server/social/data/media.ts); base64 adds a third on the way.
        const asset = await readAsset(file, 18 * 1024 * 1024)
        const { url, ...rest } = asset
        return call('media/upload', { body: { ...rest, dataUrl: url, folderId } })
      },
    },
    templates: group('templates', ['list', 'save', 'setArchived', 'remove', 'listCategories', 'saveCategory', 'removeCategory']),
    comments: group('comments', ['list', 'inbox', 'reply']),
    insights: group('insights', ['account']),
    settings: group('settings', ['get', 'update']),
    notifications: group('notifications', ['list', 'markRead', 'markAllRead']),
    // Replaced by the real AI (LiveAi) in api/index.ts.
    ai: {
      generateCaptions: () => Promise.reject(new ApiError('AI is not set up.', 'ai_error')),
      chat: () => Promise.reject(new ApiError('AI is not set up.', 'ai_error')),
      planWeek: () => Promise.reject(new ApiError('AI is not set up.', 'ai_error')),
      suggestReplies: () => Promise.reject(new ApiError('AI is not set up.', 'ai_error')),
    },
    rememberCandidates: (list) => call('rpc', { body: { method: 'rememberCandidates', args: [list] } }),
  }
}

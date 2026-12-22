/**
 * Every Social route, as plain Request → Response (the host adapter, ./host.mjs, turns Express
 * requests into these). The host has already checked the person is signed in.
 */
import { handleAi } from './ai/http'
import { handleApi } from './api'
import { handleGoogleAuth } from './google/oauth'
import { handleFacebookAuth } from './meta/facebook'
import { env } from './platforms/tokens'
import { handleThreadsAuth } from './threads/threads'
import { handleTikTokAuth } from './tiktok/tiktok'

/** Which platforms have keys on this server (no secrets, just yes/no), so the app knows where real sign-in works. */
function authStatus(): Response {
  const meta = Boolean(env('META_APP_ID', 'FB_APP_ID') && env('META_APP_SECRET', 'FB_APP_SECRET'))
  const body = {
    facebook: meta,
    instagram: meta,
    threads: Boolean(env('THREADS_APP_ID') && env('THREADS_APP_SECRET')),
    tiktok: Boolean(env('TIKTOK_CLIENT_KEY') && env('TIKTOK_CLIENT_SECRET')),
    google: Boolean(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET')),
  }
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}

export async function route(pathname: string, request: Request): Promise<Response> {
  let m: RegExpMatchArray | null
  if ((m = pathname.match(/^\/api\/social\/ai\/([\w-]+)$/))) return handleAi(m[1], request)
  if (pathname === '/api/social/auth/status') return authStatus()
  if ((m = pathname.match(/^\/api\/social\/auth\/threads\/([\w-]+)$/))) return handleThreadsAuth(m[1], request)
  if ((m = pathname.match(/^\/api\/social\/auth\/tiktok\/([\w-]+)$/))) return handleTikTokAuth(m[1], request)
  if ((m = pathname.match(/^\/api\/social\/auth\/google\/([\w-]+)$/))) return handleGoogleAuth(m[1], request)
  if ((m = pathname.match(/^\/api\/social\/auth\/facebook\/([\w-]+)$/))) return handleFacebookAuth(m[1], request)
  if ((m = pathname.match(/^\/api\/social\/(rpc|media\/upload|media\/import)$/))) return handleApi(m[1], request)
  return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'content-type': 'application/json' } })
}

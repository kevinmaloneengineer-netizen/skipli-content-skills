/**
 * Every Social route, as plain Request → Response (the host adapter, ./host.mjs, turns Express
 * requests into these). The host has already checked the person is signed in.
 */
import { handleAi } from './ai/http'
import { handleApi } from './api'
import { handleGoogleAuth } from './google/oauth'
import { handleFacebookAuth } from './meta/facebook'

export async function route(pathname: string, request: Request): Promise<Response> {
  let m: RegExpMatchArray | null
  if ((m = pathname.match(/^\/api\/social\/ai\/([\w-]+)$/))) return handleAi(m[1], request)
  if ((m = pathname.match(/^\/api\/social\/auth\/google\/([\w-]+)$/))) return handleGoogleAuth(m[1], request)
  if ((m = pathname.match(/^\/api\/social\/auth\/facebook\/([\w-]+)$/))) return handleFacebookAuth(m[1], request)
  if ((m = pathname.match(/^\/api\/social\/(rpc|media\/upload|media\/import)$/))) return handleApi(m[1], request)
  return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { 'content-type': 'application/json' } })
}

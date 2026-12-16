import { neon } from '@neondatabase/serverless'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { json, handle } from './api.ts'

interface Env {
  DATABASE_URL: string
  ROOT_EMAIL: string
  NEON_AUTH_URL: string
  AUTH_ISSUER: string
  AUTH_AUDIENCE: string
  AUTH_JWKS_URL: string
}
let cached: { url: string; getKey: JWTVerifyGetKey } | undefined
export async function verify(req: Request, getKey: JWTVerifyGetKey, issuer: string, audience: string) {
  const token = req.headers.get('Authorization')?.match(/^Bearer ([^ ]+)$/)?.[1]
  if (!token) return null
  const { payload } = await jwtVerify(token, getKey, {
    issuer,
    audience,
    requiredClaims: ['sub', 'exp', 'iat'],
    algorithms: ['EdDSA', 'ES256', 'RS256'],
    clockTolerance: 5,
  })
  if (!payload.sub || payload.sub.length > 128 || payload.isAnonymous === true) return null
  return payload.sub
}
export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url)
    if (
      !env.DATABASE_URL ||
      !env.ROOT_EMAIL ||
      !env.NEON_AUTH_URL?.startsWith('https://') ||
      !env.AUTH_JWKS_URL?.startsWith('https://') ||
      !env.AUTH_ISSUER ||
      !env.AUTH_AUDIENCE
    )
      return json({ error: 'El servicio no está configurado. Revisa los secretos de despliegue.' }, 503)
    if (url.pathname === '/api/config' && req.method === 'GET')
      return json({ authUrl: env.NEON_AUTH_URL })
    if (url.pathname !== '/api/rpc') return json({ error: 'Ruta desconocida.' }, 404)
    if (!cached || cached.url !== env.AUTH_JWKS_URL)
      cached = { url: env.AUTH_JWKS_URL, getKey: createRemoteJWKSet(new URL(env.AUTH_JWKS_URL)) }
    const keys = cached.getKey
    return handle(
      req,
      () => verify(req, keys, env.AUTH_ISSUER, env.AUTH_AUDIENCE),
      async (user, cmd) => {
        const sql = neon(env.DATABASE_URL)
        const rows = await sql.query('select portico.command($1, $2, $3::jsonb) as result', [
          user,
          env.ROOT_EMAIL,
          JSON.stringify(cmd),
        ])
        return rows[0].result
      },
    )
  },
}

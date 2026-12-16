import type { Command } from '../worker/schema.ts'
import type { Session, View } from './model.ts'
import type { VanillaBetterAuthClient as Neon } from '@neon/auth'
let auth: Neon | undefined
let demo = false
export class ApiError extends Error {
  code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}
async function read<T>(r: Response): Promise<T> {
  const result = await r.json().catch(() => null)
  if (!result) throw new ApiError('No hay respuesta del servicio. Comprueba tu conexión.')
  if (!r.ok) throw new ApiError(result.error || 'Ocurrió un error.', result.code || String(r.status))
  return result as T
}
export async function configure() {
  const config = await read<{ demo?: boolean; authUrl?: string }>(await fetch('/api/config'))
  if (import.meta.env.DEV && config.demo) {
    demo = true
    return { demo, logged: Boolean(sessionStorage.getItem('demo')) }
  }
  if (!config.authUrl) throw new ApiError('Falta configurar el acceso.')
  const { createAuthClient } = await import('@neon/auth')
  auth = createAuthClient(config.authUrl) as Neon
  const session = await auth.getSession()
  if (session.error) throw new ApiError('No pudimos consultar la sesión.')
  return { demo, logged: Boolean(session.data?.session) }
}
export async function login(role?: 'manager' | 'resident') {
  if (import.meta.env.DEV && demo && role) {
    sessionStorage.setItem('demo', role)
    return
  }
  const result = await auth!.signIn.social({ provider: 'google', callbackURL: location.origin + '/' })
  if (result.error) throw new ApiError('No se pudo conectar con Google.')
}
export async function logout() {
  sessionStorage.removeItem('demo')
  if (auth) {
    const result = await auth.signOut()
    if (result.error) throw new ApiError('No se pudo cerrar la sesión.')
  }
}
export async function api<T>(command: Command): Promise<T> {
  const token =
    import.meta.env.DEV && demo
      ? sessionStorage.getItem('demo')
      : (await auth?.getSession())?.data?.session?.token
  if (!token) throw new ApiError('La sesión caducó. Vuelve a entrar.', '401')
  return read<T>(
    await fetch('/api/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(command),
    }),
  )
}
export const session = () => api<Session>({ op: 'session' })
export const view = (building: string, period: string) => api<View>({ op: 'view', building, period })

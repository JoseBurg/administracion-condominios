import type { Command } from '../worker/schema.ts'
import type { Session, View } from './model.ts'
import type { LoginAction, connect } from './cloud/client.ts'
import { ApiError } from './cloud/errors.ts'
export { ApiError }
export type SignIn = LoginAction | 'manager' | 'resident'
let cloud: Awaited<ReturnType<typeof connect>> | undefined
const preview = import.meta.env.MODE === 'pages'
const demo = preview || (import.meta.env.DEV && import.meta.env.MODE === 'development')
export async function configure() {
  if (demo) return { demo, logged: Boolean(sessionStorage.getItem('portico-demo')) }
  cloud = await (await import('./cloud/client.ts')).connect()
  return { demo: false, logged: cloud.logged }
}
export async function login(method: SignIn, email: string, password: string) {
  if (method === 'manager' || method === 'resident') {
    if (!demo) throw new ApiError('El acceso de prueba no está disponible.')
    sessionStorage.setItem('portico-demo', method)
    return null
  }
  return cloud!.enter(method, email, password)
}
export async function logout() {
  if (demo) sessionStorage.removeItem('portico-demo')
  if (cloud) await cloud.out()
}
export function userId() {
  return cloud?.uid()
}
export const calendarAccess = () => cloud?.calendar
export async function api<T>(command: Command): Promise<T> {
  if (preview)
    return (await import('../dev/pages.ts')).run<T>(sessionStorage.getItem('portico-demo'), command)
  if (!demo) return (await cloud!.bind())<T>(command)
  const r = await fetch('/api/rpc', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + sessionStorage.getItem('portico-demo'),
    },
    body: JSON.stringify(command),
  })
  const result = await r.json().catch(() => null)
  if (!r.ok || !result)
    throw new ApiError(
      result?.error || 'No se pudo completar la operación.',
      result?.code || String(r.status),
    )
  return result as T
}
export const session = () => api<Session>({ op: 'session' })
export const view = (building: string, period: string) => api<View>({ op: 'view', building, period })

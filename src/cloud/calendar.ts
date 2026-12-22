import {
  collection,
  doc,
  getDocFromServer,
  onSnapshot,
  query,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore'
import type { Bill, Building } from '../model.ts'
import { googleCalendar, GoogleError } from './googleEvents.ts'
import { asApiError } from './errors.ts'

type Link = { calendarId: string; active: boolean }
type Home = Pick<Building, 'id' | 'name'>
export type SyncState = {
  status: 'loading' | 'off' | 'paused' | 'auth' | 'busy' | 'ready' | 'problem' | 'missing'
  active: boolean
  message?: string
  at?: string
}
export type CalendarControls = {
  connect: () => Promise<void>
  pause: () => Promise<void>
  retry: () => void
  close: () => void
}
export type Grant = {
  read: () => string | undefined
  request: () => Promise<string>
  forget: () => void
}

const time = () =>
  new Intl.DateTimeFormat('es-DO', {
    timeZone: 'America/Santo_Domingo',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date())
function message(e: unknown) {
  if (e instanceof GoogleError) {
    if (e.status === 403 && e.reason === 'accessNotConfigured')
      return 'Google Calendar aún no está disponible. Inténtalo en unos minutos.'
    if (e.status === 429 || e.reason.includes('Limit'))
      return 'Google ha limitado las solicitudes. Vuelve a intentar en unos minutos.'
    if (e.status === 403) return 'Google no permitió el acceso. Comprueba los permisos del calendario.'
    return 'No se pudo actualizar Google Calendar. Tus cuentas se conservan en Pórtico.'
  }
  return asApiError(e).message
}

// Cada administrador tiene su propio vínculo. Las suscripciones solo usan datos
// confirmados por Firestore para no quitar eventos por una lectura local incompleta.
export function observeCalendar(
  db: Firestore,
  uid: string,
  home: Home,
  grant: Grant,
  emit: (state: SyncState) => void,
  send: typeof fetch = fetch,
): CalendarControls {
  const building = doc(db, 'buildings', home.id)
  const ref = doc(building, 'calendarLinks', uid)
  let link: Link | undefined
  let closed = false
  let status: SyncState['status'] = 'loading'
  let stopBills: (() => void) | undefined
  let stopLink: (() => void) | undefined
  let work = new AbortController()
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let creating: string | undefined
  function report(next: SyncState['status'], extra: Partial<SyncState> = {}) {
    if (closed) return
    status = next
    emit({ status, active: !!link?.active, ...extra })
  }
  function stop() {
    stopBills?.()
    stopBills = undefined
    clearTimeout(retryTimer)
    work.abort()
    work = new AbortController()
  }
  function fail(e: unknown) {
    if (e instanceof GoogleError) {
      if (e.status === 401 || (e.status === 403 && e.reason === 'insufficientPermissions')) {
        grant.forget()
        report('auth', { message: 'Autoriza el acceso al calendario para continuar.' })
        return
      }
      if (e.status === 404 && link?.active) {
        report('missing', { message: 'No se encontró el calendario vinculado. Puedes crear uno nuevo.' })
        return
      }
    }
    report('problem', { message: message(e) })
  }
  function start() {
    stop()
    if (!link?.active) return report(link ? 'paused' : 'off')
    const token = grant.read()
    if (!token) return report('auth')
    const id = link.calendarId
    const { signal } = work
    const calendar = googleCalendar(token, signal, send)
    let running = false,
      pending: Bill[] | undefined,
      attempt = 0
    let fingerprint = ''
    async function sync() {
      if (running || signal.aborted) return
      running = true
      try {
        while (pending && !signal.aborted) {
          const rows: Bill[] = pending
          pending = undefined
          report('busy')
          await calendar.sync(home, id, rows)
          attempt = 0
        }
        if (!signal.aborted) report('ready', { at: time() })
      } catch (e) {
        if (signal.aborted) return
        fail(e)
        if (status === 'problem' && attempt < 3) {
          const delay = [5000, 30000, 120000][attempt++]
          if (!pending) pending = latest
          retryTimer = setTimeout(sync, delay)
        }
      } finally {
        running = false
      }
    }
    let latest: Bill[] = []
    report('busy')
    stopBills = onSnapshot(
      query(collection(building, 'payables'), where('paidOn', '==', null)),
      { includeMetadataChanges: true },
      (snap) => {
        if (signal.aborted || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
        const rows = snap.docs.map((d) => d.data() as Bill)
        const hash = JSON.stringify(rows)
        if (hash === fingerprint) return
        fingerprint = hash
        latest = rows
        pending = rows
        void sync()
      },
      (e) => {
        if (!signal.aborted) {
          stop()
          fail(e)
        }
      },
    )
  }
  function watch() {
    stopLink?.()
    stop()
    report('loading')
    stopLink = onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snap) => {
        if (closed || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return
        link = snap.data() as Link | undefined
        start()
      },
      (e) => {
        stop()
        fail(e)
      },
    )
  }
  async function connect() {
    if (closed || status === 'busy' || status === 'loading') return
    const replace = status === 'missing'
    stop()
    const { signal } = work
    report('busy')
    try {
      const token = grant.read() ?? (await grant.request())
      if (signal.aborted) return
      const remote = (await getDocFromServer(ref)).data() as Link | undefined
      if (signal.aborted) return
      if (remote?.active && (!replace || remote.calendarId !== link?.calendarId)) {
        link = remote
        start()
        return
      }
      if (!remote || replace) creating ??= await googleCalendar(token, signal, send).create(home)
      if (signal.aborted) return
      const calendarId = creating ?? remote!.calendarId
      await setDoc(ref, { calendarId, active: true })
      creating = undefined
    } catch (e) {
      if (!signal.aborted) fail(e)
    }
  }
  async function pause() {
    if (closed || !link?.active) return
    stop()
    report('busy')
    try {
      await setDoc(ref, { calendarId: link.calendarId, active: false })
    } catch (e) {
      fail(e)
    }
  }
  function close() {
    closed = true
    stopLink?.()
    stop()
    globalThis.removeEventListener?.('online', retry)
    globalThis.removeEventListener?.('portico-calendar-authorized', resume)
  }
  function retry() {
    if (!closed) watch()
  }
  function resume() {
    if (!closed && link?.active && status === 'auth') start()
  }
  watch()
  globalThis.addEventListener?.('online', retry)
  globalThis.addEventListener?.('portico-calendar-authorized', resume)
  return { connect, pause, close, retry }
}

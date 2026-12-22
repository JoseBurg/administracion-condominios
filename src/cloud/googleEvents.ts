import { shortDate, today, type Bill, type Building } from '../model.ts'
import { dayOffset } from '../payables.ts'

export const scope = 'https://www.googleapis.com/auth/calendar.app.created'
const service = 'https://www.googleapis.com/calendar/v3/calendars'
const zone = 'America/Santo_Domingo'
type Home = Pick<Building, 'id' | 'name'>
type Item = {
  id: string
  etag?: string
  status?: string
  summary: string
  description: string
  start: { dateTime: string; timeZone: string }
  end: { dateTime: string; timeZone: string }
  visibility: string
  transparency: string
  extendedProperties: { private: { porticoBuilding: string; porticoBill: string; porticoKind: string } }
  reminders: { useDefault: boolean; overrides?: { method: string; minutes: number }[] }
}
type Page = { items?: Item[]; nextPageToken?: string; accessRole?: string }

export class GoogleError extends Error {
  constructor(status: number, reason = '') {
    super('calendar')
    this.status = status
    this.reason = reason
  }
  readonly status: number
  readonly reason: string
}
export function calendarEvents(home: Home, rows: Bill[], date = today()) {
  const events: Item[] = []
  for (const bill of rows) {
    if (bill.paidOn || bill.due < date) continue
    const event = (day: string, prior: boolean, minutes: number[]) => {
      const time = (at: string) => ({ dateTime: day + 'T' + at + ':00-04:00', timeZone: zone })
      const kind = prior ? 'aviso' : 'pago'
      events.push({
        id: 'p' + bill.id.replaceAll('-', '') + (prior ? 'a' : 'd'),
        summary: (prior ? 'Próximo pago · ' : 'Pagar a ') + bill.vendor,
        description: home.name + ' · ' + bill.category + ' · Vencimiento ' + shortDate(bill.due),
        start: time('09:00'),
        end: time('09:15'),
        visibility: 'private',
        transparency: 'transparent',
        extendedProperties: {
          private: { porticoBuilding: home.id, porticoBill: bill.id, porticoKind: kind },
        },
        reminders: {
          useDefault: false,
          overrides: minutes.map((n) => ({ method: 'popup', minutes: n })),
        },
      })
    }
    // Google admite hasta 4 semanas. Los avisos de 29/30 días llevan un evento propio.
    event(bill.due, false, bill.notice > 0 && bill.notice <= 28 ? [bill.notice * 1440, 0] : [0])
    const early = dayOffset(bill.due, -bill.notice)
    if (bill.notice > 28 && early >= date) event(early, true, [0])
  }
  return events
}
function same(a: Item, b: Item) {
  const notices = (x: Item) =>
    x.reminders?.overrides
      ?.map((v) => v.method + '-' + v.minutes)
      .sort()
      .join(',')
  return (
    a.summary === b.summary &&
    a.description === b.description &&
    a.visibility === b.visibility &&
    a.transparency === b.transparency &&
    Date.parse(a.start?.dateTime) === Date.parse(b.start.dateTime) &&
    Date.parse(a.end?.dateTime) === Date.parse(b.end.dateTime) &&
    a.reminders?.useDefault === false &&
    notices(a) === notices(b)
  )
}
const key = (event: Item) =>
  event.extendedProperties.private.porticoBill + '-' + event.extendedProperties.private.porticoKind
export function googleCalendar(token: string, signal: AbortSignal, send: typeof fetch = fetch) {
  async function call<T>(path: string, method = 'GET', payload?: unknown, etag?: string): Promise<T> {
    signal.throwIfAborted()
    const res = await send(service + path, {
      method,
      signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer ' + token,
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
        ...(etag ? { 'If-Match': etag } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
    })
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      throw new GoogleError(res.status, body?.error?.errors?.[0]?.reason)
    }
    return res.status === 204 ? (undefined as T) : await res.json()
  }
  async function create(home: Home) {
    const { id } = await call<{ id: string }>('', 'POST', {
      summary: 'Pórtico · ' + home.name,
      timeZone: zone,
      description: 'Vencimientos de cuentas por pagar',
    })
    if (!/^[a-zA-Z0-9_-]{5,180}@group[.]calendar[.]google[.]com$/.test(id)) throw new GoogleError(400)
    return id
  }
  async function sync(home: Home, id: string, rows: Bill[], date = today()) {
    const path = '/' + encodeURIComponent(id) + '/events'
    const params = new URLSearchParams({
      privateExtendedProperty: 'porticoBuilding=' + home.id,
      maxResults: '2500',
      showDeleted: 'false',
    })
    const wanted = new Map(calendarEvents(home, rows, date).map((x) => [key(x), x]))
    const existing: Item[] = []
    // Leer todas las páginas antes de modificar. Las citas sin las marcas de Pórtico se conservan.
    for (;;) {
      const page = await call<Page>(path + '?' + params)
      if (page.accessRole !== 'owner') throw new GoogleError(403)
      for (const item of page.items ?? []) {
        const meta = item.extendedProperties?.private
        if (
          meta?.porticoBuilding === home.id &&
          meta.porticoBill &&
          ['pago', 'aviso'].includes(meta.porticoKind) &&
          /^p[a-f0-9]{32}[ad]$/.test(item.id) &&
          item.status !== 'cancelled'
        )
          existing.push(item)
      }
      if (!page.nextPageToken) break
      params.set('pageToken', page.nextPageToken)
    }
    async function update(item: Item, desired: Item) {
      if (same(item, desired)) return
      const { id: _, ...fields } = desired
      await call(path + '/' + item.id, 'PATCH', fields, item.etag)
    }
    for (const current of existing) {
      const desired = wanted.get(key(current))
      if (desired) {
        await update(current, desired)
        wanted.delete(key(current))
      } else {
        try {
          await call(path + '/' + current.id, 'DELETE', undefined, current.etag)
        } catch (e) {
          if (!(e instanceof GoogleError && [404, 410].includes(e.status))) throw e
        }
      }
    }
    for (const desired of wanted.values()) {
      try {
        await call(path, 'POST', desired)
      } catch (e) {
        if (!(e instanceof GoogleError && e.status === 409)) throw e
        // Otra pestaña pudo crearla, o Google conserva el ID de un pago anulado.
        const old = await call<Item>(path + '/' + desired.id).catch((e) => {
          if (e instanceof GoogleError && [404, 410].includes(e.status)) return null
          throw e
        })
        if (!old || old.status === 'cancelled') {
          await call(path, 'POST', {
            ...desired,
            id: 'p' + crypto.randomUUID().replaceAll('-', '') + desired.id.slice(-1),
          })
        } else if (
          old.extendedProperties?.private?.porticoBuilding === home.id &&
          key(old) === key(desired)
        ) {
          await update(old, desired)
        } else throw e
      }
    }
  }
  return { create, sync }
}

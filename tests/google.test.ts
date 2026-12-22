import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calendarEvents, googleCalendar } from '../src/cloud/googleEvents.ts'
import type { Bill } from '../src/model.ts'

const home = { id: crypto.randomUUID(), name: 'Condominio del Sol' }
const bill: Bill = {
  id: crypto.randomUUID(),
  category: 'Agua',
  vendor: 'Aguas del Este',
  amount: 915000,
  entryId: null,
  paidOn: null,
  concept: 'Comentario reservado',
  due: '2028-03-30',
  notice: 7,
}
const date = '2028-01-01'
const id = 'idtest@group.calendar.google.com'
test('los eventos usan las 9 de Santo Domingo y excluyen datos de caja, cuentas vencidas y pagadas', () => {
  const events = calendarEvents(
    home,
    [bill, { ...bill, due: '2027-12-31' }, { ...bill, paidOn: date }],
    date,
  )
  assert.equal(events.length, 1)
  const [event] = events
  assert.equal(event.start.dateTime, '2028-03-30T09:00:00-04:00')
  assert.equal(event.start.timeZone, 'America/Santo_Domingo')
  assert.equal(event.visibility, 'private')
  assert.deepEqual(event.reminders.overrides, [
    { method: 'popup', minutes: 10080 },
    { method: 'popup', minutes: 0 },
  ])
  assert.ok(!JSON.stringify(event).includes(bill.concept))
  assert.ok(!JSON.stringify(event).includes(String(bill.amount)))
  assert.match(event.id, /^[0-9a-v]{5,}$/)
  for (let days = 0; days <= 30; days++) {
    const rows = calendarEvents(home, [{ ...bill, notice: days }], date)
    assert.equal(rows.length, days <= 28 ? 1 : 2)
    const expected = Date.parse(event.start.dateTime) - days * 86400000
    assert.ok(
      rows.some((r) =>
        r.reminders.overrides!.some(
          (x) => Date.parse(r.start.dateTime) - x.minutes * 60000 === expected,
        ),
      ),
    )
    for (const item of rows)
      assert.ok(item.reminders.overrides!.every((x) => x.minutes >= 0 && x.minutes <= 40320))
  }
})
test('alta, reintento, cambio de fecha, pago y anulación con ID reservado conservan los eventos ajenos', async () => {
  const rows = new Map<string, ReturnType<typeof calendarEvents>[number]>()
  const canceled = new Set<string>()
  const writes: string[] = []
  const other = {
    ...calendarEvents({ ...home, id: 'other' }, [bill], date)[0],
    id: 'p' + 'a'.repeat(32) + 'd',
  }
  const send: typeof fetch = async (url, opts) => {
    const u = new URL(String(url)),
      headers = new Headers(opts?.headers)
    assert.equal(u.origin, 'https://www.googleapis.com')
    assert.equal(headers.get('Authorization'), 'Bearer fake')
    assert.equal(u.searchParams.has('access_token'), false)
    const method = opts?.method
    if (method !== 'GET') writes.push(method!)
    const body = opts?.body ? JSON.parse(String(opts.body)) : null
    if (u.pathname.endsWith('/calendars')) {
      assert.equal(body.timeZone, 'America/Santo_Domingo')
      return Response.json({ id })
    }
    assert.ok(u.pathname.includes(encodeURIComponent(id)))
    const key = u.pathname.split('/').at(-1)!
    if (method === 'GET') {
      if (key !== 'events') return Response.json({ status: 'cancelled' })
      assert.equal(u.searchParams.get('privateExtendedProperty'), 'porticoBuilding=' + home.id)
      return u.searchParams.has('pageToken')
        ? Response.json({ accessRole: 'owner', items: [...rows.values()] })
        : Response.json({
            accessRole: 'owner',
            items: [other, { id: 'external' }],
            nextPageToken: 'next',
          })
    }
    if (method === 'POST') {
      if (canceled.has(body.id)) return Response.json({}, { status: 409 })
      rows.set(body.id, { ...body, etag: 'v1' })
      return Response.json(body)
    }
    assert.equal(headers.get('If-Match'), 'v1')
    assert.ok(rows.has(key))
    if (method === 'DELETE') {
      rows.delete(key)
      canceled.add(key)
      return new Response(null, { status: 204 })
    }
    rows.set(key, { ...rows.get(key), ...body })
    return Response.json(body)
  }
  const api = googleCalendar('fake', new AbortController().signal, send)
  assert.equal(await api.create(home), id)
  const sync = (rows: Bill[]) => api.sync(home, id, rows, date)
  await sync([bill])
  await sync([bill])
  assert.deepEqual(writes, ['POST', 'POST'])
  await sync([{ ...bill, due: '2028-04-01' }])
  assert.equal(writes.at(-1), 'PATCH')
  await sync([])
  assert.equal(rows.size, 0)
  await sync([bill])
  await sync([bill])
  assert.equal(rows.size, 1)
  await sync([])
  assert.equal(rows.size, 0)
})
test('si Google rechaza la sesión o falta una página no se escriben eventos', async () => {
  let calls = 0
  const api = googleCalendar('fake', new AbortController().signal, async (_, opts) => {
    assert.equal(opts?.method, 'GET')
    if (++calls === 1)
      return Response.json({
        accessRole: 'owner',
        items: calendarEvents(home, [bill], date),
        nextPageToken: 'siguiente',
      })
    return Response.json({ error: {} }, { status: 401 })
  })
  await assert.rejects(api.sync(home, id, [], date), { status: 401 })
  assert.equal(calls, 2)
})

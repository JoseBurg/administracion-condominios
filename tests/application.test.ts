import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { sandbox } from '../dev/database.ts'
import { handle } from '../worker/api.ts'
import { nowMonth, shift, type Entry, type View, type Session } from '../src/model.ts'

let env: Awaited<ReturnType<typeof sandbox>>
const cur = nowMonth(),
  m = shift(cur, -2),
  next = shift(cur, -1)
async function call(user: string, body: object, expected = 200) {
  const response = await handle(
    new Request('https://test.local/api/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    async () => user,
    env.run,
  )
  const data = await response.json()
  assert.equal(response.status, expected, JSON.stringify(data).slice(0, 300))
  return data
}
async function view(user: string, building: string, period = m): Promise<View> {
  return call(user, { op: 'view', building, period })
}
async function create(name: string) {
  return (
    await call('manager', { op: 'create', name, address: '', starts: m, amount: 10000, opening: 134 })
  ).id as string
}
const root = (o: object, s = 200) => call('manager', o, s)
function fee(unit: string, amount = 10000): Entry {
  return {
    id: crypto.randomUUID(),
    date: m + '-12',
    category: 'Cuota',
    amount,
    description: 'nota privada',
    unit,
    period: m,
    fine: null,
  }
}
before(async () => {
  env = await sandbox()
})
after(async () => {
  await env.db.close()
})
test('rol web sin permisos directos ni ejecución de auxiliares', async () => {
  await assert.rejects(env.db.query('select * from portico.entries'), /permission denied/)
  await assert.rejects(env.db.query('select portico.read_period(null,null,null)'), /permission denied/)
})
test('la caja refleja solo el pago y la agenda recuerda el mes de vencimiento al anular', async () => {
  const building = await create('Almena')
  const bill = {
    id: crypto.randomUUID(),
    category: 'Electricidad',
    amount: 85490,
    concept: 'Iluminación',
    vendor: 'Proveedor',
    due: next + '-08',
    notice: 4,
  }
  const insert = { op: 'addBills', building, bills: [bill] }
  await root(insert)
  await root({ ...insert, bills: [{ ...bill, id: crypto.randomUUID(), vendor: 'PROVEEDOR' }] }, 409)
  assert.equal((await view('manager', building)).entries.length, 0)
  await root({ op: 'editBill', building, bill: { ...bill, notice: 1 } })
  const pay = { op: 'payBill', building, target: bill.id, date: m + '-27', amount: bill.amount }
  await root(pay)
  await root(pay, 409)
  const after = await view('manager', building)
  assert.equal(after.payables?.length, 0)
  assert.equal(after.entries[0].billId, bill.id)
  assert.equal(after.groups[0].expense, bill.amount)
  const paid = { op: 'paidBills', building, month: next }
  assert.equal((await root(paid))[0].paidOn, pay.date)
  assert.equal((await root({ ...paid, month: m })).length, 0)
  await root({
    op: 'correct',
    building,
    target: after.entries[0].id,
    reason: 'Error en fecha',
    entry: null,
  })
  assert.equal((await view('manager', building)).payables?.[0].notice, 1)
  await root({ op: 'removeBill', building, target: bill.id })
  assert.equal((await view('manager', building)).payables?.length, 0)
})
test('autenticación y límites entre carteras, unidades y perfiles', async () => {
  await call('', { op: 'session' }, 401)
  await call('unsigned', { op: 'session' }, 401)
  const a = await create('Alameda'),
    b = await create('Bahía')
  for (const [building, label] of [
    [a, 'A'],
    [a, 'B'],
    [b, 'N'],
  ])
    await root({ op: 'unit', building, label, starts: m, amount: null })
  const [u, v] = (await view('manager', a)).units
  const w = (await view('manager', b)).units[0]
  const grant = {
    op: 'grant',
    building: a,
    email: 'dueno@example.test',
    role: 'owner',
    units: [u.id],
    since: m,
  }
  await root({ ...grant, units: [w.id] }, 422)
  await root(grant)
  const s: Session = await call('resident', { op: 'session' })
  assert.equal(s.buildings.length, 1)
  assert.equal(s.buildings[0].role, 'owner')
  await root({ op: 'post', building: a, entries: [fee(u.id), fee(v.id)] })
  const own = await view('resident', a)
  assert.equal(own.entries.length, 1)
  assert.equal(own.dues.length, 1)
  assert.equal(own.units.length, 1)
  assert.equal(own.groups[0].income, 20000)
  assert.equal(own.history.length + own.members.length + own.rates.length, 0)
  assert.ok(!JSON.stringify(own).includes('nota privada'))
  assert.ok(!JSON.stringify(own).includes(v.id))
  await call('resident', { op: 'view', building: b, period: m }, 403)
  await call('resident', { op: 'post', building: a, entries: [fee(u.id)] }, 403)
  await call(
    'resident',
    { op: 'grant', building: a, email: 'dueno@example.test', role: 'admin', units: [], since: m },
    403,
  )
  await root({ op: 'post', building: a, entries: [fee(w.id)] }, 422)
  await root({
    op: 'grant',
    building: b,
    email: 'dueno@example.test',
    role: 'admin',
    units: [],
    since: m,
  })
  await call('resident', { op: 'session' })
  assert.equal((await view('resident', b)).role, 'admin')
  assert.equal((await view('resident', a)).role, 'owner')
  await root({ op: 'revoke', building: a, email: 'dueno@example.test' })
  await call('resident', { op: 'view', building: a, period: m }, 403)
})
test('cuota y mora, crédito de apertura y reversión sin alterar caja', async () => {
  const building = await create('Edificio de apertura')
  await root({ op: 'unit', building, label: 'A', starts: m, amount: null })
  const unit = (await view('manager', building)).units[0].id
  const combined = { ...fee(unit, 10780), category: 'Cuota y mora', fine: 780 }
  await root({ op: 'post', building, entries: [combined] })
  const initial = await view('manager', building)
  assert.deepEqual(
    initial.groups.map((r) => [r.key, r.income]),
    [
      ['Cuota', 10000],
      ['Mora', 780],
    ],
  )
  await root({
    op: 'correct',
    building,
    entry: null,
    target: combined.id,
    reason: 'Incluida en apertura',
    inOpening: true,
  })
  const paid = await view('manager', building)
  assert.equal(paid.entries.length + paid.groups.length, 0)
  assert.equal(paid.dues[0].paid, 10000)
  assert.equal(paid.dues[0].fine, 780)
  assert.equal((await view('manager', building, next)).opening, 134)
  await root({ op: 'removeOpening', building, target: combined.id, reason: 'Corregir crédito' })
  assert.equal((await view('manager', building)).dues[0].paid, 0)
  await root({ op: 'opening', building, unit, amount: 4550 })
  assert.equal((await view('manager', building)).dues[0].paid, 4550)
})
test('abonos, anticipos, reporte anual, tarifas, duplicados y cierre de caja', async () => {
  const building = await create('Cedros')
  await root({ building, op: 'unit', label: '3', starts: m, amount: null })
  const unit = (await view('manager', building)).units[0].id
  const first = { ...fee(unit, 6000), period: next },
    second = { ...fee(unit, 4000), period: next, date: next + '-03' }
  const expense: Entry = { ...fee(unit, -1200), category: 'Gas', unit: null, period: null }
  await root({ op: 'post', building, entries: [first, second, expense] })
  const current = await view('manager', building, next)
  assert.equal(current.opening, 4934)
  assert.equal(current.dues[0].early, 6000)
  assert.equal(current.dues[0].paid, 10000)
  assert.equal(
    (await view('manager', building, m.slice(0, 4))).entries.length,
    m.slice(0, 4) === next.slice(0, 4) ? 3 : 2,
  )
  await root(
    { op: 'post', building, entries: [fee(unit, 2000), { ...first, id: crypto.randomUUID() }] },
    409,
  )
  assert.equal((await view('manager', building)).entries.length, 2)
  await root({
    op: 'correct',
    building,
    target: expense.id,
    reason: 'ajuste de precio',
    entry: { ...expense, id: crypto.randomUUID(), amount: -2500 },
  })
  assert.equal((await view('manager', building, next)).opening, 3634)
  await root({ op: 'correct', building, target: expense.id, reason: 'repetido', entry: null }, 409)
  await root({ op: 'rate', building, unit: null, since: cur, amount: 17500 })
  assert.equal((await view('manager', building, cur)).dues[0].expected, 17500)
  assert.equal((await view('manager', building, next)).dues[0].expected, 10000)
  await root({ op: 'rate', building, unit: null, since: m, amount: 20000 }, 422)
  await root({ op: 'close', building, through: m })
  await root({ op: 'post', building, entries: [fee(unit, 1000)] }, 409)
  await root({ op: 'correct', building, target: first.id, reason: 'no permitido', entry: null }, 409)
  await root({ op: 'correct', building, target: second.id, reason: 'anulación', entry: null })
  assert.equal((await view('manager', building, next)).dues[0].paid, 6000)
})

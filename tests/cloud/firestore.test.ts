import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  initializeTestEnvironment,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  getDocs,
  collection,
  deleteDoc,
  setLogLevel,
  type Firestore,
} from 'firebase/firestore'
import { createStore } from '../../src/cloud/store.ts'
import { observeCalendar, type SyncState } from '../../src/cloud/calendar.ts'
import { setTimeout as delay } from 'node:timers/promises'
import { monthlyBills } from '../../src/payables.ts'
import { nowMonth, shift, today, type View, type Entry, type Session } from '../../src/model.ts'
let env: RulesTestEnvironment
function access(uid: string, email = uid + '@example.test', verified = true) {
  const db = env
    .authenticatedContext(uid, { email, email_verified: verified })
    .firestore() as unknown as Firestore
  const call = createStore(db, { uid, email })
  const session = () => call<Session>({ op: 'session' })
  const view = (building: string, period = nowMonth()) => call<View>({ op: 'view', building, period })
  return { db, call, session, view }
}
const month = nowMonth(),
  prior = shift(month, -1),
  start = shift(month, -3)
const setup = {
  op: 'create',
  name: 'Jardín',
  address: '',
  opening: 24005,
  amount: 200000,
  starts: start,
} as const
const fee = (unit: string, amount = 200000): Entry => ({
  id: crypto.randomUUID(),
  date: today(),
  category: 'Cuota',
  period: month,
  unit,
  amount,
  fine: null,
  description: 'Concepto privado',
})
const denied = (e: unknown) =>
  ['permission-denied', 'P_LOGIN', 'P_ACCESS'].includes((e as { code: string }).code)
before(async () => {
  setLogLevel('error')
  env = await initializeTestEnvironment({
    projectId: 'demo-portico',
    firestore: { host: '127.0.0.1', port: 8087, rules: await readFile('firestore.rules', 'utf8') },
  })
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, 'platformAdmins/manager'), {
      enabled: true,
    })
  })
})
after(async () => {
  await env?.cleanup()
})
test('el calendario es personal por administrador y condominio y solo permite guardar el vínculo', async () => {
  const manager = access('manager'),
    second = access('secondadmin'),
    resident = access('resident2')
  const { id: building } = await manager.call<{ id: string }>(setup)
  const path = 'buildings/' + building + '/calendarLinks/'
  const ref = doc(manager.db, path + 'manager')
  const data = { active: true, calendarId: 'calendario1@group.calendar.google.com' }
  await manager.view(building)
  await manager.call({
    op: 'grant',
    building,
    email: 'secondadmin@example.test',
    role: 'admin',
    units: [],
    since: start,
  })
  await second.session()
  await setDoc(ref, data)
  await updateDoc(ref, { active: false })
  assert.equal((await getDoc(ref)).data()?.active, false)
  await assertFails(getDoc(doc(second.db, path + 'manager')))
  await assertFails(getDocs(collection(manager.db, 'buildings', building, 'calendarLinks')))
  await assertFails(setDoc(doc(resident.db, path + 'resident2'), data))
  await assertFails(updateDoc(ref, { token: 'no' }))
  await assertFails(updateDoc(ref, { calendarId: 'primary' }))
  await setDoc(doc(second.db, path + 'secondadmin'), data)
})
test('el vínculo escucha el alta y pago en Firestore, respeta la pausa y se recupera al reconectar', async () => {
  const a = access('manager')
  const { id } = await a.call<{ id: string }>(setup)
  const bill = {
    id: crypto.randomUUID(),
    vendor: 'Proveedor de prueba',
    concept: 'Recibo',
    category: 'Gas',
    amount: 152910,
    due: today(),
    notice: 4,
  } as const
  const events = new Map<string, unknown>()
  let calendars = 0
  let state: SyncState['status'] = 'loading'
  let key: string | undefined
  const grant = {
    read: () => key,
    request: async () => (key = 'test'),
    forget: () => {
      key = undefined
    },
  }
  const send: typeof fetch = async (url, opts) => {
    if (!key) return Response.json({ error: {} }, { status: 401 })
    const path = new URL(String(url)).pathname
    if (path.endsWith('/calendars')) {
      calendars++
      return Response.json({ id: 'test-calendar@group.calendar.google.com' })
    }
    if (opts?.method === 'POST') {
      const event = JSON.parse(String(opts.body))
      events.set(event.id, event)
      return Response.json(event)
    }
    if (opts?.method === 'DELETE') {
      events.delete(path.split('/').at(-1)!)
      return new Response(null, { status: 204 })
    }
    return Response.json({ accessRole: 'owner', items: [...events.values()] })
  }
  const control = observeCalendar(
    a.db,
    'manager',
    { id, name: setup.name },
    grant,
    (s) => {
      state = s.status
    },
    send,
  )
  async function waitFor(expected: string, count: number) {
    for (let i = 0; i < 150 && (state !== expected || events.size !== count); i++) await delay(40)
    assert.equal(state, expected)
    assert.equal(events.size, count)
  }
  try {
    await waitFor('off', 0)
    await control.connect()
    await waitFor('ready', 0)
    await a.view(id)
    await a.call({ op: 'addBills', building: id, bills: [bill] })
    await waitFor('ready', 1)
    await control.pause()
    await waitFor('paused', 1)
    await a.view(id)
    await a.call({ op: 'payBill', building: id, target: bill.id, amount: bill.amount, date: today() })
    await waitFor('paused', 1)
    await control.connect()
    await waitFor('ready', 0)
    const [entry] = (await a.view(id)).entries
    grant.forget()
    await a.call({ op: 'correct', building: id, target: entry.id, entry: null, reason: 'Anular pago' })
    await waitFor('auth', 0)
    await control.connect()
    await waitFor('ready', 1)
    assert.equal(calendars, 1)
  } finally {
    control.close()
  }
})
test('las cuentas son privadas, auditadas y el pago y su anulación son atómicos', async () => {
  const a = access('manager'),
    owner = access('ownerbills'),
    outsider = access('other')
  const { id: building } = await a.call<{ id: string }>(setup)
  const { id: second } = await a.call<{ id: string }>({ ...setup, name: 'Otro edificio' })
  await a.view(building)
  await a.call({ op: 'unit', building, starts: start, label: '3A', amount: null })
  const [unit] = (await a.view(building)).units
  await a.call({
    op: 'grant',
    building,
    email: 'ownerbills@example.test',
    units: [unit.id],
    role: 'owner',
    since: start,
  })
  await owner.session()
  const bill = {
    id: crypto.randomUUID(),
    vendor: 'Proveedor privado',
    concept: 'Suministro',
    category: 'Agua',
    amount: 12105,
    due: today(),
    notice: 7,
  } as const
  const path = 'buildings/' + building + '/payables/' + bill.id
  const pay = { op: 'payBill', building, target: bill.id, amount: bill.amount, date: today() } as const
  await a.view(building)
  await a.call({ op: 'addBills', building, bills: [bill] })
  const before = await a.view(building)
  await assert.rejects(
    a.call({
      op: 'addBills',
      building,
      bills: [{ ...bill, id: crypto.randomUUID(), vendor: bill.vendor.toUpperCase() }],
    }),
    { code: 'P_BILL_DUP' },
  )
  assert.equal(before.payables?.length, 1)
  assert.equal(before.entries.length, 0)
  assert.equal((await a.view(second)).payables?.length, 0)
  await assert.rejects(a.call({ ...pay, building: second }))
  await assertFails(getDoc(doc(owner.db, path)))
  await assertFails(getDoc(doc(outsider.db, path)))
  await assertFails(getDocs(collection(owner.db, 'buildings', building, 'payables')))
  await assertFails(deleteDoc(doc(owner.db, path)))
  await assertFails(updateDoc(doc(a.db, path), { paidOn: today() }))
  assert.equal((await owner.view(building)).payables, undefined)
  await assert.rejects(owner.call({ op: 'paidBills', building, month }), denied)
  await assert.rejects(owner.call(pay), denied)
  await a.call({ op: 'editBill', building, bill: { ...bill, notice: 2 } })
  await a.view(building)
  await assert.rejects(a.call({ ...pay, date: shift(month, 1) + '-02' }))
  assert.equal((await a.view(building)).payables?.[0].notice, 2)
  const attempts = await Promise.allSettled([a.call(pay), a.call(pay)])
  assert.equal(attempts.filter((t) => t.status === 'fulfilled').length, 1)
  const after = await a.view(building)
  assert.equal(after.payables?.length, 0)
  assert.equal(after.entries.length, 1)
  const [expense] = after.entries
  assert.equal(expense.billId, bill.id)
  assert.equal(expense.amount, -bill.amount)
  assert.equal(after.groups[0].expense, bill.amount)
  assert.equal((await a.call<Entry[]>({ op: 'paidBills', building, month })).length, 1)
  assert.equal(JSON.stringify(await owner.view(building)).includes(bill.vendor), false)
  await assert.rejects(a.call(pay))
  await assert.rejects(a.call({ op: 'removeBill', building, target: bill.id }))
  await a.call({
    op: 'correct',
    building,
    target: expense.id,
    entry: null,
    reason: 'Reversión de prueba',
  })
  const restored = await a.view(building)
  assert.equal(restored.entries.length, 0)
  assert.equal(restored.payables?.[0].paidOn, null)
  await a.call({ op: 'removeBill', building, target: bill.id })
  assert.equal((await a.view(building)).payables?.length, 0)
  await a.call({
    op: 'addBills',
    building,
    bills: monthlyBills({ ...bill, id: crypto.randomUUID() }, 12),
  })
  assert.equal((await a.view(building)).payables?.length, 12)
})
test('la cuenta principal se provisiona fuera del navegador y se exige verificación', async () => {
  const { db, call, session } = access('normal')
  assert.equal((await session()).root, false)
  await assertFails(setDoc(doc(db, 'platformAdmins/normal'), { enabled: true }))
  await assert.rejects(call(setup), denied)
  await assert.rejects(access('manager', 'manager@example.test', false).session(), denied)
  const guest = env.unauthenticatedContext().firestore()
  await assertFails(guest.collection('buildings').get())
})
test('aislamiento de propietarios, edificios, cuentas y datos de caja', async () => {
  const a = access('manager'),
    p = access('resident')
  assert.equal((await a.session()).root, true)
  const { id: building } = await a.call<{ id: string }>(setup)
  const { id: other } = await a.call<{ id: string }>({ ...setup, name: 'Otro edificio' })
  const path = 'buildings/' + building + '/'
  for (const label of ['302', '402']) {
    await a.view(building)
    await a.call({ op: 'unit', building, starts: start, label, amount: null })
  }
  const [u, v] = (await a.view(building)).units
  await a.call({
    op: 'grant',
    building,
    units: [u.id],
    role: 'owner',
    email: 'resident@example.test',
    since: prior,
  })
  const { buildings } = await p.session()
  assert.deepEqual(
    buildings.map((x) => x.id),
    [building],
  )
  assert.equal(buildings[0].role, 'owner')
  await a.view(building)
  const first = fee(u.id),
    second = fee(v.id)
  const expense: Entry = {
    ...fee(v.id, -75000),
    category: 'Nómina',
    unit: null,
    period: null,
    description: 'Datos internos del proveedor',
  }
  await a.call({ op: 'post', building, entries: [first, second, expense], allowDuplicate: false })
  const own = await p.view(building)
  assert.equal(own.entries.length, 1)
  assert.equal(own.entries[0].description, 'Cuota')
  assert.equal(own.dues.length, 1)
  assert.equal(own.dues[0].paid, 200000)
  assert.equal(
    own.groups.reduce((t, x) => t + x.income, 0),
    400000,
  )
  assert.equal(
    own.groups.reduce((t, x) => t + x.expense, 0),
    75000,
  )
  assert.equal(own.history.length + own.members.length + own.rates.length, 0)
  assert.ok(!JSON.stringify(own).includes(v.id))
  await assert.rejects(p.view(other), denied)
  await assert.rejects(p.call({ op: 'post', building, entries: [first], allowDuplicate: false }), denied)
  await assertFails(getDoc(doc(p.db, path + 'books/' + month)))
  await assertFails(getDoc(doc(p.db, path + 'units/' + v.id)))
  await assertFails(getDoc(doc(p.db, path + 'payments/' + second.id)))
  await assertFails(getDocs(collection(p.db, path + 'payments')))
  await assertFails(getDocs(collection(p.db, path + 'history')))
  await assertFails(
    updateDoc(doc(p.db, path + 'porticoMembers/resident@example.test'), { role: 'admin', units: [] }),
  )
  await assertFails(updateDoc(doc(p.db, 'buildings/' + building), { opening: 100 }))
  await assertFails(deleteDoc(doc(p.db, path + 'payments/' + first.id)))
  const rebound = access('intruder', 'resident@example.test')
  assert.equal((await rebound.session()).buildings.length, 0)
  await assert.rejects(rebound.view(building), denied)
  await a.view(building)
  await a.call({ op: 'revoke', building, email: 'resident@example.test' })
  await assert.rejects(p.view(building), denied)
})
test('tarifas, abonos, anticipos, correcciones, cierre y conflicto de revisión', async () => {
  const a = access('manager'),
    other = access('manager')
  const { id: building } = await a.call<{ id: string }>(setup)
  await a.view(building)
  await other.view(building)
  await a.call({ op: 'unit', building, label: '401', starts: start, amount: 10000 })
  await assert.rejects(other.call({ op: 'rename', building, name: 'Cambio', address: '' }), {
    code: 'P_STALE',
  })
  const unit = (await a.view(building)).units[0].id
  await a.call({ op: 'rate', building, unit, since: month, amount: 12000 })
  const advance = { ...fee(unit, 4000), date: prior + '-15' }
  const second = fee(unit, 8000)
  await a.view(building)
  await a.call({ op: 'post', building, entries: [advance, second], allowDuplicate: false })
  const now = await a.view(building)
  assert.equal(now.opening, 28005)
  assert.deepEqual([now.dues[0].paid, now.dues[0].early, now.dues[0].expected], [12000, 4000, 12000])
  assert.equal((await a.view(building, prior)).dues[0].expected, 10000)
  await assert.rejects(
    a.call({ op: 'post', building, entries: [fee(unit, 8000)], allowDuplicate: false }),
    { code: 'P_DUP' },
  )
  await a.view(building)
  await a.call({
    op: 'correct',
    building,
    target: second.id,
    reason: 'Corregir importe',
    entry: fee(unit, 7500),
  })
  const report = await a.view(building, month.slice(0, 4))
  assert.equal(report.history[0].action, 'correct')
  assert.equal(report.dues.find((x) => x.month === month)?.paid, 11500)
  await a.call({ op: 'close', building, through: prior })
  await a.view(building, prior)
  await assert.rejects(
    a.call({ op: 'correct', building, target: advance.id, reason: 'Período cerrado', entry: null }),
    { code: 'P_LOCKED' },
  )
  await assertFails(updateDoc(doc(a.db, 'buildings/' + building + '/books/' + prior), { rows: [] }))
  await assertFails(deleteDoc(doc(a.db, 'buildings/' + building)))
})
test('saldo inicial, desglose de moras, límites por unidad y cierre', async () => {
  const a = access('manager'),
    p = access('cuotas'),
    late = access('posterior')
  const { id: building } = await a.call<{ id: string }>({ ...setup, starts: prior, opening: 510000 })
  for (const label of ['1', '2']) {
    await a.view(building, prior)
    await a.call({ op: 'unit', building, label, starts: prior, amount: null })
  }
  const [u, v] = (await a.view(building, prior)).units
  for (const [email, since] of [
    ['cuotas@example.test', prior],
    ['posterior@example.test', month],
  ]) {
    await a.view(building, prior)
    await a.call({ op: 'grant', building, email, units: [u.id], since, role: 'owner' })
  }
  await p.session()
  await late.session()
  const combined: Entry = {
    ...fee(u.id, 210075),
    date: prior + '-01',
    period: prior,
    category: 'Cuota y mora',
    fine: 10075,
  }
  const other = { ...combined, id: crypto.randomUUID(), unit: v.id, fine: null }
  const single: Entry = { ...fee(v.id, 5000), category: 'Mora', date: prior + '-02', period: prior }
  await a.view(building, prior)
  await a.call({ op: 'post', building, entries: [combined, other, single], allowDuplicate: false })
  const own = await p.view(building, prior)
  assert.deepEqual(Object.fromEntries(own.groups.map((r) => [r.key, r.income])), {
    Cuota: 200000,
    Mora: 15075,
    'Cuota y mora': 210075,
  })
  assert.equal(own.buckets[0].income, 420150)
  const annual = await a.view(building, prior.slice(0, 4))
  assert.equal(annual.groups.find((r) => r.key === 'Mora')?.income, 15075)
  const shiftReceipt = {
    op: 'correct',
    building,
    target: combined.id,
    reason: 'Incluido en la apertura',
    entry: null,
    inOpening: true,
  } as const
  await assert.rejects(p.call(shiftReceipt), denied)
  await assert.rejects(a.call({ ...shiftReceipt, target: other.id }), { code: 'P_PERIOD' })
  await a.call(shiftReceipt)
  const initial = await a.view(building, prior)
  assert.equal(initial.history[0].action, 'moveOpening')
  assert.equal(initial.opening, 510000)
  assert.equal(initial.entries.length, 2)
  assert.equal(initial.groups.find((r) => r.key === 'Mora')?.income, 5000)
  assert.equal(
    initial.groups.some((r) => r.key === 'Cuota'),
    false,
  )
  const paid = await p.view(building, prior)
  assert.equal(paid.entries.length, 0)
  assert.deepEqual([paid.dues[0].paid, paid.dues[0].fine, paid.dues[0].early], [200000, 10075, 200000])
  assert.equal((await a.view(building)).opening, 725075)
  const key = 'buildings/' + building + '/openingCredits/' + combined.id
  await assertFails(getDoc(doc(late.db, key)))
  await assertFails(deleteDoc(doc(p.db, key)))
  await assertFails(
    setDoc(doc(p.db, key + 'x'), { id: combined.id + 'x', amount: 99, unit: u.id, fine: null }),
  )
  const remove = {
    op: 'removeOpening',
    building,
    target: combined.id,
    reason: 'Revertir aplicación',
  } as const
  await a.call(remove)
  const removed = await a.view(building, prior)
  assert.equal(removed.dues[0].paid, 0)
  assert.equal(removed.opening, initial.opening)
  await a.call({ op: 'opening', building, amount: 12300, unit: v.id })
  const applied = await a.view(building, prior)
  assert.equal(applied.dues[1].paid, 12300)
  await assertFails(
    getDoc(
      doc(p.db, 'buildings/' + building + '/openingCredits/' + applied.dues[1].openingCredits![0].id),
    ),
  )
  await a.call({ op: 'close', building, through: prior })
  await a.view(building, prior)
  await assert.rejects(a.call({ op: 'opening', building, unit: u.id, amount: 10000 }), {
    code: 'P_LOCKED',
  })
  await assert.rejects(a.call({ ...remove, target: applied.dues[1].openingCredits![0].id }), {
    code: 'P_LOCKED',
  })
})
test('mora por unidad, estado histórico, privacidad, cobro y ajuste de un mes', async () => {
  const a = access('manager'),
    p = access('ownfine')
  const { id: building } = await a.call<{ id: string }>(setup)
  await a.view(building)
  const terms = { since: start, day: 10, bps: 500 }
  await a.call({ op: 'unit', building, label: 'X', starts: start, amount: null, terms })
  await a.view(building)
  await a.call({ op: 'unit', building, label: 'Y', starts: start, amount: null })
  const [u, v] = (await a.view(building)).units
  await a.call({
    op: 'grant',
    building,
    email: 'ownfine@example.test',
    units: [u.id],
    role: 'owner',
    since: prior,
  })
  await p.session()
  const stmt = { op: 'statement', building, unit: u.id } as const
  const due = async () =>
    (await p.call<import('../../src/model.ts').Due[]>(stmt)).find((d) => d.month === prior)!
  assert.equal((await due()).assessed, 10000)
  assert.equal((await p.call<unknown[]>(stmt)).length, 2)
  await assert.rejects(p.call({ ...stmt, unit: v.id }), denied)
  await a.view(building)
  await a.call({
    op: 'changeUnit',
    building,
    unit: u.id,
    label: u.label,
    ends: null,
    terms: { since: month, day: 25, bps: 200 },
  })
  assert.equal((await due()).assessed, 10000)
  assert.equal((await a.view(building)).dues[0].deadline, month + '-25')
  const first = { ...fee(u.id, 190000), period: prior, date: prior + '-10' }
  const rest = { ...fee(u.id, 10000), period: prior, date: prior + '-11' }
  const mora = { ...fee(u.id, 2500), category: 'Mora', period: prior } as const
  await a.call({ op: 'post', building, entries: [first, rest, mora], allowDuplicate: false })
  const d = await due()
  assert.deepEqual([d.paid, d.assessed, d.fine], [200000, 10000, 2500])
  const edit = {
    op: 'setFine',
    building,
    unit: u.id,
    month: prior,
    amount: 4200,
    reason: 'Ajuste documentado',
  } as const
  await assert.rejects(p.call(edit), denied)
  const before = await a.view(building, prior)
  await a.call(edit)
  assert.equal((await due()).assessed, 4200)
  assert.equal((await p.view(building, prior)).dues[0].assessed, 4200)
  assert.deepEqual((await a.view(building, prior)).groups, before.groups)
  await a.call({ ...edit, unit: v.id })
  await a.view(building)
  await a.call({ ...edit, month: start })
  const path = 'buildings/' + building + '/fineCharges/'
  await assertFails(getDoc(doc(p.db, path + v.id + '_' + prior)))
  await assertFails(getDoc(doc(p.db, path + u.id + '_' + start)))
  await assertFails(updateDoc(doc(p.db, path + u.id + '_' + prior), { amount: 0 }))
  await a.view(building)
  await a.call({ ...edit, amount: null })
  assert.equal((await due()).assessed, 10000)
  await a.view(building)
  await a.call({ op: 'close', building, through: prior })
  await a.view(building)
  await assert.rejects(a.call(edit), { code: 'P_LOCKED' })
  await assert.rejects(
    a.call({
      op: 'changeUnit',
      building,
      unit: u.id,
      label: u.label,
      ends: null,
      terms: { ...terms, since: prior },
    }),
    { code: 'P_PERIOD' },
  )
})
test('lote de 81 movimientos en una transacción', async () => {
  const a = access('manager')
  const { id: building } = await a.call<{ id: string }>(setup)
  await a.view(building)
  await a.call({ op: 'unit', building, label: '101', starts: start, amount: null })
  const unit = (await a.view(building)).units[0].id
  const entries = Array.from({ length: 81 }, (_, i) => fee(unit, 10000 + i))
  await a.call({ op: 'post', building, entries, allowDuplicate: false })
  const info = await a.view(building)
  assert.equal(info.entries.length, 81)
  assert.equal(info.dues[0].paid, 813240)
})
test('la invitación inicial solo se consume por el correo verificado y una única vez', async () => {
  const mail = 'direccion@example.test'
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, 'platformInvites', mail), {
      enabled: true,
    })
  })
  const third = access('another')
  await assertFails(getDoc(doc(third.db, 'platformInvites', mail)))
  await assertFails(setDoc(doc(third.db, 'platformInvites', 'another@example.test'), { enabled: true }))
  await assert.rejects(access('pending', mail, false).session(), denied)
  const selected = access('assigned', mail)
  await assertFails(deleteDoc(doc(selected.db, 'platformInvites', mail)))
  assert.equal((await selected.session()).root, true)
  assert.equal((await selected.session()).root, true)
  assert.equal((await access('reused', mail).session()).root, false)
  await assertFails(updateDoc(doc(selected.db, 'platformAdmins', 'assigned'), { enabled: false }))
})

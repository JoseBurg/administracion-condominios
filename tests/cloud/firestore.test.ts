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
test('la invitación inicial solo se consume por el correo verificado y una única vez',async()=>{
 const mail='direccion@example.test'
 await env.withSecurityRulesDisabled(async ctx=>{
  await setDoc(doc(ctx.firestore() as unknown as Firestore,'platformInvites',mail),{enabled:true})
 })
 const third=access('another')
 await assertFails(getDoc(doc(third.db,'platformInvites',mail)))
 await assertFails(setDoc(doc(third.db,'platformInvites','another@example.test'),{enabled:true}))
 await assert.rejects(access('pending',mail,false).session(),denied)
 const selected=access('assigned',mail)
 await assertFails(deleteDoc(doc(selected.db,'platformInvites',mail)))
 assert.equal((await selected.session()).root,true)
 assert.equal((await selected.session()).root,true)
 assert.equal((await access('reused',mail).session()).root,false)
 await assertFails(updateDoc(doc(selected.db,'platformAdmins','assigned'),{enabled:false}))
})

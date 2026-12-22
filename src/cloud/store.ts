import {
  collection,
  collectionGroup,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  updateDoc,
  type Firestore,
  type Query,
  type DocumentReference,
} from 'firebase/firestore'
import { command, type Command } from '../../worker/schema.ts'
import {
  nowMonth,
  today,
  total,
  type Entry,
  type Bill,
  type FineCharge,
  type OpeningCredit,
  type Session,
  type Log,
} from '../model.ts'
import {
  assemble,
  statement,
  range,
  summarizeMonth,
  projected,
  type Property,
  type Permission,
  type Home,
  type Payment,
  type Summary,
} from './accounting.ts'
import { asApiError } from './errors.ts'

type Identity = { uid: string; email: string }
type Write = Exclude<Command, { op: 'view' | 'session' | 'statement' | 'paidBills' }>
const check = (ok: unknown, code: string) => {
  if (!ok) throw Error(code)
}
const uid = () => crypto.randomUUID()
const size = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length
const list = async <T>(q: Query) => (await getDocsFromServer(q)).docs.map((d) => d.data() as T)
async function fetchOne<T>(ref: DocumentReference) {
  const snap = await getDocFromServer(ref)
  if (!snap.exists()) throw Error('P_ACCESS')
  return snap.data() as T
}
function duplicate(a: Entry, b: Entry) {
  return (
    a.category === b.category &&
    a.amount === b.amount &&
    (a.unit
      ? a.unit === b.unit && a.period === b.period
      : a.date === b.date && a.description.trim().toLowerCase() === b.description.trim().toLowerCase())
  )
}
function checkSize(value: unknown) {
  if (size(value) > 800000) throw Error('P_SIZE')
}
function propertyView(p: Property, m: Permission) {
  const { id, name, address, opening, starts, closed } = p
  return {
    id,
    name,
    address,
    closed,
    opening: m.role === 'admin' ? opening : 0,
    starts: m.since > starts ? m.since : starts,
    role: m.role,
  }
}
// No se aceptan direcciones de correo ni roles como identidad desde formularios.
export function createStore(db: Firestore, identity: Identity) {
  const email = identity.email.trim().toLowerCase(),
    subject = identity.uid
  const root = (id: string) => doc(db, 'buildings', id)
  const member = (id: string, mail = email) => doc(root(id), 'porticoMembers', mail)
  const versions = new Map<string, number>()
  const previous = new Map<string, Entry[]>()
  async function platformAccess() {
    const role = doc(db, 'platformAdmins', subject)
    const grant = await getDocFromServer(role)
    if (grant.exists()) return grant.data()?.enabled === true
    const invite = doc(db, 'platformInvites', email)
    if (!(await getDocFromServer(invite)).data()?.enabled) return false
    return runTransaction(db, async (tx) => {
      const [active, pending] = await Promise.all([tx.get(role), tx.get(invite)])
      if (active.exists()) return active.data()?.enabled === true
      if (!pending.data()?.enabled) return false
      tx.set(role, { enabled: true, activated: serverTimestamp() })
      tx.delete(invite)
      return true
    })
  }
  async function getSession(): Promise<Session> {
    check(email && subject && !email.includes('/'), 'P_LOGIN')
    const [admin, grants] = await Promise.all([
      platformAccess(),
      getDocsFromServer(query(collectionGroup(db, 'porticoMembers'), where('email', '==', email))),
    ])
    const buildings = await Promise.all(
      grants.docs.map(async (snap) => {
        const m = snap.data() as Permission
        if (m.uid && m.uid !== subject) return null
        if (!m.uid) await updateDoc(snap.ref, { uid: subject })
        const p = await fetchOne<Property>(snap.ref.parent.parent!)
        return propertyView(p, m)
      }),
    )
    return {
      email,
      root: admin,
      buildings: buildings.filter((b) => b !== null).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    }
  }
  async function account(id: string, unit: string) {
    const ref = root(id)
    const [b, m] = await Promise.all([fetchOne<Property>(ref), fetchOne<Permission>(member(id))])
    check(m.uid === subject && (m.role === 'admin' || m.units.includes(unit)), 'P_ACCESS')
    const byUnit = (key: string) => query(collection(ref, key), where('unit', '==', unit))
    const admin = m.role === 'admin'
    const [home, payments, credits, charges] = await Promise.all([
      fetchOne<Home>(doc(ref, 'units', unit)),
      list<Payment>(
        admin
          ? byUnit('payments')
          : query(
              collection(ref, 'payments'),
              where('unit', '==', unit),
              where('visibleFrom', '>=', m.since),
            ),
      ),
      m.since === b.starts ? list<OpeningCredit>(byUnit('openingCredits')) : [],
      list<FineCharge>(
        admin
          ? byUnit('fineCharges')
          : query(
              collection(ref, 'fineCharges'),
              where('unit', '==', unit),
              where('month', '>=', m.since),
            ),
      ),
    ])
    const latest = await fetchOne<Property>(ref)
    check(latest.version === b.version, 'P_STALE')
    return statement(b, m, home, payments, credits, charges)
  }
  async function paidBills(id: string, month: string) {
    const m = await fetchOne<Permission>(member(id))
    check(m.uid === subject && m.role === 'admin', 'P_ACCESS')
    const bills = await list<Bill>(
      query(
        collection(root(id), 'payables'),
        where('due', '>=', month + '-01'),
        where('due', '<=', month + '-31'),
      ),
    )
    check((await fetchOne<Property>(root(id))).version === versions.get(id), 'P_STALE')
    return bills.filter((bill) => bill.paidOn)
  }
  async function getView(id: string, period: string) {
    const ref = root(id)
    const [b, m] = await Promise.all([fetchOne<Property>(ref), fetchOne<Permission>(member(id))])
    check(m.uid === subject, 'P_ACCESS')
    const admin = m.role === 'admin'
    const { first, last } = range(b, m, period)
    const between = (name: string, field: string) =>
      query(collection(ref, name), where(field, '>=', first), where(field, '<=', last))
    const credits = collection(ref, 'openingCredits')
    const [payables, homes, books, payments, reports, grants, history, openingCredits, charges] =
      await Promise.all([
        admin ? list<Bill>(query(collection(ref, 'payables'), where('paidOn', '==', null))) : [],
        admin
          ? list<Home>(collection(ref, 'units'))
          : Promise.all(m.units.map((u) => fetchOne<Home>(doc(ref, 'units', u)))),
        admin ? list<{ rows: Entry[] }>(between('books', 'month')) : [],
        admin
          ? list<Payment>(between('payments', 'period'))
          : Promise.all(
              m.units.map((u) =>
                list<Payment>(
                  query(
                    collection(ref, 'payments'),
                    where('unit', '==', u),
                    where('visibleFrom', '>=', m.since),
                  ),
                ),
              ),
            ).then((x) => x.flat()),
        list<Summary>(between('reports', 'month')),
        admin ? list<Permission>(collection(ref, 'porticoMembers')) : [],
        admin
          ? list<Log>(query(collection(ref, 'history'), orderBy('version', 'desc'), limit(100)))
          : [],
        first !== b.starts
          ? []
          : admin
            ? list<OpeningCredit>(credits)
            : Promise.all(
                m.units.map((u) => list<OpeningCredit>(query(credits, where('unit', '==', u)))),
              ).then((x) => x.flat()),
        admin
          ? list<FineCharge>(between('fineCharges', 'month'))
          : Promise.all(
              m.units.map((u) =>
                list<FineCharge>(
                  query(
                    collection(ref, 'fineCharges'),
                    where('unit', '==', u),
                    where('month', '>=', m.since),
                  ),
                ),
              ),
            ).then((a) => a.flat()),
      ])
    const rows = books.flatMap((x) => x.rows)
    const latest = await fetchOne<Property>(ref)
    check(b.version === latest.version, 'P_STALE')
    versions.set(id, b.version)
    previous.set(id, rows)
    const result = assemble(
      b,
      m,
      period,
      homes,
      rows,
      payments,
      reports,
      grants,
      history,
      openingCredits,
      charges,
    )
    if (admin) result.payables = payables
    return result
  }
  async function write(c: Write) {
    const creating = c.op === 'create'
    const id = creating ? uid() : c.building,
      ref = root(id),
      changeId = uid()
    const newUnit = uid()
    // Las consultas de prevalidación se protegen con la revisión que leyó la interfaz.
    const units =
      creating ||
      !['unit', 'changeUnit', 'rate', 'grant', 'correct', 'post', 'opening', 'setFine'].includes(c.op)
        ? []
        : await list<Home>(collection(ref, 'units'))
    const matching = (key: string | null) => units.find((u) => u.id === key)
    const submitted: Entry[] =
      c.op === 'post' ? c.entries : c.op === 'correct' && c.entry ? [c.entry] : []
    const drafts = c.op === 'addBills' ? c.bills : c.op === 'editBill' ? [c.bill] : []
    if (drafts.length) {
      const onDates = await list<Bill>(
        query(
          collection(ref, 'payables'),
          where(
            'due',
            'in',
            drafts.map((d) => d.due),
          ),
        ),
      )
      check(
        !drafts.some((d) =>
          onDates.some(
            (x) =>
              x.id !== d.id &&
              x.due === d.due &&
              x.vendor.toLowerCase() === d.vendor.toLowerCase() &&
              x.concept.toLowerCase() === d.concept.toLowerCase(),
          ),
        ),
        'P_BILL_DUP',
      )
    }
    const original = c.op === 'correct' ? previous.get(id)?.find((e) => e.id === c.target) : undefined
    const erased = original ? [original] : []
    const periods = [...new Set(submitted.flatMap((e) => (e.period ? [e.period] : [])))]
    const related = (
      await Promise.all(
        periods.map((p) => list<Payment>(query(collection(ref, 'payments'), where('period', '==', p)))),
      )
    ).flat()
    if (c.op === 'changeUnit' && c.ends) {
      const existing = await list<Payment>(
        query(collection(ref, 'payments'), where('unit', '==', c.unit)),
      )
      check(!existing.some((r) => r.period! > c.ends!), 'P_PERIOD')
    }
    return runTransaction(db, async (tx) => {
      const time = serverTimestamp()
      const eventRef = doc(ref, 'history', changeId)
      let detail: Record<string, unknown> = { ...c }
      let b: Property
      if (creating) {
        check(c.starts <= nowMonth(), 'P_PERIOD')
        b = {
          id,
          name: c.name,
          address: c.address,
          opening: c.opening,
          starts: c.starts,
          closed: null,
          creator: subject,
          changeId,
          version: 1,
          general: { [c.starts]: c.amount },
          flows: {},
        }
        tx.set(member(id), { uid: subject, email, units: [], role: 'admin', since: c.starts })
      } else {
        const [snap, access] = await Promise.all([tx.get(ref), tx.get(member(id))])
        const m = access.data() as Permission | undefined
        check(snap.exists() && m?.uid === subject && m.role === 'admin', 'P_ACCESS')
        b = snap.data() as Property
        check(b.version === versions.get(id), 'P_STALE')
        b = { ...b, changeId, version: b.version + 1 }
        switch (c.op) {
          case 'rename':
            b.name = c.name
            b.address = c.address
            break
          case 'close':
            check(
              c.through < nowMonth() && c.through >= b.starts && (!b.closed || c.through > b.closed),
              'P_PERIOD',
            )
            b.closed = c.through
            break
          case 'rate': {
            check(
              c.since >= nowMonth() && c.since >= b.starts && (!b.closed || c.since > b.closed),
              'P_RATE',
            )
            if (c.unit) {
              const home = matching(c.unit)
              if (!home || home.starts > c.since || (home.ends && home.ends < c.since))
                throw Error('P_UNIT')
              tx.update(doc(ref, 'units', home.id), { rates: { ...home.rates, [c.since]: c.amount } })
            } else b.general = { ...b.general, [c.since]: c.amount! }
            break
          }
          case 'unit':
          case 'changeUnit': {
            const label = c.label.toUpperCase()
            const home = c.op === 'changeUnit' ? matching(c.unit) : undefined
            const terms = { ...home?.terms }
            if (c.terms) {
              const { since, ...rule } = c.terms
              const start = c.op === 'unit' ? c.starts : home?.starts
              check(
                start &&
                  since >= start &&
                  (!b.closed || since > b.closed) &&
                  (c.op === 'unit' || !c.ends || since <= c.ends),
                'P_PERIOD',
              )
              terms[since] = rule
            }
            check(
              !units.some((u) => u.label === label && (c.op === 'unit' || c.unit !== u.id)),
              'P_LABEL',
            )
            if (c.op === 'unit') {
              check(c.starts >= b.starts && (!b.closed || c.starts > b.closed), 'P_PERIOD')
              tx.set(doc(ref, 'units', newUnit), {
                id: newUnit,
                label,
                starts: c.starts,
                ends: null,
                rates: c.amount ? { [c.starts]: c.amount } : {},
                ...(c.terms ? { terms } : {}),
              })
              detail.unit = newUnit
            } else {
              if (!home) throw Error('P_UNIT')
              check(
                (!c.ends || c.ends >= home.starts) &&
                  (!b.closed ||
                    ((!c.ends || c.ends >= b.closed) && (!home.ends || home.ends >= b.closed))),
                'P_LOCKED',
              )
              tx.update(doc(ref, 'units', home.id), {
                label,
                ends: c.ends,
                ...(c.terms ? { terms } : {}),
              })
            }
            break
          }
          case 'grant':
          case 'revoke': {
            check(c.email !== email && !c.email.includes('/'), 'P_PROTECTED')
            const grant = member(id, c.email),
              old = (await tx.get(grant)).data() as Permission | undefined
            check(old?.uid !== b.creator, 'P_PROTECTED')
            if (c.op === 'revoke') tx.delete(grant)
            else {
              check(
                c.units.every((u) => !!matching(u)),
                'P_UNIT',
              )
              check(c.since <= nowMonth(), 'P_PERIOD')
              tx.set(grant, {
                email: c.email,
                uid: old?.uid ?? null,
                role: c.role,
                units: [...new Set(c.units)],
                since: c.role === 'admin' || c.since < b.starts ? b.starts : c.since,
              })
            }
            break
          }
          case 'setFine': {
            const u = matching(c.unit)
            check(
              u && u.starts <= c.month && (!u.ends || u.ends >= c.month) && c.month <= nowMonth(),
              'P_PERIOD',
            )
            check(!b.closed || c.month > b.closed, 'P_LOCKED')
            const charge = doc(ref, 'fineCharges', c.unit + '_' + c.month)
            const previous = (await tx.get(charge)).data()
            detail.previous = previous?.amount ?? null
            if (c.amount === null) {
              check(previous, 'P_STALE')
              tx.delete(charge)
            } else tx.set(charge, { unit: c.unit, month: c.month, amount: c.amount })
            break
          }
          case 'opening': {
            check(!b.closed, 'P_LOCKED')
            check(matching(c.unit)?.starts === b.starts, 'P_UNIT')
            const credit: OpeningCredit = { id: changeId, unit: c.unit, amount: c.amount, fine: null }
            tx.set(doc(ref, 'openingCredits', credit.id), credit)
            detail.credit = credit
            break
          }
          case 'removeOpening': {
            check(!b.closed, 'P_LOCKED')
            const receipt = doc(ref, 'openingCredits', c.target)
            const saved = await tx.get(receipt)
            check(saved.exists(), 'P_STALE')
            detail.previous = saved.data()
            tx.delete(receipt)
            break
          }
          case 'addBills':
          case 'editBill': {
            const saved = await Promise.all(drafts.map((d) => tx.get(doc(ref, 'payables', d.id))))
            for (const [i, draft] of drafts.entries()) {
              const old = saved[i].data() as Bill | undefined
              check(c.op === 'editBill' ? old?.paidOn === null : !old, 'P_STALE')
              if (old) detail.previous = old
              tx.set(doc(ref, 'payables', draft.id), { ...draft, paidOn: null, entryId: null })
            }
            break
          }
          case 'removeBill': {
            const item = doc(ref, 'payables', c.target)
            const old = (await tx.get(item)).data() as Bill | undefined
            check(old?.paidOn === null, 'P_STALE')
            detail.previous = old
            tx.delete(item)
            break
          }
          case 'payBill':
          case 'correct':
          case 'post': {
            const incoming = [...submitted]
            if (c.op === 'correct' && !original) throw Error('P_STALE')
            // Leer y cobrar la misma cuenta dentro de la transacción del libro.
            let changedBill: Bill | undefined
            if (c.op === 'payBill') {
              const item = (await tx.get(doc(ref, 'payables', c.target))).data() as Bill | undefined
              if (!item || item.paidOn || item.amount !== c.amount) throw Error('P_STALE')
              const movement: Entry = {
                id: changeId,
                billId: item.id,
                unit: null,
                period: null,
                fine: null,
                description: item.vendor + ' · ' + item.concept + ' · ' + item.due,
                amount: -item.amount,
                category: item.category,
                date: c.date,
              }
              incoming.push(movement)
              detail.entry = movement
              detail.book = c.date.slice(0, 7)
              changedBill = { ...item, paidOn: c.date, entryId: changeId }
            } else if (original?.billId) {
              if (incoming.length) throw Error('P_BILL_LINK')
              const bill = (await tx.get(doc(ref, 'payables', original.billId))).data() as
                Bill | undefined
              if (!bill || bill.entryId !== original.id) throw Error('P_STALE')
              detail.book = original.date.slice(0, 7)
              changedBill = { ...bill, paidOn: null, entryId: null }
            }
            const touched = [...new Set([...incoming, ...erased].map((r) => r.date.slice(0, 7)))]
            check(
              touched.length * 2 + incoming.filter((e) => e.unit).length + erased.length + 2 <= 490,
              'P_SIZE',
            )
            const chunks = await Promise.all(
              touched.map(async (k) => {
                if (b.closed && k <= b.closed) throw Error('P_LOCKED')
                const current = await tx.get(doc(ref, 'books', k))
                return [k, (current.data()?.rows ?? []) as Entry[]] as const
              }),
            )
            const books = new Map(chunks)
            if (changedBill) tx.set(doc(ref, 'payables', changedBill.id), changedBill)
            const seen = new Set<string>()
            if (original) {
              const current = books.get(original.date.slice(0, 7))!
              const i = current.findIndex((e) => e.id === original.id)
              if (i === -1) throw Error('P_STALE')
              if (c.op === 'correct' && c.inOpening) {
                check(!b.closed, 'P_LOCKED')
                check(
                  original.date.slice(0, 7) === b.starts &&
                    original.period === b.starts &&
                    !!original.unit &&
                    (original.category === 'Cuota' ||
                      (original.category === 'Cuota y mora' && !!original.fine)),
                  'P_PERIOD',
                )
                const credit: OpeningCredit = {
                  id: original.id,
                  unit: original.unit!,
                  amount: original.amount,
                  fine: original.fine,
                }
                tx.set(doc(ref, 'openingCredits', credit.id), credit)
                detail.credit = credit
              }
              current.splice(i, 1)
              if (original.unit) tx.delete(doc(ref, 'payments', original.id))
              detail.previous = original
            }
            for (const e of incoming) {
              const home = matching(e.unit)
              const items = books.get(e.date.slice(0, 7))!
              check(e.date >= b.starts + '-01' && e.date <= today(), 'P_PERIOD')
              check(
                !seen.has(e.id) && !items.some((a) => a.id === e.id) && e.id !== original?.id,
                'P_STALE',
              )
              if (
                e.unit &&
                (!home ||
                  (home.ends && e.period! > home.ends) ||
                  (e.period! < home.starts && e.period! >= b.starts))
              )
                throw Error('P_UNIT')
              if (c.op !== 'post' || !c.allowDuplicate) {
                if (
                  items.some((a) => duplicate(a, e)) ||
                  related.some(
                    (a) => a.id !== original?.id && duplicate({ ...a, description: '' }, e),
                  ) ||
                  incoming.some((a) => seen.has(a.id) && duplicate(a, e))
                )
                  throw Error('P_DUP')
              }
              seen.add(e.id)
              items.push(e)
              if (e.unit) tx.set(doc(ref, 'payments', e.id), projected(e))
            }
            for (const [month, rows] of books) {
              check(size(rows) <= 800000, 'P_BOOK')
              tx.set(doc(ref, 'books', month), { month, rows })
              tx.set(doc(ref, 'reports', month), summarizeMonth(month, rows))
              b.flows[month] = total(rows, (r) => r.amount)
            }
            break
          }
        }
      }
      checkSize(detail)
      tx.set(ref, b)
      tx.set(eventRef, {
        actor: email,
        uid: subject,
        action: c.op === 'correct' && c.inOpening ? 'moveOpening' : c.op,
        version: b.version,
        at: new Date().toISOString(),
        created: time,
        detail,
      })
      return { id }
    })
  }
  return async <T>(raw: Command): Promise<T> => {
    try {
      const parsed = command.safeParse(raw)
      if (!parsed.success) throw Error('P_INVALID')
      const c = parsed.data
      const result =
        c.op === 'session'
          ? await getSession()
          : c.op === 'view'
            ? await getView(c.building, c.period)
            : c.op === 'paidBills'
              ? await paidBills(c.building, c.month)
              : c.op === 'statement'
                ? await account(c.building, c.unit)
                : await write(c)
      return result as T
    } catch (e) {
      throw asApiError(e)
    }
  }
}

import { assess } from '../arrears.ts'
import {
  type View,
  type Due,
  type FineCharge,
  type Log,
  type Rate,
  type Bucket,
  type Member,
  type Unit,
  type Entry,
  type OpeningCredit,
  rateAt,
  nowMonth,
  today,
  shift,
  total,
} from '../model.ts'
export interface Property {
  id: string
  name: string
  address: string
  starts: string
  opening: number
  closed: string | null
  creator: string
  version: number
  changeId: string
  general: Record<string, number>
  flows: Record<string, number>
}
export type Home = Unit & { rates: Record<string, number | null> }
export type Permission = Omit<Member, 'bound'> & { uid: string | null }
export type Payment = Omit<Entry, 'description'> & { visibleFrom: string }
export type Summary = { month: string; groups: Bucket[]; buckets: Bucket[] }
export function projected(row: Entry): Payment {
  const { description, ...data } = row
  return { ...data, visibleFrom: [row.date.slice(0, 7), row.period!].sort()[0] }
}
function grouped(list: Bucket[]) {
  const totals = new Map<string, Bucket>()
  for (const row of list) {
    const r = totals.get(row.key) ?? { key: row.key, income: 0, expense: 0 }
    r.income += row.income
    r.expense += row.expense
    totals.set(row.key, r)
  }
  return [...totals.values()].sort((a, b) => a.key.localeCompare(b.key))
}
export function summarizeMonth(month: string, rows: Entry[]): Summary {
  const bucket = (key: string, amount: number) => ({
    key,
    income: Math.max(0, amount),
    expense: Math.max(0, -amount),
  })
  // El recibo se registra una sola vez en caja. Solo se reparte en el desglose.
  const groups = grouped(
    rows.flatMap((r) =>
      r.category === 'Cuota y mora' && r.fine && r.fine > 0 && r.fine < r.amount
        ? [bucket('Cuota', r.amount - r.fine), bucket('Mora', r.fine)]
        : [bucket(r.category, r.amount)],
    ),
  )
  return { month, groups, buckets: grouped(rows.map((r) => bucket(r.date, r.amount))) }
}
export function range(b: Property, member: Permission, period: string) {
  const annual = period.length === 4
  const first = [b.starts, member.since, annual ? period + '-01' : period].sort().at(-1)!
  const last = annual ? period + '-12' : period
  if (first > last) throw Error('P_PERIOD')
  const months: string[] = []
  for (let m = first; m <= last; m = shift(m, 1)) months.push(m)
  const until = new Date(Date.parse(shift(last, 1) + '-01T00:00:00Z') - 86400000)
    .toISOString()
    .slice(0, 10)
  return { annual, first, last, months, from: first + '-01', until }
}
export function calculateDues(
  b: Property,
  homes: Home[],
  rates: Rate[],
  months: string[],
  allowed: Payment[],
  openingCredits: OpeningCredit[],
  charges: FineCharge[],
) {
  const paid = new Map<string, Payment[]>()
  for (const e of allowed) {
    const key = e.unit + ':' + e.period
    const items = paid.get(key) ?? []
    items.push(e)
    paid.set(key, items)
  }
  const dues: Due[] = []
  const asOf = today()
  for (const month of months) {
    for (const u of homes) {
      if (month < u.starts || (u.ends && month > u.ends)) continue
      const d: Due = {
        month,
        unit: u.id,
        expected: rateAt(rates, u.id, month),
        paid: 0,
        fine: 0,
        pending: 0,
        early: 0,
        late: 0,
      }
      if (month === b.starts) {
        d.openingCredits = openingCredits.filter((item) => item.unit === u.id)
        for (const credit of d.openingCredits) {
          const fee = credit.amount - (credit.fine ?? 0)
          d.paid += fee
          d.early += fee
          d.fine += credit.fine ?? 0
        }
      }
      const installments: { date: string; value: number }[] = []
      for (const r of paid.get(u.id + ':' + month) ?? []) {
        if (r.category === 'Mora') {
          d.fine += r.amount
          continue
        }
        if (r.category === 'Cuota y mora' && !r.fine) {
          d.pending += r.amount
          continue
        }
        const net = r.amount - (r.fine ?? 0)
        d.fine += r.fine ?? 0
        installments.push({ date: r.date, value: net })
        d.paid += net
        if (r.date.slice(0, 7) < month) d.early += net
        if (r.date.slice(0, 7) > month) d.late += net
      }
      dues.push(assess(d, u, installments, charges, asOf))
    }
  }
  return dues
}
export function statement(
  b: Property,
  m: Permission,
  unit: Home,
  receipts: Payment[],
  credits: OpeningCredit[],
  charges: FineCharge[],
): Due[] {
  const rates: Rate[] = [
    ...Object.entries(b.general).map(([since, amount]) => ({ unit: null, since, amount })),
    ...Object.entries(unit.rates).map(([since, amount]) => ({ unit: unit.id, since, amount })),
  ]
  const first = [b.starts, m.since, unit.starts].sort().at(-1)!,
    last = nowMonth()
  const months: string[] = []
  for (let k = first; k <= last && (!unit.ends || k <= unit.ends); k = shift(k, 1)) months.push(k)
  return calculateDues(b, [unit], rates, months, receipts, credits, charges)
}
export function assemble(
  b: Property,
  m: Permission,
  period: string,
  units: Home[],
  rows: Entry[],
  receipts: Payment[],
  reports: Summary[],
  members: Permission[],
  history: Log[],
  openingCredits: OpeningCredit[] = [],
  charges: FineCharge[] = [],
): View {
  const { annual, months, from, until, first } = range(b, m, period)
  const admin = m.role === 'admin'
  const rates: Rate[] = Object.entries(b.general).map(([since, amount]) => ({
    since,
    amount,
    unit: null,
  }))
  const homes = units
    .filter((u) => admin || m.units.includes(u.id))
    .sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true }))
  for (const u of homes)
    for (const [since, amount] of Object.entries(u.rates)) rates.push({ since, amount, unit: u.id })
  const allowed = receipts.filter(
    (e) => admin || (m.units.includes(e.unit!) && e.visibleFrom >= m.since),
  )
  const dues = calculateDues(
    b,
    homes,
    rates,
    months.filter((month) => !annual || month <= nowMonth()),
    allowed,
    openingCredits,
    charges,
  )
  const entries: Entry[] = admin
    ? rows
    : allowed.map(({ visibleFrom, ...e }) => ({ ...e, description: e.category }))
  const buckets = annual
    ? months
        .filter((k) => k <= nowMonth())
        .map((key) => {
          const r = reports.find((x) => x.month === key)?.groups ?? []
          return { key, income: total(r, (x) => x.income), expense: total(r, (x) => x.expense) }
        })
    : reports.flatMap((x) => x.buckets)
  return {
    from,
    until,
    units: homes.map(({ rates, ...u }) => u),
    dues,
    role: m.role,
    buckets,
    opening:
      b.opening +
      total(
        Object.entries(b.flows).filter(([k]) => k < first),
        (x) => x[1],
      ),
    groups: grouped(reports.flatMap((x) => x.groups)).sort(
      (a, b) => b.income + b.expense - a.income - a.expense,
    ),
    entries: entries
      .filter((r) => r.date >= from && r.date <= until)
      .reverse()
      .sort((a, b) => b.date.localeCompare(a.date)),
    history: admin ? history : [],
    members: admin ? members.map(({ uid, ...a }) => ({ ...a, bound: !!uid })) : [],
    rates: admin ? rates.sort((a, b) => b.since.localeCompare(a.since)) : [],
  }
}

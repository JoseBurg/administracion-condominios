export const income = ['Cuota', 'Mora', 'Cuota y mora', 'Devolución', 'Otros ingresos'] as const
export const expense = [
  'Nómina',
  'Agua',
  'Electricidad',
  'Gas',
  'Combustible',
  'Basura',
  'Mantenimiento',
  'Equipos',
  'Limpieza',
  'Seguridad',
  'Impuestos',
  'Otros gastos',
] as const
export const categories = [...income, ...expense] as const
export type Category = (typeof categories)[number]
export const credit = (k: string) => income.some((x) => x === k)
export const linked = (k: string) => ['Cuota', 'Mora', 'Cuota y mora'].includes(k)
export type Role = 'admin' | 'owner'
export type Building = {
  id: string
  name: string
  address: string
  starts: string
  opening: number
  role: Role
  closed: string | null
}
export type Session = { email: string; root: boolean; buildings: Building[] }
export type Terms = { day: number; bps: number }
export type Unit = {
  id: string
  label: string
  starts: string
  ends: string | null
  terms?: Record<string, Terms>
}
export type FineCharge = { unit: string; month: string; amount: number }
export type Rate = { unit: string | null; since: string; amount: number | null }
export type Member = { email: string; role: Role; units: string[]; since: string; bound: boolean }
export type Entry = {
  id: string
  billId?: string
  date: string
  category: Category
  amount: number
  unit: string | null
  period: string | null
  description: string
  fine: number | null
}
export type OpeningCredit = {
  id: string
  unit: string
  amount: number
  fine: number | null
}
export type Due = {
  unit: string
  month: string
  expected: number
  paid: number
  fine: number
  pending: number
  early: number
  late: number
  openingCredits?: OpeningCredit[]
  deadline?: string
  assessed?: number
  override?: number
}
export const feeLeft = (d: Due) => Math.max(0, d.expected - d.paid)
export const fineLeft = (d: Due) => Math.max(0, (d.assessed ?? 0) - d.fine)
export const remaining = (d: Due) => feeLeft(d) + fineLeft(d)
export type Log = { at: string; actor: string; action: string; detail: Record<string, unknown> }
export type Bucket = { key: string; income: number; expense: number }
export type View = {
  role: Role
  payables?: Bill[]
  opening: number
  units: Unit[]
  entries: Entry[]
  dues: Due[]
  buckets: Bucket[]
  groups: Bucket[]
  rates: Rate[]
  members: Member[]
  history: Log[]
  from: string
  until: string
}
export const months =
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ')
export type BillDraft = {
  id: string
  vendor: string
  concept: string
  category: (typeof expense)[number]
  amount: number
  due: string
  notice: number
}
export type Bill = BillDraft & { paidOn: string | null; entryId: string | null }
export const pad = (n: number) => String(n).padStart(2, '0')
export const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const monthName = (s: string) => months[+s.slice(5, 7) - 1]
export const periodName = (s: string) => (s.length === 4 ? s : title(monthName(s)) + ' ' + s.slice(0, 4))
export const shortDate = (s: string) =>
  Number(s.slice(-2)) + ' ' + monthName(s).slice(0, 3) + ' ' + s.slice(0, 4)
export function today() {
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santo_Domingo' }).format(
    new Date(),
  )
  return local
}
export const nowMonth = () => today().slice(0, 7)
export function shift(s: string, n: number) {
  const d = new Date(s + '-01T00:00:00Z')
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 7)
}
const decimal = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const num = (c: number) => (c < 0 ? '−' : '') + decimal.format(Math.abs(c) / 100)
export const money = (c: number) => (c < 0 ? '−' : '') + 'RD$ ' + num(Math.abs(c))
export const inputMoney = (c: number) => (c / 100).toFixed(2)
export function cents(s: string) {
  const str = s
    .trim()
    .replace(/^RD\$|^\$/i, '')
    .trim()
  if (!/^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(str)) return NaN
  return Math.round(Number(str.replaceAll(',', '')) * 100)
}
export const total = <T>(items: T[], fn: (row: T) => number) => items.reduce((s, r) => s + fn(r), 0)
export function summarize(v: View) {
  const incoming = total(v.groups, (x) => x.income),
    outgoing = total(v.groups, (x) => x.expense)
  return { incoming, outgoing, net: incoming - outgoing, closing: v.opening + incoming - outgoing }
}
export function rateAt(rates: Rate[], unit: string | null, month: string) {
  const newest = (key: string | null) =>
    rates
      .filter((r) => r.unit === key && r.since <= month)
      .sort((a, b) => b.since.localeCompare(a.since))[0]?.amount
  return newest(unit) ?? newest(null) ?? 0
}
export const status = (d: Due) =>
  d.pending
    ? 'Sin desglose'
    : fineLeft(d) > 0 && !feeLeft(d)
      ? 'Mora pendiente'
      : feeLeft(d) > 0 && d.deadline && d.deadline < today()
        ? 'Vencida'
        : d.paid > d.expected
          ? 'Excedente'
          : d.paid === d.expected
            ? 'Pagada'
            : d.paid
              ? 'Parcial'
              : 'Sin pago'
export function suggest(text: string) {
  const tx = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  const hints: [RegExp, Category][] = [
    [/cuota.*mora|mora.*cuota/, 'Cuota y mora'],
    [/cuota/, 'Cuota'],
    [/\bmora\b/, 'Mora'],
    [/devolu|reembolso/, 'Devolución'],
    [/quincena|festivo|sueldo|salario|nomina/, 'Nómina'],
    [/caasd|cassd|agua/, 'Agua'],
    [/edeeste|electricidad|\bluz\b/, 'Electricidad'],
    [/gasoil|diesel|combustible/, 'Combustible'],
    [/tropigas|\bgas\b/, 'Gas'],
    [/\badn\b|basura/, 'Basura'],
    [/impuesto|comision/, 'Impuestos'],
    [/camara|vigilancia/, 'Seguridad'],
    [/cableado|reparacion|mantenimiento|ascensor/, 'Mantenimiento'],
    [/abanico|equipo/, 'Equipos'],
    [/limpieza|detergente/, 'Limpieza'],
  ]
  return hints.find(([pattern]) => pattern.test(tx))?.[1]
}

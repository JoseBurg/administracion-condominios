import {
  type Unit,
  type Due,
  type Terms,
  type FineCharge,
  feeLeft,
  fineLeft,
  remaining,
  today,
  money,
  total,
  periodName,
  shortDate,
  pad,
} from './model.ts'

export function termsAt(u: Unit, month: string) {
  const start = Object.keys(u.terms ?? {})
    .filter((s) => s <= month)
    .sort()
    .at(-1)
  return start ? u.terms![start] : undefined
}
export function dueDate(month: string, day: number) {
  const [y, m] = month.split('-').map(Number)
  return month + '-' + pad(Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate()))
}
export function schedule(
  terms: Terms,
  month: string,
  expected: number,
  paid: { date: string; value: number }[],
  asOf: string,
) {
  const limit = dueDate(month, terms.day)
  if (asOf <= limit) return 0
  const onTime = total(paid, (r) => (r.date <= limit ? r.value : 0))
  return onTime >= expected ? 0 : Math.round((expected * terms.bps) / 10000)
}
export function assess(
  d: Due,
  u: Unit,
  paid: { date: string; value: number }[],
  charges: FineCharge[],
  asOf = today(),
): Due {
  const rule = termsAt(u, d.month)
  const manual = charges.find((c) => c.unit === d.unit && c.month === d.month)
  if (rule) d.deadline = dueDate(d.month, rule.day)
  if (manual) d.override = manual.amount
  if (d.pending) return d
  const prior = total(d.openingCredits ?? [], (c) => c.amount - (c.fine ?? 0))
  d.assessed =
    manual?.amount ??
    (rule
      ? schedule(rule, d.month, d.expected, [...paid, { date: d.month + '-01', value: prior }], asOf)
      : 0)
  return d
}
export function outstanding(dues: Due[], unit: string, cutoff = today()) {
  return dues
    .filter((d) => d.unit === unit && d.month <= cutoff.slice(0, 7) && (d.pending || remaining(d) > 0))
    .sort((a, b) => a.month.localeCompare(b.month))
}
export function reminder(name: string, u: Unit, dues: Due[], cutoff = today()) {
  const items = outstanding(dues, u.id, cutoff)
  if (!items.length || items.some((d) => d.pending)) return ''
  const text = items.map((d) => {
    const values = [
      feeLeft(d) ? 'cuota ' + money(feeLeft(d)) : '',
      fineLeft(d) ? 'mora ' + money(fineLeft(d)) : '',
    ].filter(Boolean)
    const date =
      d.deadline && feeLeft(d)
        ? ' · ' + (d.deadline < cutoff ? 'venció el ' : 'vence el ') + shortDate(d.deadline)
        : ''
    return '• ' + periodName(d.month) + ' · ' + values.join(' + ') + date
  })
  return [
    name + ' · Apartamento ' + u.label,
    '',
    'Le compartimos el detalle de su cuenta al ' + shortDate(cutoff) + '.',
    '',
    ...text,
    '',
    'Total pendiente · ' + money(total(items, remaining)),
    '',
    'Si ya realizó el pago, le agradeceremos compartir el comprobante para verificarlo.',
    'Gracias,',
    'Administración',
  ].join('\n')
}

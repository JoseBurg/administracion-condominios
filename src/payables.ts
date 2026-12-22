import { pad, shift, today, type Bill, type BillDraft } from './model.ts'

export function dayOffset(day: string, offset: number) {
  const d = new Date(day + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

export const monthDays = (month: string) => +dayOffset(shift(month, 1) + '-01', -1).slice(-2)

export function monthlyBills(draft: BillDraft, count: number): BillDraft[] {
  // Cada fecha parte del día original, incluso después de febrero.
  return Array.from({ length: count }, (_, n) => {
    if (!n) return draft
    const month = shift(draft.due.slice(0, 7), n)
    return {
      ...draft,
      id: crypto.randomUUID(),
      due: month + '-' + pad(Math.min(+draft.due.slice(-2), monthDays(month))),
    }
  })
}
export const billLabels = {
  late: 'Vencida',
  now: 'Vence hoy',
  soon: 'Por vencer',
  later: 'Programada',
  paid: 'Pagada',
}
export function billState(bill: Bill, date = today()): keyof typeof billLabels {
  if (bill.paidOn) return 'paid'
  if (bill.due < date) return 'late'
  if (bill.due === date) return 'now'
  return dayOffset(bill.due, -bill.notice) <= date ? 'soon' : 'later'
}
export const byDue = (a: Bill, b: Bill) =>
  a.due.localeCompare(b.due) || a.vendor.localeCompare(b.vendor, 'es')

// Escapar datos de usuario y plegar líneas por octetos para iCalendar.
const escape = (value: string) =>
  value
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[,;]/g, '\\$&')
function fold(line: string) {
  const encoder = new TextEncoder()
  let out = '',
    length = 0
  for (const c of line) {
    const n = encoder.encode(c).length
    if (length + n > 75) {
      out += '\r\n '
      length = 1
    }
    out += c
    length += n
  }
  return out
}
export function calendarFile(building: string, bills: Bill[], date = today()) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Portico//Vencimientos//ES',
    'CALSCALE:GREGORIAN',
  ]
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  for (const bill of bills) {
    if (bill.paidOn || bill.due < date) continue
    const due = bill.due.replaceAll('-', '')
    const summary = escape('Pagar a ' + bill.vendor + ' · ' + bill.concept)
    // Las 09:00 en Santo Domingo son las 13:00 UTC.
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + bill.id + '@portico.local',
      'DTSTAMP:' + stamp,
      'DTSTART:' + due + 'T130000Z',
      'DTEND:' + due + 'T131500Z',
      'TRANSP:TRANSPARENT',
      'SUMMARY:' + summary,
      'DESCRIPTION:' + escape(building),
      'CLASS:PRIVATE',
    )
    for (const days of new Set([bill.notice, 0])) {
      if (dayOffset(bill.due, -days) < date) continue
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:' + (days ? '-P' + days + 'D' : 'PT0S'),
        'DESCRIPTION:' + summary,
        'END:VALARM',
      )
    }
    lines.push('END:VEVENT')
  }
  return lines.concat('END:VCALENDAR', '').map(fold).join('\r\n')
}

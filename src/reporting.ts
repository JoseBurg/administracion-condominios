import { feeLeft, fineLeft, nowMonth, num, type View } from './model.ts'

// El libro y el reporte usan el mismo orden, incluso con varios asientos el mismo día.
export function ledgerRows(v: View) {
  let balance = v.opening + v.buckets.reduce((a, b) => a + b.income - b.expense, 0)
  return v.entries.map((e) => {
    const row = { ...e, balance }
    balance -= e.amount
    return row
  })
}

export type GroupRow = { apartment: string; fee: number; fine: number }
export type GroupReport = { rows: GroupRow[]; hasFines: boolean; excluded: string[] }
// Ninguna exportación para grupos recibe el libro, los propietarios ni los comentarios.
export function groupReport(
  v: Pick<View, 'units' | 'dues' | 'role'>,
  through = nowMonth(),
): GroupReport {
  if (v.role !== 'admin') throw Error('Acceso reservado a la administración.')
  const totals = new Map<string, GroupRow>()
  const review = new Set<string>()
  const labels = new Map(v.units.map((u) => [u.id, u.label]))
  for (const d of v.dues) {
    const apartment = labels.get(d.unit)
    if (!apartment || d.month > through) continue
    if (d.pending) {
      review.add(d.unit)
      continue
    }
    const fee = feeLeft(d),
      fine = fineLeft(d)
    if (!fee && !fine) continue
    const row = totals.get(d.unit) ?? { apartment, fee: 0, fine: 0 }
    row.fee += fee
    row.fine += fine
    totals.set(d.unit, row)
  }
  for (const id of review) totals.delete(id)
  const rows = [...totals.values()].sort((a, b) =>
    a.apartment.localeCompare(b.apartment, 'es', { numeric: true }),
  )
  return {
    rows,
    hasFines: rows.some((row) => row.fine > 0),
    excluded: [...review].map((id) => labels.get(id)!),
  }
}

export function groupTable({ rows, hasFines }: Pick<GroupReport, 'rows' | 'hasFines'>, csv = false) {
  function value(n: number) {
    return n ? (csv ? n / 100 : num(n)) : ''
  }
  return [
    ['Apartamento', 'Cuota pendiente (RD$)', ...(hasFines ? ['Mora pendiente (RD$)'] : [])],
    ...rows.map((r) => [r.apartment, value(r.fee), ...(hasFines ? [value(r.fine)] : [])]),
  ]
}
export function groupText(rows: GroupRow[]) {
  return rows
    .map((r) =>
      [
        'Apto. ' + r.apartment,
        r.fee ? 'Cuota pendiente RD$ ' + num(r.fee) : '',
        r.fine ? 'Mora pendiente RD$ ' + num(r.fine) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    )
    .join('\n')
}

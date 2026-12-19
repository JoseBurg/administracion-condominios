import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupReport, groupTable, groupText, ledgerRows } from '../src/reporting.ts'
import type { Due, View, Entry } from '../src/model.ts'

const due = (unit: string, values: Partial<Due> = {}): Due => ({
  unit,
  month: '2026-06',
  expected: 100000,
  paid: 0,
  fine: 0,
  pending: 0,
  early: 0,
  late: 0,
  ...values,
})
const units = ['10C', '2A', '3B', '7C', '12A'].map((label) => ({
  label,
  id: 'id' + label,
  starts: '2026-01',
  ends: null,
}))
const report = (dues: Due[]) => groupReport({ role: 'admin', units, dues }, '2026-06')
test('la lista anual agrupa por unidad, descuenta abonos y omite meses futuros y unidades al día', () => {
  const data = report([
    due('id10C', { paid: 100000, assessed: 5000, fine: 1200 }),
    due('id2A', { paid: 95000 }),
    due('id2A', { month: '2026-05', paid: 70000, assessed: 5000, fine: 5000 }),
    due('id3B', { paid: 110000, assessed: 2500, fine: 2500 }),
    due('id7C', { month: '2026-07' }),
    due('id12A', { month: '2026-05', pending: 101000 }),
    due('id12A'),
  ])
  assert.deepEqual(data.rows, [
    { apartment: '2A', fee: 35000, fine: 0 },
    { apartment: '10C', fee: 0, fine: 3800 },
  ])
  assert.deepEqual(data.excluded, ['12A'])
  assert.deepEqual(groupTable(data, true).slice(1), [
    ['2A', 350, ''],
    ['10C', '', 38],
  ])
  const text = groupText(data.rows)
  assert.equal(text, 'Apto. 2A · Cuota pendiente RD$ 350.00\nApto. 10C · Mora pendiente RD$ 38.00')
  assert.doesNotMatch(text, /12A|7C|3B|id10C/)
})
test('sin mora pendiente solo se exportan dos columnas, sin filas saldadas ni acceso de propietario', () => {
  const data = report([due('id2A', { fine: 1000, assessed: 1000 })])
  assert.deepEqual(groupTable(data, true), [
    ['Apartamento', 'Cuota pendiente (RD$)'],
    ['2A', 1000],
  ])
  assert.equal(report([due('id2A', { paid: 100000 })]).rows.length, 0)
  assert.throws(() => groupReport({ role: 'owner', units, dues: [due('id2A')] }))
})
test('el historial conserva el saldo tras cada asiento incluso en una misma fecha', () => {
  const entries = [-1000, 4000, -500].map((amount) => ({ date: '2026-06-01', amount })) as Entry[]
  const rows = ledgerRows({
    entries,
    opening: 2085,
    buckets: [{ key: '2026-06-01', income: 4000, expense: 1500 }],
  } as View)
  assert.deepEqual(
    rows.map((r) => r.balance),
    [4585, 5585, 1585],
  )
})

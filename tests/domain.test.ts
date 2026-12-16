import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fromExcel } from '../src/import.ts'
import { cents, rateAt, suggest } from '../src/model.ts'
import { command } from '../worker/schema.ts'
test('dinero sin redondeos ni formatos ambiguos', () => {
  assert.equal(cents('RD$ 12,000.01'), 1200001)
  assert.ok(Number.isNaN(cents('12.009')))
  assert.ok(Number.isNaN(cents('10,00')))
  assert.equal(suggest('Mantenimiento mensual'), 'Mantenimiento')
  assert.equal(suggest('Cuota y mora 403'), 'Cuota y mora')
})
test('vigencia de cuota general, excepción y vuelta a base', () => {
  const rates = [
    { unit: null, since: '2025-10', amount: 120 },
    { unit: 'u', since: '2025-11', amount: 200 },
    { unit: 'u', since: '2026-01', amount: null },
  ]
  assert.deepEqual(
    ['2025-10', '2025-12', '2026-02'].map((m) => rateAt(rates, 'u', m)),
    [120, 200, 120],
  )
})
test('importación de seriales, pagos adelantados y saldos inconsistentes', () => {
  const units = [{ id: 'u', label: '104', starts: '2025-01', ends: null }]
  const t = '46359\tCuota enero 104\t\t$100.30\t$110.31\n12/4/2026\tServicio de agua\t$20.00\t\t$90.31'
  const r = fromExcel(t, units)
  assert.equal(r.entries[0].date, '2026-12-03')
  assert.equal(r.entries[0].period, '2027-01')
  assert.equal(r.first, 1001)
  assert.equal(r.balance, 9031)
  assert.throws(() => fromExcel(t.replace('90.31', '80.31'), units), /no cuadra/)
  assert.throws(() => fromExcel(t, []), /unidad/)
})
test('rechaza datos extra, fracciones de centavo y entradas sin unidad', () => {
  const id = crypto.randomUUID()
  const row = {
    id,
    category: 'Cuota',
    amount: 123,
    description: 'Pago',
    unit: id,
    period: '2026-08',
    date: '2026-07-07',
    fine: null,
  }
  const cmd = { op: 'post', building: id, entries: [row] }
  assert.ok(command.safeParse(cmd).success)
  for (const patch of [
    { amount: 1.5 },
    { amount: -1 },
    { fine: 200 },
    { category: 'Gas' },
    { unit: null },
    { period: '2020-13' },
    { date: '2025-02-29' },
    { admin: true },
  ]) {
    assert.equal(command.safeParse({ ...cmd, entries: [{ ...row, ...patch }] }).success, false)
  }
})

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
import { schedule, dueDate, assess, reminder, termsAt } from '../src/arrears.ts'
import { type Due, type Unit, fineLeft, remaining } from '../src/model.ts'
test('vencimiento inclusivo, meses cortos, cuota completa y una sola mora', () => {
  const terms = { day: 15, bps: 500 }
  const month = '2026-02'
  const partial = [{ date: '2026-02-15', value: 689999 }]
  assert.equal(dueDate(month, 31), '2026-02-28')
  assert.equal(dueDate('2028-02', 30), '2028-02-29')
  assert.equal(dueDate('2026-04', 31), '2026-04-30')
  assert.equal(schedule(terms, month, 690000, partial, '2026-02-15'), 0)
  assert.equal(schedule(terms, month, 690000, partial, '2026-02-16'), 34500)
  assert.equal(
    schedule(terms, month, 690000, [...partial, { date: '2026-02-16', value: 1 }], '2028-12-31'),
    34500,
  )
  assert.equal(
    schedule(terms, month, 690000, [...partial, { date: '2026-02-15', value: 1 }], '2026-03-21'),
    0,
  )
  assert.equal(schedule(terms, month, 690000, [{ date: '2026-01-01', value: 690000 }], '2026-03-21'), 0)
  assert.equal(schedule(terms, month, 11110, [], '2026-03-21'), 556)
  assert.equal(schedule({ ...terms, bps: 0 }, month, 11110, [], '2026-03-21'), 0)
})
test('recordatorio de una sola unidad, pago tardío, abono de mora y bloqueo por desglose', () => {
  const u: Unit = {
    id: 'a',
    label: 'A',
    starts: '2025-01',
    ends: null,
    terms: { '2025-12': { day: 10, bps: 500 }, '2026-03': { day: 15, bps: 250 } },
  }
  const d: Due = {
    unit: 'a',
    month: '2025-12',
    expected: 690000,
    paid: 690000,
    early: 0,
    late: 0,
    pending: 0,
    fine: 10000,
  }
  const cutoff = '2026-02-14'
  const due = assess({ ...d }, u, [{ date: '2025-12-11', value: 690000 }], [], cutoff)
  assert.equal(remaining(due), 24500)
  assert.equal(termsAt(u, '2025-10'), undefined)
  assert.equal(termsAt(u, '2026-03')?.bps, 250)
  assert.equal(fineLeft({ ...due, fine: 34500 }), 0)
  assert.equal(assess({ ...d }, u, [], [{ unit: 'a', month: d.month, amount: 0 }], cutoff).assessed, 0)
  assert.equal(
    assess(
      { ...d, openingCredits: [{ id: 'p', unit: 'a', amount: 690000, fine: null }] },
      u,
      [],
      [],
      cutoff,
    ).assessed,
    0,
  )
  const r = reminder(
    'Ensayo',
    u,
    [due, { ...due, unit: 'b', paid: 0 }, { ...due, month: '2026-05', paid: 0 }],
    cutoff,
  )
  assert.match(r, /Diciembre 2025 · mora RD\$ 245.00/)
  assert.match(r, /Total pendiente · RD\$ 245.00/)
  assert.ok(!r.includes('6,900'))
  assert.equal(reminder('Ensayo', u, [{ ...due, pending: 4500 }], cutoff), '')
})

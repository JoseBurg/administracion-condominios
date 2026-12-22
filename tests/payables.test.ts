import { test } from 'node:test'
import assert from 'node:assert/strict'
import { billState, calendarFile, monthlyBills } from '../src/payables.ts'
import { command } from '../worker/schema.ts'
import type { BillDraft, Bill } from '../src/model.ts'

const draft: BillDraft = {
  id: crypto.randomUUID(),
  vendor: 'Servicio',
  concept: 'Bomba de agua',
  due: '2027-01-31',
  amount: 94015,
  category: 'Mantenimiento',
  notice: 7,
}
const bill: Bill = { ...draft, entryId: null, paidOn: null }
test('la repetición conserva el día de referencia tras febrero y al cambiar de año', () => {
  assert.deepEqual(
    monthlyBills(draft, 4).map((x) => x.due),
    ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'],
  )
  const series = monthlyBills({ ...draft, due: '2027-12-31' }, 12)
  assert.equal(series[2].due, '2028-02-29')
  assert.equal(new Set(series.map((b) => b.id)).size, 12)
  const input = { op: 'addBills', building: crypto.randomUUID(), bills: series }
  assert.ok(command.safeParse(input).success)
  for (const change of [
    { notice: -1 },
    { notice: 31 },
    { category: 'Cuota' },
    { amount: 0 },
    { due: '2027-02-29' },
    { paidOn: '2027-01-31' },
  ]) {
    assert.equal(command.safeParse({ ...input, bills: [{ ...draft, ...change }] }).success, false)
  }
  assert.equal(command.safeParse({ ...input, bills: [draft, draft] }).success, false)
})
test('los avisos incluyen el primer día, distinguen hoy y dejan de aparecer tras pagar', () => {
  assert.equal(billState(bill, '2027-01-23'), 'later')
  assert.equal(billState(bill, '2027-01-24'), 'soon')
  assert.equal(billState({ ...bill, notice: 0 }, '2027-01-30'), 'later')
  assert.equal(billState(bill, '2027-01-31'), 'now')
  assert.equal(billState(bill, '2027-02-01'), 'late')
  assert.equal(billState({ ...bill, paidOn: '2027-01-31' }, '2027-02-01'), 'paid')
})
test('el calendario exporta solo pendientes desde hoy con alarmas de Santo Domingo y texto seguro', () => {
  const out = calendarFile(
    'Edificio, Norte; Prueba',
    [
      { ...bill, vendor: 'Energía'.repeat(7), concept: 'Pago\r\nBEGIN:VEVENT' },
      { ...bill, due: '2027-01-19' },
      { ...bill, paidOn: '2027-01-06' },
      { ...bill, id: crypto.randomUUID(), due: '2027-01-20', notice: 0 },
    ],
    '2027-01-20',
  )
  assert.ok(out.split('\r\n').every((l) => Buffer.byteLength(l) <= 75))
  assert.equal(out.split('\r\nBEGIN:VEVENT\r\n').length, 3)
  assert.equal(out.split('BEGIN:VALARM').length, 4)
  assert.match(out, /DTSTART:20270131T130000Z/)
  assert.match(out, /TRIGGER:-P7D/)
  assert.ok(out.replaceAll('\r\n ', '').includes('Pago\\nBEGIN:VEVENT'))
  assert.ok(out.includes('Edificio\\, Norte\\; Prueba'))
  assert.ok(out.endsWith('END:VCALENDAR\r\n'))
})

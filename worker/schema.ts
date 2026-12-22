import { z } from 'zod'
import { categories, credit, linked, expense } from '../src/model.ts'
const uuid = z.uuid()
const month = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/)
const amount = z.int().positive().max(99999999999)
const label = z.string().trim().min(1).max(24)
const name = z.string().trim().min(2).max(90)
const address = z.string().trim().max(180)
const email = z.email().max(254).toLowerCase()
const reason = z.string().trim().min(4).max(180)
const terms = z.strictObject({
  day: z.int().min(1).max(31),
  bps: z.int().min(0).max(10000),
  since: month,
})
const bill = z.strictObject({
  id: uuid,
  vendor: z.string().trim().min(1).max(60),
  concept: z.string().trim().min(2).max(80),
  category: z.enum(expense),
  amount,
  due: z.iso.date().startsWith('20'),
  notice: z.int().min(0).max(30),
})
const entry = z
  .strictObject({
    id: uuid,
    category: z.enum(categories),
    description: z.string().trim().min(2).max(160),
    date: z.iso.date().startsWith('20'),
    amount: z.int().min(-99999999999).max(99999999999),
    period: month.nullable(),
    unit: uuid.nullable(),
    fine: amount.nullable(),
  })
  .refine(
    (r) =>
      r.amount !== 0 &&
      credit(r.category) === r.amount > 0 &&
      (linked(r.category) ? Boolean(r.unit && r.period) : !r.unit && !r.period) &&
      (r.fine === null || (r.category === 'Cuota y mora' && r.fine < r.amount)),
  )
export const command = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('paidBills'), building: uuid, month }),
  z
    .strictObject({ op: z.literal('addBills'), building: uuid, bills: z.array(bill).min(1).max(12) })
    .refine(
      ({ bills }) =>
        bills.every((b) => b.vendor === bills[0].vendor) &&
        new Set(bills.map((b) => b.id)).size === bills.length &&
        new Set(bills.map((b) => b.due)).size === bills.length,
    ),
  z.strictObject({ op: z.literal('editBill'), building: uuid, bill }),
  z.strictObject({ op: z.literal('removeBill'), building: uuid, target: uuid }),
  z.strictObject({
    op: z.literal('payBill'),
    building: uuid,
    target: uuid,
    amount,
    date: z.iso.date().startsWith('20'),
  }),
  z.strictObject({ op: z.literal('session') }),
  z.strictObject({ op: z.literal('statement'), building: uuid, unit: uuid }),
  z.strictObject({
    op: z.literal('setFine'),
    building: uuid,
    unit: uuid,
    month,
    amount: z.int().min(0).max(99999999999).nullable(),
    reason,
  }),
  z.strictObject({
    op: z.literal('create'),
    name,
    address,
    starts: month,
    opening: z.int().min(-99999999999).max(99999999999),
    amount,
  }),
  z.strictObject({
    op: z.literal('view'),
    building: uuid,
    period: z.union([month, z.string().regex(/^20\d\d$/)]),
  }),
  z.strictObject({ op: z.literal('rename'), building: uuid, name, address }),
  z.strictObject({
    op: z.literal('unit'),
    terms: terms.optional(),
    building: uuid,
    label,
    starts: month,
    amount: amount.nullable(),
  }),
  z.strictObject({
    op: z.literal('changeUnit'),
    terms: terms.optional(),
    building: uuid,
    unit: uuid,
    label,
    ends: month.nullable(),
  }),
  z
    .strictObject({
      op: z.literal('rate'),
      building: uuid,
      unit: uuid.nullable(),
      amount: amount.nullable(),
      since: month,
    })
    .refine((r) => r.amount || r.unit),
  z
    .strictObject({
      op: z.literal('grant'),
      building: uuid,
      email,
      role: z.enum(['admin', 'owner']),
      units: z.array(uuid).max(500),
      since: month,
    })
    .refine((r) => (r.role === 'admin' ? !r.units.length : r.units.length > 0)),
  z.strictObject({ op: z.literal('revoke'), building: uuid, email }),
  z.strictObject({
    op: z.literal('post'),
    building: uuid,
    entries: z.array(entry).min(1).max(500),
    allowDuplicate: z.boolean().default(false),
  }),
  z.strictObject({ op: z.literal('opening'), building: uuid, unit: uuid, amount }),
  z.strictObject({ op: z.literal('removeOpening'), building: uuid, target: uuid, reason }),
  z
    .strictObject({
      op: z.literal('correct'),
      building: uuid,
      target: uuid,
      reason,
      entry: entry.nullable(),
      inOpening: z.literal(true).optional(),
    })
    .refine((r) => !r.inOpening || r.entry === null),
  z.strictObject({ op: z.literal('close'), building: uuid, through: month }),
])
export type Command = z.infer<typeof command>

import type { Rpc } from '../worker/api.ts'
import { dayOffset } from '../src/payables.ts'
import {
  nowMonth,
  shift,
  today,
  pad,
  type Entry,
  type Unit,
  type View,
  type Category,
} from '../src/model.ts'

export async function populate(run: Rpc) {
  const cur = nowMonth(),
    start = shift(cur, -12)
  for (const [name, address, base] of [
    ['Residencial Jacaranda', 'Santo Domingo', 580000],
    ['Torre Coral', 'Santiago de los Caballeros', 720000],
  ] as const) {
    const { id: building } = (await run('manager', {
      op: 'create',
      name,
      address,
      amount: base,
      opening: 1862400,
      starts: start,
    })) as { id: string }
    const labels =
      name === 'Torre Coral'
        ? ['A-01', 'A-02', 'B-01', 'B-02']
        : ['101', '102', '103', '201', '202', '203', '301', '302', '303', '401', '402', '403']
    for (const [i, label] of labels.entries())
      await run('manager', {
        op: 'unit',
        building,
        starts: start,
        label,
        amount: i % 3 === 2 ? base + 95000 : null,
      })
    const units = ((await run('manager', { op: 'view', building, period: cur })) as View).units
    await run('manager', {
      op: 'grant',
      building,
      email: 'dueno@example.test',
      role: 'owner',
      units: [units[0].id],
      since: start,
    })
    const entries: Entry[] = []
    function add(
      month: string,
      day: number,
      category: Category,
      amount: number,
      description: string,
      unit?: Unit,
      early = false,
    ) {
      const date = early ? shift(month, -1) + '-26' : month + '-' + pad(day)
      if (date > today()) return
      entries.push({
        id: crypto.randomUUID(),
        date,
        amount,
        category,
        description,
        unit: unit?.id ?? null,
        period: unit ? month : null,
        fine: null,
      })
    }
    for (let i = -11; i <= 0; i++) {
      const m = shift(cur, i),
        count = i === 0 ? Math.ceil(units.length * 0.72) : units.length
      units
        .slice(0, count)
        .forEach((u, j) =>
          add(
            m,
            1 + ((j * i) % 2) + j,
            'Cuota',
            base + (j % 3 === 2 ? 95000 : 0),
            'Cuota mensual · ' + u.label,
            u,
            j === 2,
          ),
        )
      const k = units.length
      add(m, 3, 'Agua', -37709 * k, 'Servicio de agua')
      add(m, 5, 'Limpieza', -61000 * k, 'Limpieza de áreas comunes')
      add(m, 9, 'Electricidad', -(63300 + 300 * i) * k, 'Electricidad de áreas comunes')
      add(m, 12, 'Mantenimiento', -91700 * k, 'Mantenimiento del ascensor')
      add(m, 15, 'Nómina', -125000 * k, 'Primera quincena')
      add(m, 22, 'Seguridad', -55000 * k, 'Vigilancia')
      add(m, 28, 'Nómina', -125000 * k, 'Segunda quincena')
    }
    await run('manager', { op: 'post', building, entries, allowDuplicate: true })
    if (name === 'Residencial Jacaranda') {
      for (const [vendor, concept, category, amount, offset] of [
        ['Elevadores del Caribe', 'Mantenimiento del ascensor', 'Mantenimiento', 900000, -2],
        ['Edeeste', 'Energía de áreas comunes', 'Electricidad', 716100, 0],
        ['CAASD', 'Agua potable', 'Agua', 402680, 3],
        ['Gas Antillano', 'Reposición del tanque común', 'Gas', 1161600, 6],
        ['Jardines del Este', 'Poda y jardinería', 'Mantenimiento', 350000, 9],
        ['Centinela', 'Servicio de vigilancia', 'Seguridad', 1270000, 15],
      ] as const)
        await run('manager', {
          op: 'addBills',
          building,
          bills: [
            {
              id: crypto.randomUUID(),
              vendor,
              concept,
              category,
              amount,
              notice: 7,
              due: dayOffset(today(), offset),
            },
          ],
        })
    }
  }
}

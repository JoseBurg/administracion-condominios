import { cents, credit, suggest, linked, months, pad, type Unit, type Entry } from './model.ts'
function readDate(s: string) {
  if (/^\d{5}$/.test(s))
    return new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000).toISOString().slice(0, 10)
  const d = s.match(/^(\d{1,2})\/(\d{1,2})\/(20\d\d)$/)
  return d ? d[3] + '-' + pad(+d[1]) + '-' + pad(+d[2]) : s
}
export function fromExcel(text: string, units: Unit[]) {
  const lines = text
    .replaceAll('\u00a0', ' ')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((s) => s.trim())
  if (!lines.length || lines.length > 501) throw Error('Pega de 1 a 500 movimientos.')
  const entries: Entry[] = [],
    warnings: string[] = []
  let first: number | undefined, balance: number | undefined
  lines.forEach((line, i) => {
    const [raw, t, debit, deposit, closing, ...extra] = line.split('\t').map((s) => s.trim())
    if (i === 0 && /^fecha$/i.test(raw)) return
    const fail = (s: string): never => {
      throw Error('Fila ' + (i + 1) + ' · ' + s)
    }
    if (!raw || !t || t.length > 160 || closing === undefined || extra.length || !!debit === !!deposit)
      fail('Revisa las cinco columnas. Usa solo gasto o ingreso por fila.')
    const date = readDate(raw)
    if (
      !/^20\d\d-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      fail('Fecha inválida.')
    const value = cents(debit || deposit)
    if (!(value > 0) || !Number.isFinite(cents(closing))) fail('Importe o saldo inválido.')
    const amount = value * (debit ? -1 : 1)
    if (balance === undefined) first = cents(closing) - amount
    else if (balance + amount !== cents(closing)) fail('El importe no cuadra con el saldo anterior.')
    balance = cents(closing)
    const k = suggest(t)
    const category = k && credit(k) === amount > 0 ? k : amount > 0 ? 'Otros ingresos' : 'Otros gastos'
    let unit: string | null = null,
      period: string | null = null
    if (linked(category)) {
      const code = t.toUpperCase().split(/\s+/).at(-1)
      unit = units.find((u) => u.label === code)?.id ?? null
      if (!unit)
        fail('Crea la unidad correspondiente en Configuración y colócala al final del concepto.')
      const m = months.findIndex((name) => t.toLowerCase().split(/\s+/).includes(name)) + 1
      const thisMonth = +date.slice(5, 7)
      const y =
        t.match(/\b(20\d\d)\b/)?.[1] ??
        +date.slice(0, 4) + (m && m < 4 && thisMonth > 9 ? 1 : m > 9 && thisMonth < 4 ? -1 : 0)
      period = m ? y + '-' + pad(m) : date.slice(0, 7)
      if (!m) warnings.push('Fila ' + (i + 1) + ' · período inferido de la fecha.')
      if (category === 'Cuota y mora')
        warnings.push('Fila ' + (i + 1) + ' · se conservará el importe unido hasta que se desglose.')
    }
    if (entries.at(-1) && entries.at(-1)!.date > date)
      warnings.push('Fila ' + (i + 1) + ' · fecha fuera de orden. El libro se ordenará por día.')
    entries.push({
      id: crypto.randomUUID(),
      date,
      amount,
      unit,
      period,
      description: t,
      category,
      fine: null,
    })
  })
  if (!entries.length || entries.length > 500) throw Error('Pega de 1 a 500 movimientos.')
  return { entries, warnings, first: first!, balance: balance! }
}

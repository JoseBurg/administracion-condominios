import { useState } from 'react'
import {
  Search,
  ArrowRight,
  ChevronRight,
  House,
  Receipt,
  Download,
  Trash2,
  Pencil,
  Landmark,
  FileUp,
  Plus,
} from 'lucide-react'
import {
  income,
  expense,
  months,
  pad,
  linked,
  credit,
  cents,
  inputMoney,
  rateAt,
  money,
  num,
  shortDate,
  periodName,
  status,
  nowMonth,
  today,
  monthName,
  suggest,
  type Entry,
  type View,
  type Category,
  type Building,
  type Due,
} from './model.ts'
import { CardTitle, Empty, Fold, Form, Pager, download, type Save } from './ui.tsx'
import { ApiError } from './api.ts'

export function Entries({ v, go, edit }: { v: View; go?: () => void; edit: (e: Entry) => void }) {
  const [term, search] = useState(''),
    [type, filter] = useState(''),
    [page, move] = useState(0)
  const mine = v.role === 'owner',
    unit = (id: string | null) => v.units.find((u) => u.id === id)?.label ?? ''
  let balance = v.opening + v.buckets.reduce((a, b) => a + b.income - b.expense, 0)
  const rows = v.entries
    .map((e) => {
      const row = { ...e, balance }
      balance -= e.amount
      return row
    })
    .filter(
      (e) =>
        (!type || (type === 'in' ? e.amount > 0 : e.amount < 0)) &&
        [e.description, e.category, unit(e.unit), e.date, e.period || '']
          .join(' ')
          .toLowerCase()
          .includes(term.trim().toLowerCase()),
    )
  const visible = go ? rows.slice(0, 5) : rows.slice(page * 10, page * 10 + 10)
  function exportCSV() {
    download(
      [
        [
          'Fecha',
          'Concepto',
          'Categoría',
          'Unidad',
          'Período',
          'Movimiento RD$',
          ...(mine ? [] : ['Saldo RD$']),
        ],
        ...rows.map((e) => [
          e.date,
          e.description,
          e.category,
          unit(e.unit),
          e.period || '',
          e.amount / 100,
          ...(mine ? [] : [e.balance / 100]),
        ]),
      ],
      'movimientos-' + v.from + '-' + v.until,
    )
  }
  return (
    <section className="panel ledger">
      <CardTitle
        end={
          go ? (
            <button className="link" onClick={go}>
              Ver todos <ArrowRight size={16} />
            </button>
          ) : (
            <button className="secondary" onClick={exportCSV}>
              <Download /> CSV
            </button>
          )
        }
      >
        {mine ? 'Mis pagos' : go ? 'Movimientos recientes' : 'Libro de caja'}
      </CardTitle>
      {!go && (
        <div className="filters">
          <label className="search">
            <Search />
            <input
              type="search"
              aria-label="Buscar"
              placeholder="Buscar concepto, unidad o fecha"
              value={term}
              onChange={(e) => {
                search(e.target.value)
                move(0)
              }}
            />
          </label>
          {!mine && (
            <select
              aria-label="Tipo"
              value={type}
              onChange={(e) => {
                filter(e.target.value)
                move(0)
              }}
            >
              <option value="">Todos los tipos</option>
              <option value="in">Ingresos</option>
              <option value="out">Gastos</option>
            </select>
          )}
        </div>
      )}
      {visible.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Concepto</th>
                <th className="wide-col">Fecha</th>
                <th className="wide-col">{mine ? 'Aplicado a' : 'Categoría'}</th>
                <th className="number">Monto (RD$)</th>
                {!mine && <th className="number wide-col">Saldo (RD$)</th>}
                <th aria-label="Detalle" />
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => {
                const Icon = linked(e.category) ? House : e.amount > 0 ? Landmark : Receipt
                return (
                  <tr key={e.id} onClick={() => edit(e)} className="hit">
                    <td>
                      <button
                        className="concept"
                        onClick={(ev) => {
                          ev.stopPropagation()
                          edit(e)
                        }}
                      >
                        <span className={'symbol ' + (e.amount > 0 ? 'mint' : 'sand')}>
                          <Icon size={17} />
                        </span>
                        <span>
                          {e.description}
                          {mine ? ' · ' + unit(e.unit) : ''}
                          <small>
                            {shortDate(e.date)} · {e.period ? periodName(e.period) : e.category}
                          </small>
                        </span>
                      </button>
                    </td>
                    <td className="wide-col">{shortDate(e.date)}</td>
                    <td className="wide-col">
                      <span
                        className={
                          'tag ' + (e.amount < 0 ? 'sand' : e.category === 'Cuota' ? 'mint' : 'lilac')
                        }
                      >
                        {mine && e.period ? periodName(e.period) : e.category}
                      </span>
                    </td>
                    <td className={'number bold ' + (e.amount > 0 ? 'green' : 'red')}>
                      {e.amount > 0 ? '+' : ''}
                      {num(e.amount)}
                    </td>
                    {!mine && <td className="number wide-col">{num(e.balance)}</td>}
                    <td>
                      <ChevronRight size={15} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{term || type ? 'Sin coincidencias.' : 'Sin movimientos en estas fechas.'}</Empty>
      )}
      {!go && <Pager count={rows.length} page={page} setPage={move} />}
    </section>
  )
}

export function Dues({ v, register }: { v: View; register: (d: Due) => void }) {
  const [unit, setUnit] = useState(''),
    [pending, change] = useState(false),
    [page, move] = useState(0)
  const label = (id: string) => v.units.find((x) => x.id === id)?.label ?? ''
  const list = v.dues
    .filter((d) => (!unit || d.unit === unit) && (!pending || d.paid < d.expected || d.pending))
    .sort(
      (a, b) =>
        b.month.localeCompare(a.month) ||
        label(a.unit).localeCompare(label(b.unit), 'es', { numeric: true }),
    )
  const exportCSV = () =>
    download(
      [
        ['Apartamento', 'Mes', 'Cuota', 'Aplicado', 'Mora', 'Pago sin desglose', 'Pendiente', 'Estado'],
        ...list.map((d) => [
          label(d.unit),
          d.month,
          d.expected / 100,
          d.paid / 100,
          d.fine / 100,
          d.pending / 100,
          d.pending ? '' : Math.max(0, d.expected - d.paid) / 100,
          status(d),
        ]),
      ],
      'cuotas-' + v.from,
    )
  return (
    <section className="panel ledger">
      <CardTitle
        end={
          <button className="secondary" onClick={exportCSV}>
            <Download /> CSV
          </button>
        }
      >
        {v.role === 'owner' ? 'Mis cuotas' : 'Cuotas por apartamento'}
      </CardTitle>
      <div className="filters">
        <select
          aria-label="Unidad"
          value={unit}
          onChange={(e) => {
            setUnit(e.target.value)
            move(0)
          }}
        >
          <option value="">Todas las unidades</option>
          {v.units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
        <label className="check">
          <input
            type="checkbox"
            checked={pending}
            onChange={(e) => {
              change(e.target.checked)
              move(0)
            }}
          />
          Solo pendientes o por revisar
        </label>
      </div>
      <p className="caption">
        Pagos aplicados al período, incluidos anticipos y cobros posteriores. El importe pendiente no
        incluye recargos.
      </p>
      {!list.length ? (
        <Empty>No hay cuotas en esta selección.</Empty>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Unidad</th>
                <th>Estado</th>
                <th className="number">Cuota</th>
                <th className="number">Aplicado</th>
                <th className="number">Mora</th>
                <th className="number">Pendiente</th>
                {v.role === 'admin' && <th />}
              </tr>
            </thead>
            <tbody>
              {list.slice(page * 10, page * 10 + 10).map((d) => (
                <tr key={d.unit + d.month}>
                  <td>
                    <b>{label(d.unit)}</b>
                    <small>{periodName(d.month)}</small>
                  </td>
                  <td>
                    <span
                      className={'tag ' + (d.pending ? 'lilac' : d.paid >= d.expected ? 'mint' : 'sand')}
                    >
                      {status(d)}
                    </span>
                    {!!(d.early || d.late) && <small>{d.early ? 'Anticipo' : 'Cobro posterior'}</small>}
                  </td>
                  <td className="number">{num(d.expected)}</td>
                  <td className="number">{num(d.paid)}</td>
                  <td className="number">{num(d.fine)}</td>
                  <td className="number bold">
                    {d.pending ? 'Revisar' : num(Math.max(0, d.expected - d.paid))}
                  </td>
                  {v.role === 'admin' && (
                    <td>
                      {d.paid < d.expected && !d.pending ? (
                        <button className="link" onClick={() => register(d)}>
                          <Plus /> Cobrar
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager count={list.length} page={page} setPage={move} />
    </section>
  )
}

export function Movement({
  v,
  b,
  period,
  save,
  close,
  entry,
  due,
}: {
  v: View
  b: Building
  period: string
  save: Save
  close: () => void
  entry?: Entry
  due?: Due
}) {
  const [mode, setMode] = useState<'detail' | 'edit' | 'void'>(entry ? 'detail' : 'edit')
  const [cat, change] = useState<Category>(entry?.category ?? 'Cuota')
  const [unit, pick] = useState(entry?.unit ?? due?.unit ?? '')
  const m =
    due?.month ??
    entry?.period ??
    (period.length === 7 ? period : today().startsWith(period) ? nowMonth() : v.from.slice(0, 7))
  const [applied, apply] = useState(m)
  const [text, describe] = useState(entry?.description ?? '')
  const [amount, setAmount] = useState(
    entry ? inputMoney(Math.abs(entry.amount)) : due ? inputMoney(due.expected - due.paid) : '',
  )
  const [custom, customize] = useState(Boolean(entry || due))
  const [auto, setAuto] = useState(!entry && !due)
  const [dup, setDup] = useState(false),
    [allowed, allow] = useState(false)
  const [day, choose] = useState(
    entry?.date ?? (due || today().startsWith(period) || m > nowMonth() ? today() : m + '-01'),
  )
  const u = v.units.find((o) => o.id === unit)
  const isFee = linked(cat),
    canChange = v.role === 'admin' && (!b.closed || day.slice(0, 7) > b.closed)
  const charge = unit && applied ? rateAt(v.rates, unit, applied) : 0
  const prefill = cat === 'Cuota' && charge && !custom ? inputMoney(charge) : amount
  const generated = isFee ? cat + ' ' + (applied ? monthName(applied) : '') + ' ' + (u?.label || '') : ''
  const reset = () => {
    setDup(false)
    allow(false)
  }
  const label =
    mode === 'detail'
      ? 'Detalle del movimiento'
      : mode === 'void'
        ? 'Anular movimiento'
        : entry
          ? 'Corregir movimiento'
          : 'Nuevo movimiento'
  async function submit(f: FormData) {
    const reason = String(f.get('reason') || '')
    if (mode === 'void' && entry)
      return save(
        { op: 'correct', building: b.id, target: entry.id, entry: null, reason },
        'Movimiento anulado.',
      )
    const fine = cat === 'Cuota y mora' && f.get('fine') ? cents(String(f.get('fine'))) : null
    const value = cents(prefill)
    if (
      !Number.isFinite(value) ||
      value <= 0 ||
      (fine !== null && (!Number.isFinite(fine) || fine <= 0 || fine >= value))
    )
      throw new ApiError('Revisa el importe y la mora. Usa dos decimales como máximo.')
    const record: Entry = {
      id: crypto.randomUUID(),
      category: cat,
      description: text.trim() || generated,
      date: day,
      amount: value * (credit(cat) ? 1 : -1),
      unit: isFee ? unit : null,
      period: isFee ? applied : null,
      fine,
    }
    try {
      await save(
        entry
          ? { op: 'correct', building: b.id, target: entry.id, entry: record, reason }
          : { op: 'post', building: b.id, entries: [record], allowDuplicate: allowed },
        entry ? 'Corrección registrada.' : 'Movimiento guardado en ' + periodName(day.slice(0, 7)) + '.',
      )
    } catch (e) {
      if (e instanceof ApiError && e.code === 'P_DUP' && !entry) setDup(true)
      throw e
    }
  }
  return (
    <Fold title={label} onClose={close}>
      {mode === 'detail' && entry ? (
        <div className="stack">
          <strong className={'big ' + (entry.amount < 0 ? 'red' : 'green')}>
            {money(entry.amount)}
          </strong>
          <h3>{entry.description}</h3>
          <div className="line">
            Fecha de caja<b>{shortDate(day)}</b>
          </div>
          <div className="line">
            Categoría<b>{cat}</b>
          </div>
          {isFee && (
            <>
              <div className="line">
                Unidad<b>{u?.label}</b>
              </div>
              <div className="line">
                Período aplicado<b>{periodName(applied)}</b>
              </div>
            </>
          )}
          {cat === 'Cuota y mora' && (
            <div className="line">
              Mora<b>{entry.fine ? money(entry.fine) : 'Sin desglose'}</b>
            </div>
          )}
          {canChange ? (
            <div className="actions">
              <button className="link red" onClick={() => setMode('void')}>
                <Trash2 /> Anular
              </button>
              <button className="secondary" onClick={() => setMode('edit')}>
                <Pencil /> Corregir
              </button>
            </div>
          ) : v.role === 'admin' ? (
            <div className="insight">Período cerrado.</div>
          ) : null}
        </div>
      ) : (
        <Form
          onSave={submit}
          label={
            mode === 'void' ? 'Confirmar anulación' : entry ? 'Guardar corrección' : 'Guardar movimiento'
          }
          danger={mode === 'void'}
        >
          {mode !== 'void' && (
            <>
              <div className="segmented">
                {['Ingreso', 'Gasto'].map((s, i) => (
                  <button
                    type="button"
                    key={s}
                    aria-pressed={credit(cat) === !i}
                    onClick={() => {
                      setAuto(false)
                      change(i ? 'Otros gastos' : 'Cuota')
                      if (!entry) {
                        customize(false)
                        setAmount('')
                      }
                      reset()
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <label>
                Concepto
                <input
                  placeholder={generated.trim() || 'Ej. Mantenimiento del ascensor'}
                  required={!isFee}
                  maxLength={160}
                  value={text}
                  onChange={(e) => {
                    const t = e.target.value
                    describe(t)
                    reset()
                    const k = suggest(t)
                    if (auto && k) {
                      change(k)
                      if (linked(k)) {
                        const match = v.units.find(
                          (x) => x.label === t.trim().split(/\s+/).at(-1)?.toUpperCase(),
                        )
                        if (match) pick(match.id)
                        const month =
                          months.findIndex((m) => t.toLowerCase().split(/\s+/).includes(m)) + 1
                        if (month && day) {
                          const md = +day.slice(5, 7)
                          const year =
                            t.match(/\b(20\d\d)\b/)?.[1] ??
                            +day.slice(0, 4) + (md >= 10 && month < 4 ? 1 : md < 4 && month > 9 ? -1 : 0)
                          apply(year + '-' + pad(month))
                        }
                      }
                    }
                  }}
                />
              </label>
              <label>
                Categoría
                <select
                  value={cat}
                  onChange={(e) => {
                    setAuto(false)
                    change(e.target.value as Category)
                    reset()
                  }}
                >
                  {(credit(cat) ? income : expense).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              {isFee && (
                <div className="pair">
                  <label>
                    Apartamento
                    <select
                      value={unit}
                      required
                      onChange={(e) => {
                        pick(e.target.value)
                        reset()
                      }}
                    >
                      <option value="">Seleccionar</option>
                      {v.units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Período aplicado
                    <input
                      required
                      type="month"
                      value={applied}
                      onChange={(e) => {
                        apply(e.target.value)
                        reset()
                      }}
                    />
                  </label>
                </div>
              )}
              <div className="pair">
                <label>
                  Monto (RD$)
                  <input
                    required
                    inputMode="decimal"
                    placeholder="0.00"
                    value={prefill}
                    onChange={(e) => {
                      customize(true)
                      setAmount(e.target.value)
                      reset()
                    }}
                  />
                </label>
                <label>
                  Fecha de caja
                  <input
                    type="date"
                    required
                    min={b.starts + '-01'}
                    max={today()}
                    value={day}
                    onChange={(e) => {
                      choose(e.target.value)
                      reset()
                    }}
                  />
                </label>
              </div>
              {cat === 'Cuota y mora' && (
                <label>
                  Mora incluida (RD$)
                  <input
                    name="fine"
                    placeholder="Vacío si el desglose se desconoce"
                    inputMode="decimal"
                    defaultValue={entry?.fine ? inputMoney(entry.fine) : ''}
                  />
                </label>
              )}
              {isFee && !!charge && (
                <div className="insight">
                  Tarifa de {periodName(applied)} · {money(charge)}. Un abono parcial conserva la tarifa.
                </div>
              )}
              {dup && (
                <label className="check">
                  <input
                    type="checkbox"
                    required
                    checked={allowed}
                    onChange={(e) => allow(e.target.checked)}
                  />
                  Confirmo que es otro movimiento distinto.
                </label>
              )}
            </>
          )}
          {entry && (
            <>
              <p className="caption">El original quedará en el historial de auditoría.</p>
              <label>
                Motivo
                <input name="reason" required minLength={4} maxLength={180} />
              </label>
            </>
          )}
        </Form>
      )}
    </Fold>
  )
}
export function ImportButton({ open }: { open: () => void }) {
  return (
    <button className="secondary" onClick={open}>
      <FileUp />
      Importar
    </button>
  )
}

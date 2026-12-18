import { useState, useEffect } from 'react'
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
  FileText,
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
  remaining,
  fineLeft,
  feeLeft,
  nowMonth,
  today,
  monthName,
  suggest,
  type Entry,
  type View,
  type Category,
  type Building,
  type Due,
  type OpeningCredit,
  total,
} from './model.ts'
import { CardTitle, Empty, Fold, Form, Pager, download, type Save } from './ui.tsx'
import { ApiError, api } from './api.ts'
import { Account, AdjustFine } from './statement.tsx'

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
          'Cuota RD$',
          'Mora RD$',
          ...(mine ? [] : ['Saldo RD$']),
        ],
        ...rows.map((e) => [
          e.date,
          e.description,
          e.category,
          unit(e.unit),
          e.period || '',
          e.amount / 100,
          e.category === 'Cuota' || e.fine ? (e.amount - (e.fine ?? 0)) / 100 : '',
          e.category === 'Mora' ? e.amount / 100 : e.fine ? e.fine / 100 : '',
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

export function Dues({
  v,
  b,
  save,
  edit,
  register,
}: {
  v: View
  b: Building
  save: Save
  edit: (entry: Entry) => void
  register: (d: Due) => void
}) {
  const [selected, select] = useState<Due>()
  const [statement, showStatement] = useState(false)
  const [adjust, adjustFine] = useState<Due>()
  const [removing, remove] = useState<OpeningCredit>()
  const receipts = (d: Due) => v.entries.filter((e) => e.unit === d.unit && e.period === d.month)
  const opening = (d: Due) => total(d.openingCredits ?? [], (c) => c.amount - (c.fine ?? 0))
  const first = (d: Due) => d.month === b.starts && !b.closed
  function close() {
    select(undefined)
    remove(undefined)
  }
  const [unit, setUnit] = useState(''),
    [pending, change] = useState(false),
    [page, move] = useState(0)
  const label = (id: string) => v.units.find((x) => x.id === id)?.label ?? ''
  const list = v.dues
    .filter((d) => (!unit || d.unit === unit) && (!pending || remaining(d) > 0 || d.pending))
    .sort(
      (a, b) =>
        b.month.localeCompare(a.month) ||
        label(a.unit).localeCompare(label(b.unit), 'es', { numeric: true }),
    )
  const exportCSV = () =>
    download(
      [
        [
          'Apartamento',
          'Mes',
          'Cuota',
          'Aplicado',
          'Mora cobrada',
          'Vencimiento',
          'Mora generada',
          'Mora pendiente',
          'Cuota pendiente',
          'Pago sin desglose',
          'Total pendiente',
          'Estado',
          'Cuota incluida en saldo inicial',
        ],
        ...list.map((d) => [
          label(d.unit),
          d.month,
          d.expected / 100,
          d.paid / 100,
          d.fine / 100,
          d.deadline ?? '',
          d.pending ? '' : (d.assessed ?? 0) / 100,
          d.pending ? '' : fineLeft(d) / 100,
          d.pending ? '' : feeLeft(d) / 100,
          d.pending / 100,
          d.pending ? '' : remaining(d) / 100,
          status(d),
          opening(d) / 100,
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
      <div className="account-access">
        <div>
          <b>Cuenta por apartamento</b>
          <small>Consulta todos los meses pendientes y prepara un recordatorio.</small>
        </div>
        <button className="secondary" disabled={!v.units.length} onClick={() => showStatement(true)}>
          <FileText /> Estado de cuenta
        </button>
      </div>
      {statement && (
        <Account
          b={b}
          units={v.units}
          initial={unit}
          register={register}
          close={() => showStatement(false)}
        />
      )}
      {adjust && v.role === 'admin' && (
        <AdjustFine
          b={b}
          d={adjust}
          label={label(adjust.unit)}
          save={save}
          close={() => adjustFine(undefined)}
        />
      )}
      <p className="caption">
        El pendiente incluye cuota y mora. La mora solo entra en caja al cobrarla.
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
                <th className="number">Mora pagada</th>
                <th className="number">Mora pendiente</th>
                <th className="number">Total pendiente</th>
                {v.role === 'admin' && <th />}
              </tr>
            </thead>
            <tbody>
              {list.slice(page * 10, page * 10 + 10).map((d) => (
                <tr key={d.unit + d.month}>
                  <td>
                    <b>{label(d.unit)}</b>
                    <small>{periodName(d.month)}</small>
                    {d.deadline && <small>Límite · {shortDate(d.deadline)}</small>}
                  </td>
                  <td>
                    <span className={'tag ' + (d.pending ? 'lilac' : remaining(d) ? 'sand' : 'mint')}>
                      {status(d)}
                    </span>
                    {!!opening(d) && <small>Saldo inicial · {num(opening(d))}</small>}
                    {!!(d.early > opening(d) || d.late) && (
                      <small>{d.early > opening(d) ? 'Anticipo' : 'Cobro posterior'}</small>
                    )}
                  </td>
                  <td className="number">{num(d.expected)}</td>
                  <td className="number">{num(d.paid)}</td>
                  <td className="number">{num(d.fine)}</td>
                  <td className="number">
                    {d.pending ? (
                      'Revisar'
                    ) : v.role === 'admin' &&
                      d.month <= nowMonth() &&
                      (!b.closed || d.month > b.closed) ? (
                      <button
                        className="link adjust-fine"
                        aria-label={'Ajustar mora de ' + label(d.unit) + ' · ' + periodName(d.month)}
                        onClick={() => adjustFine(d)}
                      >
                        {num(fineLeft(d))}
                        <Pencil size={14} />
                      </button>
                    ) : (
                      num(fineLeft(d))
                    )}
                    {d.override !== undefined && <small>Ajustada</small>}
                  </td>
                  <td className="number bold">{d.pending ? 'Revisar' : num(remaining(d))}</td>
                  {v.role === 'admin' && (
                    <td className="due-options">
                      {remaining(d) > 0 && !d.pending && (
                        <button className="link" onClick={() => register(d)}>
                          <Plus /> {feeLeft(d) ? 'Cobrar' : 'Cobrar mora'}
                        </button>
                      )}
                      {(first(d) || receipts(d).length > 0) && (
                        <button
                          className="link"
                          onClick={() => {
                            const hits = receipts(d)
                            if (hits.length === 1 && !opening(d)) edit(hits[0])
                            else select(d)
                          }}
                        >
                          {receipts(d).length || opening(d) ? 'Ver cobro' : 'Ya pagada'}
                        </button>
                      )}
                      {!first(d) && !receipts(d).length && (!remaining(d) || !!d.pending) && '—'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager count={list.length} page={page} setPage={move} />
      {selected && v.role === 'admin' && (
        <Fold
          title={'Cuota ' + label(selected.unit) + ' · ' + periodName(selected.month)}
          onClose={close}
        >
          {removing ? (
            <Form
              danger
              label="Eliminar aplicación"
              onSave={async (f) => {
                await save(
                  {
                    op: 'removeOpening',
                    building: b.id,
                    target: removing.id,
                    reason: String(f.get('reason')),
                  },
                  'Aplicación eliminada. El saldo inicial se mantiene.',
                )
                close()
              }}
            >
              <p>
                Se retirará el pago de {money(removing.amount)} de esta unidad. El saldo inicial y los
                ingresos no cambiarán.
              </p>
              <label>
                Motivo
                <input name="reason" required minLength={4} maxLength={180} />
              </label>
            </Form>
          ) : (
            <div className="stack">
              {receipts(selected).map((e) => (
                <button
                  className="secondary"
                  key={e.id}
                  onClick={() => {
                    close()
                    edit(e)
                  }}
                >
                  {shortDate(e.date)} · {e.category} · {money(e.amount)} <ChevronRight />
                </button>
              ))}
              {selected.openingCredits?.map((c) => (
                <div key={c.id} className="line">
                  <div>
                    Saldo inicial · <b>{money(c.amount)}</b>
                    {!!c.fine && <small>Mora incluida · {money(c.fine)}</small>}
                  </div>
                  {first(selected) && (
                    <button className="link red" onClick={() => remove(c)}>
                      Eliminar aplicación
                    </button>
                  )}
                </div>
              ))}
              {first(selected) && selected.paid < selected.expected && !selected.pending && (
                <Form
                  label="Aplicar sin registrar ingreso"
                  onSave={async (f) => {
                    const amount = cents(String(f.get('paid')))
                    if (
                      !Number.isSafeInteger(amount) ||
                      amount <= 0 ||
                      amount > selected.expected - selected.paid
                    )
                      throw new ApiError('Indica un importe positivo que no supere el pendiente.')
                    await save(
                      { op: 'opening', building: b.id, unit: selected.unit, amount },
                      'Cuota aplicada sin modificar la caja.',
                    )
                    close()
                  }}
                >
                  <h3>Pago anterior a la apertura</h3>
                  <p>
                    Usa esta opción si recibiste la cuota antes de abrir el libro y ya está incluida en
                    el saldo inicial. Si la registraste en Movimientos, abre ese cobro para retirarlo de
                    caja.
                  </p>
                  <label>
                    Cuota incluida en el saldo inicial (RD$)
                    <input
                      name="paid"
                      inputMode="decimal"
                      required
                      defaultValue={inputMoney(selected.expected - selected.paid)}
                    />
                  </label>
                  <label className="check">
                    <input type="checkbox" required /> Confirmo que este importe ya forma parte del saldo
                    inicial.
                  </label>
                </Form>
              )}
            </div>
          )}
        </Fold>
      )}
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
  const [mode, setMode] = useState<'detail' | 'edit' | 'void' | 'opening'>(entry ? 'detail' : 'edit')
  const [kind, change] = useState<Category>(entry?.category ?? 'Cuota')
  const [manualCategory, chooseCategory] = useState(!!entry)
  const [unit, pick] = useState(entry?.unit ?? due?.unit ?? '')
  const m =
    due?.month ??
    entry?.period ??
    (period.length === 7 ? period : today().startsWith(period) ? nowMonth() : v.from.slice(0, 7))
  const [applied, apply] = useState(m)
  const [text, describe] = useState(entry?.description ?? '')
  const [amount, setAmount] = useState(entry ? inputMoney(Math.abs(entry.amount)) : '')
  const [custom, customize] = useState(Boolean(entry))
  const [auto, setAuto] = useState(!entry && !due)
  const [dup, setDup] = useState(false),
    [allowed, allow] = useState(false)
  const [day, choose] = useState(
    entry?.date ?? (due || today().startsWith(period) || m > nowMonth() ? today() : m + '-01'),
  )
  const u = v.units.find((o) => o.id === unit)
  const [extra, setExtra] = useState<Due[]>()
  const [unavailable, setUnavailable] = useState(false)
  const localDue =
    due?.month === applied && due.unit === unit
      ? due
      : v.dues.find((d) => d.unit === unit && d.month === applied)
  const fetchAccount = Boolean(
    !entry &&
    linked(kind) &&
    unit &&
    !localDue &&
    applied &&
    applied <= nowMonth() &&
    u &&
    u.starts <= applied &&
    (!u.ends || u.ends >= applied),
  )
  useEffect(() => {
    let active = true
    setExtra(undefined)
    setUnavailable(false)
    if (fetchAccount)
      api<Due[]>({ op: 'statement', unit, building: b.id })
        .then((data) => {
          if (active) setExtra(data)
        })
        .catch(() => {
          if (active) setUnavailable(true)
        })
    return () => {
      active = false
    }
  }, [fetchAccount, unit, b.id])
  const current = localDue ?? extra?.find((d) => d.unit === unit && d.month === applied)
  const charge = unit && applied ? rateAt(v.rates, unit, applied) : 0
  const dueFine =
    current &&
    !current.pending &&
    (current.override !== undefined || !current.deadline || day > current.deadline)
      ? fineLeft(current)
      : 0
  const principal = current ? feeLeft(current) : charge
  const cat =
    !manualCategory && kind === 'Cuota' && dueFine ? (principal ? 'Cuota y mora' : 'Mora') : kind
  const isFee = linked(cat),
    canChange = v.role === 'admin' && (!b.closed || day.slice(0, 7) > b.closed)
  const proposed = cat === 'Mora' ? dueFine : cat === 'Cuota y mora' ? principal + dueFine : principal
  const reading = fetchAccount && !extra && !unavailable
  const prefill =
    !custom && isFee
      ? proposed && !current?.pending && !reading && !unavailable
        ? inputMoney(proposed)
        : ''
      : amount
  const generated = isFee ? cat + ' ' + (applied ? monthName(applied) : '') + ' ' + (u?.label || '') : ''
  const reset = () => {
    setDup(false)
    allow(false)
  }
  const eligible =
    canChange &&
    !b.closed &&
    entry?.date.slice(0, 7) === b.starts &&
    entry.period === b.starts &&
    (entry.category === 'Cuota' || (entry.category === 'Cuota y mora' && !!entry.fine))
  const label =
    mode === 'opening'
      ? 'Retirar ingreso de caja'
      : mode === 'detail'
        ? 'Detalle del movimiento'
        : mode === 'void'
          ? 'Anular movimiento'
          : entry
            ? 'Corregir movimiento'
            : 'Nuevo movimiento'
  async function submit(f: FormData) {
    const reason = String(f.get('reason') || '')
    if (reading) throw new ApiError('Espera mientras se consulta la cuenta.')
    if (mode === 'opening' && entry && eligible)
      return save(
        { op: 'correct', building: b.id, target: entry.id, entry: null, reason, inOpening: true },
        'Ingreso retirado. El pago sigue aplicado al apartamento.',
      )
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
            <>
              {!!entry.fine && (
                <div className="line">
                  Cuota<b>{money(entry.amount - entry.fine)}</b>
                </div>
              )}
              <div className="line">
                Mora<b>{entry.fine ? money(entry.fine) : 'Sin desglose'}</b>
              </div>
            </>
          )}
          {eligible && (
            <button className="secondary" onClick={() => setMode('opening')}>
              <Landmark /> Ya incluido en el saldo inicial
            </button>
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
      ) : mode === 'opening' && entry && eligible ? (
        <Form label="Retirar de caja y conservar pago" onSave={submit}>
          <h3>
            {u?.label} · {periodName(applied)}
          </h3>
          <p>
            Usa esta opción si recibiste este pago antes de abrir el libro. La cuota seguirá aplicada al
            apartamento.
          </p>
          <div className="line">
            Se retirará de ingresos<b className="red">{money(entry.amount)}</b>
          </div>
          <div className="line">
            Saldo inicial sin cambios<b>{money(b.opening)}</b>
          </div>
          <div className="line">
            Cuota aplicada<b>{money(entry.amount - (entry.fine ?? 0))}</b>
          </div>
          {!!entry.fine && (
            <div className="line">
              Mora incluida<b>{money(entry.fine)}</b>
            </div>
          )}
          <p className="caption">El movimiento original y esta corrección quedarán en el historial.</p>
          <label>
            Motivo
            <input
              name="reason"
              required
              minLength={4}
              maxLength={180}
              defaultValue="Cobro anterior a la apertura, incluido en el saldo inicial"
            />
          </label>
          <label className="check">
            <input type="checkbox" required /> Confirmo que el saldo inicial ya incluye el pago completo.
          </label>
        </Form>
      ) : (
        <Form
          onSave={submit}
          label={
            mode === 'void' ? 'Confirmar anulación' : entry ? 'Guardar corrección' : 'Guardar movimiento'
          }
          danger={mode === 'void'}
        >
          {mode === 'void' && entry && (
            <p>
              Se retirará de caja el movimiento «{entry.description}» de {money(Math.abs(entry.amount))}.
              {isFee ? ' También se quitará su aplicación al apartamento.' : ''}
            </p>
          )}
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
                      chooseCategory(false)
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
                      chooseCategory(k !== 'Cuota')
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
                    chooseCategory(true)
                    if (!entry) customize(false)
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
                        if (!entry) customize(false)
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
                        if (!entry) customize(false)
                        reset()
                      }}
                    />
                  </label>
                </div>
              )}
              <div className="pair">
                <label>
                  {cat === 'Cuota y mora' ? 'Monto total con mora (RD$)' : 'Monto (RD$)'}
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
                    key={unit + applied + dueFine}
                    placeholder="Vacío si el desglose se desconoce"
                    inputMode="decimal"
                    defaultValue={
                      entry?.fine ? inputMoney(entry.fine) : !entry && dueFine ? inputMoney(dueFine) : ''
                    }
                  />
                </label>
              )}
              {reading && <p role="status">Consultando la cuenta…</p>}
              {fetchAccount && unavailable && (
                <div className="warn">
                  No se pudo consultar la deuda. Revisa los montos antes de cobrar.
                </div>
              )}
              {isFee && !entry && current && (
                <div className="insight">
                  {current.pending
                    ? 'Hay un pago sin desglose. Revísalo antes de cobrar.'
                    : 'Pendiente de ' +
                      periodName(applied) +
                      ' · Cuota ' +
                      money(principal) +
                      ' · Mora ' +
                      money(dueFine) +
                      (current.deadline ? ' · Vencimiento ' + shortDate(current.deadline) : '')}
                </div>
              )}
              {isFee && !!charge && (!current || entry) && (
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

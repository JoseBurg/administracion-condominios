import { useEffect, useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  CalendarPlus,
  CheckCircle2,
  Plus,
  Bell,
  ArrowRight,
  Pencil,
  Trash2,
  Search,
  Download,
  RefreshCw,
  ReceiptText,
  X,
} from 'lucide-react'
import { api, ApiError } from './api.ts'
import {
  type Bill,
  type BillDraft,
  type Building,
  cents,
  expense,
  inputMoney,
  money,
  monthName,
  pad,
  periodName,
  shift,
  shortDate,
  today,
  total,
} from './model.ts'
import { billLabels, billState, byDue, calendarFile, monthlyBills, monthDays } from './payables.ts'
import { Fold, Form, type Save, Empty, errorText, ErrorBox } from './ui.tsx'
import './bills.css'
import { CalendarPanel, type CalendarModel } from './calendarPanel.tsx'

function useLocalDate() {
  const [date, set] = useState(today)
  useEffect(() => {
    const check = () => set(today())
    const timer = setInterval(check, 60000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return date
}
const sum = (rows: Bill[]) => money(total(rows, (x) => x.amount))
const count = (n: number) => n + ' cuenta' + (n === 1 ? '' : 's')
const reminders = (n: number) =>
  n === 0 ? 'El día del vencimiento' : n === 1 ? '1 día antes' : n + ' días antes'
export function BillAlert({ rows, open }: { rows: Bill[]; open: () => void }) {
  const date = useLocalDate()
  if (!rows.length) return null
  const urgent = rows.filter((r) => billState(r, date) !== 'later').sort(byDue)
  const first = urgent[0] ?? [...rows].sort(byDue)[0]
  const overdue = urgent.filter((r) => r.due < date).length
  return (
    <button type="button" className={'bill-alert panel ' + (overdue ? 'late' : '')} onClick={open}>
      <span className="symbol">
        <Bell size={19} />
      </span>
      <span>
        <b>Cuentas por pagar</b>
        <small>
          {overdue ? count(overdue) + (overdue === 1 ? ' vencida' : ' vencidas') + ' · ' : ''}
          {first.vendor} ·{' '}
          {first.due === date
            ? 'Vence hoy'
            : (first.due < date ? 'Venció el ' : 'Vence el ') + shortDate(first.due)}
        </small>
      </span>
      <span className="bill-cta">
        {urgent.length ? count(urgent.length) + ' por atender · ' + sum(urgent) : 'Ver calendario'}{' '}
        <ArrowRight />
      </span>
    </button>
  )
}
type Modal =
  | { mode: 'new' | 'export'; bill?: undefined }
  | { mode: 'detail' | 'edit' | 'remove' | 'pay'; bill: Bill }
type Filter = 'all' | 'late' | 'now' | 'soon' | 'month' | 'date' | 'paid'
type Props = {
  calendarModel?: CalendarModel
  building: Building
  rows: Bill[]
  save: Save
  refresh: () => void
  month: string
  setMonth: (month: string) => void
}
export function Payables({ building, rows, save, refresh, month, setMonth, calendarModel }: Props) {
  const date = useLocalDate()
  const [modal, show] = useState<Modal>()
  const [filter, setFilter] = useState<Filter>('all')
  const [day, pick] = useState('')
  const [search, query] = useState('')
  const [settled, record] = useState<{ month: string; rows: Bill[]; error?: string }>()
  useEffect(() => {
    let active = true
    api<Bill[]>({ op: 'paidBills', building: building.id, month })
      .then((paid) => {
        if (active) record({ month, rows: paid })
      })
      .catch((e) => {
        if (active) record({ month, rows: [], error: errorText(e) })
      })
    return () => {
      active = false
    }
  }, [building.id, month])
  const paid = settled?.month === month ? settled.rows : []
  const monthOpen = rows.filter((r) => r.due.startsWith(month))
  const calendar = [...monthOpen, ...paid]
  const groups = [
    { key: 'all', title: 'Total pendiente', icon: ReceiptText, items: rows },
    { key: 'late', title: 'Vencidas', icon: CircleAlert, items: rows.filter((r) => r.due < date) },
    { key: 'now', title: 'Vencen hoy', icon: Clock3, items: rows.filter((r) => r.due === date) },
    {
      key: 'soon',
      title: 'Por vencer',
      icon: Bell,
      items: rows.filter((r) => billState(r, date) === 'soon'),
    },
  ] as const
  const selected = groups.find((g) => g.key === filter)
  const list =
    selected?.items ??
    (filter === 'date' ? calendar.filter((r) => r.due === day) : filter === 'paid' ? paid : monthOpen)
  const visible = list
    .filter((r) =>
      (r.vendor + ' ' + r.concept + ' ' + r.category)
        .toLocaleLowerCase('es')
        .includes(search.trim().toLocaleLowerCase('es')),
    )
    .sort(byDue)
  const start = (new Date(month + '-01T00:00:00Z').getUTCDay() + 6) % 7
  const future = rows.filter((b) => b.due >= date)
  const select = (f: Filter) => {
    setFilter(f)
    query('')
  }
  function move(next: string) {
    setMonth(next)
    select(filter === 'paid' ? 'paid' : 'month')
  }
  const heading =
    filter === 'date'
      ? shortDate(day)
      : filter === 'month'
        ? 'Pendientes de ' + monthName(month)
        : filter === 'paid'
          ? 'Pagadas · ' + periodName(month)
          : filter === 'all'
            ? 'Todas las pendientes'
            : selected?.title
  const [mobileList, setMobileList] = useState(false)
  function chooseDay(key: string) {
    pick(key)
    select('date')
    setMobileList(true)
  }
  useEffect(() => {
    if (mobileList && window.matchMedia('(max-width: 900px)').matches)
      document.getElementById('bill-list')?.scrollIntoView({ block: 'start' })
    if (mobileList) setMobileList(false)
  }, [mobileList])
  return (
    <>
      <div className="page-title bill-heading">
        <div>
          <h1>Cuentas por pagar</h1>
          <p>
            {building.name} · Al {shortDate(date)}
          </p>
        </div>
        <div className="actions">
          <button className="icon" aria-label="Actualizar cuentas" onClick={refresh}>
            <RefreshCw />
          </button>
          <button
            className="secondary"
            disabled={!future.length}
            onClick={() => show({ mode: 'export' })}
          >
            <CalendarPlus />
            Exportar calendario
          </button>
          <button className="primary" onClick={() => show({ mode: 'new' })}>
            <Plus />
            Nueva cuenta
          </button>
        </div>
      </div>
      <div className="bill-summary">
        {groups.map(({ key, title, icon: Icon, items }) => (
          <button
            key={key}
            className={'panel bill-stat ' + key}
            aria-pressed={filter === key}
            onClick={() => {
              select(key)
              setMobileList(true)
            }}
          >
            <span>
              <Icon />
              {title}
            </span>
            <strong>{sum(items)}</strong>
            <small>{count(items.length)}</small>
          </button>
        ))}
      </div>
      <div className="bill-layout">
        <section className="panel bill-calendar" aria-label="Calendario de vencimientos">
          <div className="card-title">
            <h2>{periodName(month)}</h2>
            <div className="actions">
              <button
                className="icon"
                aria-label="Mes anterior"
                disabled={month === '2000-01'}
                onClick={() => move(shift(month, -1))}
              >
                <ChevronLeft />
              </button>
              <button
                className="link"
                onClick={() => {
                  setMonth(date.slice(0, 7))
                  chooseDay(date)
                }}
              >
                Hoy
              </button>
              <button
                className="icon"
                aria-label="Mes siguiente"
                disabled={month === '2099-12'}
                onClick={() => move(shift(month, 1))}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="month-grid">
            {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((l) => (
              <span className="dow" key={l}>
                {l}
              </span>
            ))}
            {Array.from({ length: monthDays(month) }, (_, i) => {
              const key = month + '-' + pad(i + 1)
              const due = calendar.filter((b) => b.due === key)
              const states = [...new Set(due.map((r) => billState(r, date)))]
              const active = filter === 'date' && day === key
              return (
                <button
                  key={key}
                  style={i === 0 ? { gridColumnStart: start + 1 } : undefined}
                  aria-label={shortDate(key) + ' · ' + count(due.length)}
                  aria-pressed={active}
                  aria-current={key === date ? 'date' : undefined}
                  className={due.length ? 'has-bills' : ''}
                  onClick={() => chooseDay(key)}
                >
                  {i + 1}
                  <span className="day-marks">
                    {states.map((s) => (
                      <i key={s} className={'bill-mark ' + s} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="bill-key">
            {(['late', 'now', 'soon', 'later', 'paid'] as const).map((s) => (
              <span key={s}>
                <i className={'bill-mark ' + s} />
                {billLabels[s]}
              </span>
            ))}
          </div>
          <button
            className="month-link"
            onClick={() => {
              select('month')
              setMobileList(true)
            }}
          >
            <CalendarDays />
            <span>
              Pendientes de {monthName(month)}
              <small>{count(monthOpen.length)}</small>
            </span>
            <b>{sum(monthOpen)}</b>
            <ChevronRight />
          </button>
          <p className="caption">
            Los avisos aparecen en Resumen según los días de anticipación de cada cuenta.
          </p>
          <CalendarPanel name={building.name} model={calendarModel} />
        </section>
        <section className="panel bill-list" id="bill-list" aria-label="Agenda de pagos">
          <div className="card-title">
            <h2 aria-live="polite">{heading}</h2>
            <div className="tabs">
              <button aria-pressed={filter !== 'paid'} onClick={() => select('all')}>
                Pendientes
              </button>
              <button aria-pressed={filter === 'paid'} onClick={() => select('paid')}>
                Pagadas
              </button>
            </div>
          </div>
          {filter === 'paid' && (
            <p className="caption">
              Según el mes de vencimiento. El gasto se registra en la fecha de pago.
            </p>
          )}
          <div className="bill-tools">
            <label className="search">
              <Search />
              <input
                aria-label="Buscar cuenta"
                type="search"
                placeholder="Buscar proveedor, concepto o categoría"
                value={search}
                onChange={(e) => query(e.target.value)}
              />
            </label>
            {filter !== 'all' && (
              <button className="link" onClick={() => select('all')}>
                <X />
                Ver todas
              </button>
            )}
          </div>
          {settled?.month === month && settled.error && (
            <ErrorBox>
              {settled.error}
              <button className="link" onClick={refresh}>
                Actualizar cuentas
              </button>
            </ErrorBox>
          )}
          {filter === 'paid' && settled?.month !== month ? (
            <p role="status">Consultando pagos…</p>
          ) : visible.length ? (
            <div className="bill-rows">
              {visible.map((bill) => {
                const status = billState(bill, date)
                return (
                  <button
                    key={bill.id}
                    className="bill-row"
                    onClick={() => show({ mode: 'detail', bill })}
                  >
                    <span className="bill-day">
                      <b>{+bill.due.slice(-2)}</b>
                      {monthName(bill.due).slice(0, 3)}
                    </span>
                    <span className="bill-vendor">
                      <b>{bill.vendor}</b>
                      <small>{bill.concept}</small>
                      <small>
                        {bill.paidOn
                          ? 'Vencimiento ' +
                            shortDate(bill.due) +
                            ' · Pago del ' +
                            shortDate(bill.paidOn)
                          : (status === 'late' ? 'Venció el ' : 'Vence el ') + shortDate(bill.due)}
                      </small>
                    </span>
                    <span className="bill-amount">
                      <b>{money(bill.amount)}</b>
                      <span className={'tag bill-status ' + status}>{billLabels[status]}</span>
                    </span>
                    <ChevronRight />
                  </button>
                )
              })}
            </div>
          ) : (
            <Empty>
              {search
                ? 'Sin coincidencias.'
                : filter === 'paid'
                  ? 'Sin pagos para este mes de vencimiento.'
                  : filter === 'all'
                    ? 'No hay cuentas pendientes.'
                    : 'No hay cuentas en esta selección.'}
              {!search && filter !== 'paid' && (
                <button className="link" onClick={() => show({ mode: 'new' })}>
                  <Plus />
                  Programar una cuenta
                </button>
              )}
            </Empty>
          )}
        </section>
      </div>
      {modal && (
        <BillDialog
          modal={modal}
          show={show}
          building={building}
          date={date}
          future={future}
          save={save}
          setMonth={setMonth}
          initialDue={filter === 'date' ? day : month === date.slice(0, 7) ? date : month + '-01'}
        />
      )}
    </>
  )
}

function BillDialog({
  modal,
  show,
  building,
  date,
  save,
  setMonth,
  initialDue,
  future,
}: {
  modal: Modal
  show: (state?: Modal) => void
  building: Building
  date: string
  save: Save
  setMonth: (month: string) => void
  initialDue: string
  future: Bill[]
}) {
  const { bill, mode } = modal
  const titles = {
    new: 'Nueva cuenta por pagar',
    edit: 'Editar cuenta',
    remove: 'Retirar cuenta',
    detail: 'Detalle de cuenta',
    pay: 'Registrar pago',
    export: 'Exportar calendario',
  }
  const [repeat, setRepeat] = useState(1)
  const close = () => show()
  const id = building.id
  function exportFile() {
    const url = URL.createObjectURL(
      new Blob([calendarFile(building.name, future, date)], { type: 'text/calendar;charset=utf-8' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'vencimientos-' + date + '.ics'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    close()
  }
  async function submit(fields: FormData) {
    const amount = cents(String(fields.get('amount')))
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 99999999999)
      throw new ApiError('Ingresa un monto positivo con dos decimales como máximo.')
    const draft: BillDraft = {
      id: bill?.id ?? crypto.randomUUID(),
      vendor: String(fields.get('vendor')).trim(),
      concept: String(fields.get('concept')).trim(),
      category: fields.get('category') as BillDraft['category'],
      due: String(fields.get('due')),
      notice: Number(fields.get('notice')),
      amount,
    }
    if (!draft.vendor || draft.concept.length < 2)
      throw new ApiError('Completa el proveedor y el concepto.')
    if (bill) await save({ op: 'editBill', building: id, bill: draft }, 'Cuenta actualizada.')
    else
      await save(
        { op: 'addBills', building: id, bills: monthlyBills(draft, repeat) },
        repeat === 1 ? 'Cuenta programada.' : repeat + ' cuentas programadas.',
      )
    setMonth(draft.due.slice(0, 7))
    close()
  }
  return (
    <Fold title={titles[mode]} onClose={close}>
      {mode === 'export' ? (
        <div className="stack">
          <p>
            Descarga {count(future.length)} con vencimiento desde hoy e importa el archivo .ics en tu
            calendario personal.
          </p>
          <p className="caption">
            Los eventos incluyen proveedor, concepto y condominio. Se programan a las 9:00 a. m. de Santo
            Domingo, con avisos según cada cuenta si tu calendario los admite. Los cambios posteriores en
            Pórtico no se sincronizan.
          </p>
          <button className="primary" onClick={exportFile}>
            <Download />
            Descargar .ics
          </button>
        </div>
      ) : mode === 'new' || mode === 'edit' ? (
        <Form onSave={submit} label={bill ? 'Guardar cambios' : 'Guardar cuenta'}>
          <label>
            Proveedor
            <input
              required
              maxLength={60}
              name="vendor"
              defaultValue={bill?.vendor}
              placeholder="Ej. Edeeste"
            />
          </label>
          <label>
            Concepto
            <input
              required
              minLength={2}
              maxLength={80}
              name="concept"
              defaultValue={bill?.concept}
              placeholder="Servicio, factura o referencia"
            />
          </label>
          <div className="pair">
            <label>
              Categoría
              <select name="category" defaultValue={bill?.category ?? ''} required>
                <option value="" disabled>
                  Seleccionar
                </option>
                {expense.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Monto (RD$)
              <input
                inputMode="decimal"
                name="amount"
                required
                defaultValue={bill ? inputMoney(bill.amount) : ''}
                placeholder="0.00"
              />
            </label>
          </div>
          <div className="pair">
            <label>
              Fecha de vencimiento
              <input
                required
                name="due"
                type="date"
                min="2000-01-01"
                max="2099-12-31"
                defaultValue={bill?.due ?? initialDue}
              />
            </label>
            <label>
              Aviso previo (días)
              <input
                type="number"
                min={0}
                max={30}
                required
                name="notice"
                defaultValue={bill?.notice ?? 7}
              />
            </label>
          </div>
          {!bill && (
            <label>
              Repetición
              <select value={repeat} onChange={(e) => setRepeat(+e.target.value)}>
                <option value="1">Una sola vez</option>
                {[2, 3, 6, 12].map((n) => (
                  <option key={n} value={n}>
                    Mensual durante {n} meses
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="caption">
            {repeat > 1
              ? 'Se crean ' +
                repeat +
                ' cuentas independientes desde la fecha indicada. Si el día no existe, se usa el último del mes. '
              : ''}
            El saldo cambia cuando registras el pago.
          </p>
        </Form>
      ) : (
        bill && (
          <div className="stack">
            <div className="bill-detail">
              <small>{bill.category}</small>
              <h3>{bill.vendor}</h3>
              <p>{bill.concept}</p>
              <strong>{money(bill.amount)}</strong>
            </div>
            <div className="line">
              Vencimiento<b>{shortDate(bill.due)}</b>
            </div>
            {mode === 'pay' ? (
              <Form
                label="Confirmar pago"
                onSave={async (f) => {
                  await save(
                    {
                      op: 'payBill',
                      building: id,
                      target: bill.id,
                      amount: bill.amount,
                      date: String(f.get('paid')),
                    },
                    'Pago registrado en Movimientos.',
                  )
                  setMonth(bill.due.slice(0, 7))
                  close()
                }}
              >
                <label>
                  Fecha de pago
                  <input
                    name="paid"
                    type="date"
                    required
                    defaultValue={date}
                    min={(building.closed ? shift(building.closed, 1) : building.starts) + '-01'}
                    max={date}
                  />
                </label>
                <p className="insight">
                  Se registrará un gasto de {money(bill.amount)} en {bill.category}. Confirma solo si ya
                  realizaste el pago y aún no lo anotaste en Movimientos.
                </p>
              </Form>
            ) : mode === 'remove' ? (
              <Form
                danger
                label="Confirmar retiro"
                onSave={async () => {
                  await save({ op: 'removeBill', building: id, target: bill.id }, 'Cuenta retirada.')
                  close()
                }}
              >
                <p>
                  Se retirará solo este vencimiento. El cambio quedará en el historial y el saldo se
                  mantendrá igual.
                </p>
              </Form>
            ) : bill.paidOn ? (
              <>
                <div className="insight">
                  <CheckCircle2 />
                  Pagada el {shortDate(bill.paidOn)}
                </div>
                <p className="caption">
                  Para revertir el pago, abre el gasto en Movimientos y selecciona Anular.
                </p>
              </>
            ) : (
              <>
                <div className="line">
                  Aviso<b>{reminders(bill.notice)}</b>
                </div>
                <div className="actions">
                  <button className="link red" onClick={() => show({ mode: 'remove', bill })}>
                    <Trash2 />
                    Retirar
                  </button>
                  <button className="secondary" onClick={() => show({ mode: 'edit', bill })}>
                    <Pencil />
                    Editar
                  </button>
                  <button className="primary" onClick={() => show({ mode: 'pay', bill })}>
                    <CheckCircle2 />
                    Registrar pago
                  </button>
                </div>
              </>
            )}
          </div>
        )
      )}
    </Fold>
  )
}

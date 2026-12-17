import { useEffect, useRef, useState, type ReactNode, type FormEvent } from 'react'
import {
  X,
  Check,
  Building2,
  CalendarDays,
  ChevronDown,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  ChevronLeft,
  ChevronRight,
  Inbox,
  AlertCircle,
} from 'lucide-react'
import {
  money,
  num,
  months,
  pad,
  nowMonth,
  periodName,
  summarize,
  type Building,
  type View,
} from './model.ts'
import type { Command } from '../worker/schema.ts'
import { ApiError } from './api.ts'
export type Save = (cmd: Command, message: string) => Promise<void>
export const errorText = (err: unknown) =>
  err instanceof ApiError
    ? err.message
    : 'Se perdió la conexión. Actualiza los datos antes de volver a intentarlo.'
export function Logo() {
  return (
    <div className="brand">
      <img src={import.meta.env.BASE_URL + 'marca.svg'} width="34" height="34" alt="" />
      Pórtico
    </div>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={26} />
      {children}
    </div>
  )
}
export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="warn">
      <AlertCircle size={17} />
      {children}
    </div>
  )
}
export function CardTitle({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <div className="card-title">
      <h2>{children}</h2>
      {end}
    </div>
  )
}
export function Fold({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const d = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = d.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={d}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      aria-labelledby="overlay-title"
    >
      <div className="dialog-head">
        <h2 id="overlay-title">{title}</h2>
        <button aria-label="Cerrar ventana" onClick={onClose} className="icon">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Form({
  children,
  onSave,
  label = 'Guardar',
  danger = false,
  footer,
}: {
  children: ReactNode
  onSave: (f: FormData) => Promise<void>
  label?: string
  danger?: boolean
  footer?: ReactNode
}) {
  const [busy, setBusy] = useState(false),
    [err, setErr] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setErr('')
    try {
      await onSave(new FormData(e.currentTarget))
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="fields">
      {children}
      {err && <ErrorBox>{err}</ErrorBox>}
      <div className="form-end">
        {footer}
        <button className={danger ? 'danger' : 'primary'} disabled={busy} type="submit">
          <Check size={17} />
          {busy ? 'Guardando…' : label}
        </button>
      </div>
    </form>
  )
}
export function Pager({
  page,
  setPage,
  count,
  size = 10,
}: {
  page: number
  setPage: (n: number) => void
  count: number
  size?: number
}) {
  if (count <= size) return null
  return (
    <div className="pager">
      <span>
        {page * size + 1} – {Math.min((page + 1) * size, count)} de {count}
      </span>
      <button className="icon" aria-label="Anterior" disabled={!page} onClick={() => setPage(page - 1)}>
        <ChevronLeft />
      </button>
      <button
        className="icon"
        aria-label="Siguiente"
        disabled={(page + 1) * size >= count}
        onClick={() => setPage(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  )
}
export function Period({
  value,
  change,
  b,
}: {
  value: string
  change: (p: string) => void
  b: Building
}) {
  const y = +value.slice(0, 4),
    yearly = value.length === 4
  const first = +b.starts.slice(0, 4),
    last = Math.min(2099, Math.max(+nowMonth().slice(0, 4) + 2, first + 2, y))
  return (
    <div className="period">
      <CalendarDays size={17} />
      <select
        aria-label="Mes"
        value={yearly ? '' : value.slice(-2)}
        onChange={(e) => change(String(y) + (e.target.value ? '-' + e.target.value : ''))}
      >
        <option value="">Todo el año</option>
        {months.map((s, i) => (
          <option key={s} value={pad(i + 1)} disabled={y + '-' + pad(i + 1) < b.starts}>
            {s.slice(0, 1).toUpperCase() + s.slice(1)}
          </option>
        ))}
      </select>
      <select
        aria-label="Año"
        value={y}
        onChange={(e) => {
          const p = e.target.value + value.slice(4)
          change(!yearly && p < b.starts ? b.starts : p)
        }}
      >
        {Array.from({ length: last - first + 1 }, (_, i) => (
          <option key={i}>{last - i}</option>
        ))}
      </select>
    </div>
  )
}
export function Buildings({
  list,
  selected,
  choose,
}: {
  list: Building[]
  selected: Building
  choose: (v: string) => void
}) {
  return (
    <label className="buildings">
      <Building2 size={18} />
      <select aria-label="Condominio" value={selected.id} onChange={(e) => choose(e.target.value)}>
        {list.map((b) => (
          <option value={b.id} key={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  )
}
export function Kpis({ v }: { v: View }) {
  const { incoming, outgoing, closing } = summarize(v)
  return (
    <div className="kpis">
      {[
        [closing, 'Saldo al corte'],
        [incoming, 'Ingresos'],
        [outgoing, 'Gastos'],
      ].map(([n, label], i) => {
        const Icon = [Wallet, ArrowDownLeft, ArrowUpRight][i]
        return (
          <div key={label} className={'panel kpi k' + i}>
            <div className="klabel">
              <span className="round">
                <Icon size={17} />
              </span>
              {label}
            </div>
            <strong className={Math.abs(+n) > 99999999 ? 'smaller' : ''}>
              <small>{+n < 0 ? '−' : ''}RD$</small> {num(Math.abs(+n))}
            </strong>
            <span className="muted">
              {i
                ? incoming && i === 2
                  ? Math.round((outgoing / incoming) * 100) + '% de los ingresos'
                  : periodName(v.from.slice(0, 7)) +
                    (v.from.slice(0, 7) === v.until.slice(0, 7)
                      ? ''
                      : ' – ' + periodName(v.until.slice(0, 7)))
                : 'Saldo inicial  ' + money(v.opening)}
            </span>
          </div>
        )
      })}
    </div>
  )
}
export function download(rows: (string | number)[][], file: string) {
  const q = (s: string | number) =>
    '"' +
    (typeof s === 'string' && /^[\s]*[=+@\-\t\r]/.test(s) ? "'" : '') +
    String(s).replaceAll('"', '""') +
    '"'
  const blob = new Blob(['\uFEFF', rows.map((r) => r.map(q).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const a = document.createElement('a')
  a.download = file + '.csv'
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

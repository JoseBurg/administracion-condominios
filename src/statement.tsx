import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Share2, Printer } from 'lucide-react'
import { api, ApiError } from './api.ts'
import { outstanding, reminder } from './arrears.ts'
import {
  type Due,
  type Unit,
  type Building,
  periodName,
  today,
  shortDate,
  remaining,
  money,
  feeLeft,
  fineLeft,
  total,
  cents,
  inputMoney,
} from './model.ts'
import { Fold, Form, Empty, ErrorBox, errorText, type Save } from './ui.tsx'

export function Account({
  units,
  b,
  initial,
  close,
  register,
}: {
  units: Unit[]
  b: Building
  initial: string
  close: () => void
  register: (d: Due) => void
}) {
  const [id, pick] = useState(initial || (units.length === 1 ? units[0].id : ''))
  const unit = units.find((u) => u.id === id)
  return (
    <Fold title="Estado de cuenta" onClose={close} wide>
      <div className="statement stack">
        <div className="account-heading">
          <div>
            <h3>{b.name}</h3>
            <small>Saldos al {shortDate(today())} · Todos los meses hasta hoy</small>
          </div>
          <label className="noprint">
            Apartamento
            <select value={id} onChange={(e) => pick(e.target.value)}>
              <option value="">Seleccionar</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {unit ? (
          <AccountInfo
            key={unit.id}
            b={b}
            u={unit}
            collect={(d) => {
              close()
              register(d)
            }}
          />
        ) : (
          <Empty>Elige un apartamento para ver solo sus cuentas pendientes.</Empty>
        )}
      </div>
    </Fold>
  )
}
function AccountInfo({ b, u, collect }: { b: Building; u: Unit; collect: (d: Due) => void }) {
  const [rows, set] = useState<Due[]>(),
    [error, fail] = useState(''),
    [note, notify] = useState('')
  const [attempt, retry] = useState(0)
  const cutoff = today()
  useEffect(() => {
    let active = true
    api<Due[]>({ op: 'statement', building: b.id, unit: u.id })
      .then((data) => {
        if (active) set(data)
      })
      .catch((e) => {
        if (active) fail(errorText(e))
      })
    return () => {
      active = false
    }
  }, [b.id, u.id, attempt])
  if (error)
    return (
      <>
        <ErrorBox>{error}</ErrorBox>
        <button
          className="secondary"
          onClick={() => {
            fail('')
            retry(attempt + 1)
          }}
        >
          Reintentar
        </button>
      </>
    )
  if (!rows) return <p role="status">Consultando los pagos del apartamento…</p>
  const items = outstanding(rows, u.id, cutoff)
  if (!items.length)
    return <Empty>El apartamento {u.label} no tiene cuentas pendientes en los meses disponibles.</Empty>
  const text = reminder(b.name, u, items, cutoff)
  const charges = items.filter((d) => !d.pending)
  const sum = total(charges, remaining)
  const title = 'Estado de cuenta · ' + b.name + ' · ' + u.label
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      notify('Recordatorio copiado. Puedes pegarlo en WhatsApp o en un correo.')
    } catch {
      notify('Selecciona y copia el texto del recordatorio.')
    }
  }
  async function share() {
    try {
      await navigator.share({ title, text })
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        notify('Copia el texto para compartirlo desde otra aplicación.')
    }
  }
  function print() {
    const original = document.title
    document.title = title
    try {
      window.print()
    } finally {
      document.title = original
    }
  }
  const details = (
    <>
      <div className="account-total">
        <div>
          <small>
            Apartamento {u.label} · {text ? 'Total pendiente' : 'Subtotal confirmado'}
          </small>
          <strong>{money(sum)}</strong>
        </div>
        <div>
          <small>Cuotas pendientes</small>
          <b>{money(total(charges, feeLeft))}</b>
        </div>
        <div>
          <small>Moras pendientes</small>
          <b>{money(total(charges, fineLeft))}</b>
        </div>
      </div>
      <div className="account-list">
        {items.map((d) => (
          <div className="account-row" key={d.month}>
            <div>
              <b>{periodName(d.month)}</b>
              <small>
                {d.pending
                  ? 'Pago por desglosar'
                  : !feeLeft(d)
                    ? 'Solo mora'
                    : d.deadline
                      ? (d.deadline < cutoff ? 'Venció el ' : 'Vence el ') + shortDate(d.deadline)
                      : 'Sin vencimiento'}
              </small>
            </div>
            {d.pending ? (
              <span className="tag tone-slate">Revisar · {money(d.pending)}</span>
            ) : (
              <>
                <div>
                  <small>Cuota pendiente</small>
                  {money(feeLeft(d))}
                </div>
                <div>
                  <small>Mora pendiente</small>
                  {money(fineLeft(d))}
                </div>
                <b>{money(remaining(d))}</b>
                {b.role === 'admin' && (
                  <button className="link noprint" onClick={() => collect(d)}>
                    Cobrar
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </>
  )
  return (
    <>
      {details}
      {text &&
        createPortal(
          <article className="account-print">
            <h1>{b.name}</h1>
            <h2>Estado de cuenta · Apartamento {u.label}</h2>
            <p>Pendientes al {shortDate(cutoff)} · Pesos dominicanos</p>
            {details}
            <p>
              Si ya realizó el pago, le agradeceremos compartir el comprobante con la administración.
            </p>
          </article>,
          document.body,
        )}
      {!text ? (
        <div className="warn">
          Hay pagos de cuota y mora sin desglose. Se excluyen del subtotal. Revisa esos meses antes de
          compartir el recordatorio.
        </div>
      ) : (
        <div className="stack noprint">
          <label>
            Vista previa del recordatorio
            <textarea
              value={text}
              readOnly
              rows={Math.min(14, items.length + 9)}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <div className="actions">
            <button onClick={print} className="secondary">
              <Printer /> Guardar PDF
            </button>
            {typeof navigator.share === 'function' && (
              <button className="secondary" onClick={share}>
                <Share2 /> Compartir
              </button>
            )}
            <button className="primary" onClick={copy}>
              <Copy /> Copiar recordatorio
            </button>
          </div>
          {note && (
            <p role="status" className="insight">
              {note}
            </p>
          )}
        </div>
      )}
    </>
  )
}

export function AdjustFine({
  b,
  d,
  label,
  save,
  close,
}: {
  b: Building
  d: Due
  label: string
  save: Save
  close: () => void
}) {
  const [automatic, reset] = useState(false)
  return (
    <Fold title="Ajustar mora del mes" onClose={close}>
      <Form
        label="Guardar ajuste"
        onSave={async (f) => {
          const amount = automatic ? null : cents(String(f.get('charge')))
          if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0))
            throw new ApiError('Revisa el monto de la mora.')
          await save(
            {
              op: 'setFine',
              building: b.id,
              unit: d.unit,
              month: d.month,
              amount,
              reason: String(f.get('reason')),
            },
            'Mora actualizada. La caja no cambia.',
          )
          close()
        }}
      >
        <h3>
          {label} · {periodName(d.month)}
        </h3>
        <div className="line">
          Mora cobrada<b>{money(d.fine)}</b>
        </div>
        {d.override !== undefined && (
          <label className="check">
            <input type="checkbox" checked={automatic} onChange={(e) => reset(e.target.checked)} />
            Volver al cálculo automático
          </label>
        )}
        {!automatic && (
          <>
            <label>
              Mora total del mes (RD$)
              <input
                name="charge"
                inputMode="decimal"
                required
                defaultValue={inputMoney(d.assessed ?? 0)}
              />
            </label>
            <p>
              Este importe sustituye el cálculo de este mes. Se descontará la mora ya cobrada. Indica 0
              para exonerarla.
            </p>
          </>
        )}
        <label>
          Motivo del ajuste
          <input
            required
            minLength={4}
            maxLength={180}
            name="reason"
            placeholder="Motivo para el historial de administración"
          />
        </label>
      </Form>
    </Fold>
  )
}

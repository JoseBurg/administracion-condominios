import { useState } from 'react'
import { Plus, ChevronRight, Lock, ShieldCheck, Pencil, UserPlus } from 'lucide-react'
import {
  cents,
  inputMoney,
  money,
  nowMonth,
  periodName,
  rateAt,
  shift,
  type Building,
  type Member,
  type Unit,
  type View,
} from './model.ts'
import { Empty, Fold, Form, CardTitle, type Save } from './ui.tsx'
import { ApiError } from './api.ts'
import { termsAt } from './arrears.ts'
const field = (f: FormData, k: string) => String(f.get(k) || '').trim()
const positive = (s: string) => {
  const n = cents(s)
  if (!Number.isFinite(n) || n <= 0) throw new ApiError('La cuota debe ser mayor que cero.')
  return n
}
function readTerms(f: FormData) {
  if (!f.has('configureTerms')) return {}
  const day = Number(field(f, 'day')),
    bps = cents(field(f, 'percentage').replace(',', '.'))
  if (!Number.isInteger(day) || day < 1 || day > 31 || !Number.isInteger(bps) || bps < 0 || bps > 10000)
    throw new ApiError('Usa un día entre 1 y 31 y un porcentaje entre 0 y 100 con hasta dos decimales.')
  return { terms: { day, bps, since: field(f, 'effective') || field(f, 'starts') } }
}
function BillingRule({ unit, b }: { unit?: Unit; b: Building }) {
  const [active, toggle] = useState(false)
  const month = nowMonth()
  const min = [unit?.starts ?? b.starts, b.closed ? shift(b.closed, 1) : b.starts].sort().at(-1)!
  const existing = unit ? termsAt(unit, month) : undefined
  const versions = Object.entries(unit?.terms ?? {}).sort(([a], [b]) => b.localeCompare(a))
  const defaults = existing ?? versions[0]?.[1]
  if (unit?.ends && unit.ends < min) return null
  return (
    <section className="terms">
      <h3>Vencimiento y mora</h3>
      {versions.map(([k, r]) => (
        <small key={k}>
          Desde {periodName(k)} · día {r.day} · {r.bps / 100}% sobre la cuota completa
        </small>
      ))}
      <label className="check">
        <input
          type="checkbox"
          name="configureTerms"
          checked={active}
          onChange={(e) => toggle(e.target.checked)}
        />
        {versions.length ? 'Cambiar la regla' : 'Fijar fecha límite y porcentaje'}
      </label>
      {active ? (
        <>
          <div className="pair">
            <label>
              Día límite de pago
              <input
                type="number"
                required
                name="day"
                min="1"
                max="31"
                placeholder="Ej. 15"
                defaultValue={defaults?.day}
              />
            </label>
            <label>
              Mora (%)
              <input
                required
                inputMode="decimal"
                name="percentage"
                placeholder="Ej. 5"
                defaultValue={defaults ? String(defaults.bps / 100) : ''}
              />
            </label>
          </div>
          {unit && (
            <label>
              Aplicar desde
              <input
                name="effective"
                type="month"
                required
                min={min}
                max={unit.ends ?? undefined}
                defaultValue={unit.ends && unit.ends < month ? unit.ends : month < min ? min : month}
              />
            </label>
          )}
          <p>
            Si queda saldo al terminar el día límite, se cobra una sola mora sobre la cuota completa,
            aunque haya abonos. En meses más cortos se usa el último día. Usa 0% para desactivar la mora.
          </p>
          <p>
            {unit
              ? 'La regla sustituye la del mismo mes y recalcula desde la fecha elegida.'
              : 'La regla se aplica desde la primera cuota, incluso si el mes ya pasó.'}
          </p>
        </>
      ) : (
        !versions.length && <small>Sin una regla, la mora solo se registra manualmente.</small>
      )}
    </section>
  )
}
export function NewBuilding({ save, close }: { save: Save; close: () => void }) {
  return (
    <Fold title="Nuevo condominio" onClose={close}>
      <Form
        label="Crear condominio"
        onSave={(f) =>
          save(
            {
              op: 'create',
              name: field(f, 'name'),
              address: field(f, 'address'),
              opening: cents(field(f, 'opening')),
              starts: field(f, 'starts'),
              amount: positive(field(f, 'amount')),
            },
            'Condominio creado.',
          )
        }
      >
        <label>
          Nombre
          <input required minLength={2} maxLength={90} name="name" placeholder="Residencial…" />
        </label>
        <label>
          Dirección
          <input name="address" maxLength={180} />
        </label>
        <label>
          Inicio de la contabilidad
          <input name="starts" type="month" required defaultValue={nowMonth()} max={nowMonth()} />
        </label>
        <div className="pair">
          <label>
            Saldo inicial (RD$)
            <input name="opening" required inputMode="decimal" defaultValue="0.00" />
          </label>
          <label>
            Cuota base (RD$)
            <input name="amount" required inputMode="decimal" placeholder="0.00" />
          </label>
        </div>
        <p className="caption">
          El saldo inicial corresponde al día anterior al inicio de la contabilidad. Define las
          excepciones por apartamento en Configuración.
        </p>
      </Form>
    </Fold>
  )
}
type Tab = 'Unidades' | 'Cuotas' | 'Accesos' | 'General' | 'Historial'
type Modal = 'rate' | 'unit' | 'member' | 'close' | 'revoke' | 'change'
const actions: Record<string, string> = {
  create: 'Alta del condominio',
  rename: 'Edición del condominio',
  unit: 'Alta de unidad',
  changeUnit: 'Edición de unidad',
  rate: 'Actualización de tarifa',
  setFine: 'Ajuste de mora del mes',
  grant: 'Asignación de permisos',
  revoke: 'Retiro de permisos',
  post: 'Registro de movimientos',
  addBills: 'Programación de cuentas por pagar',
  editBill: 'Edición de cuenta por pagar',
  removeBill: 'Retiro de cuenta pendiente',
  payBill: 'Pago de cuenta y registro del gasto',
  correct: 'Corrección o anulación',
  opening: 'Cuota pagada en el saldo inicial',
  moveOpening: 'Cobro retirado de caja por estar en el saldo inicial',
  removeOpening: 'Aplicación del saldo inicial eliminada',
  close: 'Cierre de caja',
}
export function Settings({ v, b, save, email }: { v: View; b: Building; save: Save; email: string }) {
  const [tab, select] = useState<Tab>('Unidades')
  const [modal, show] = useState<Modal | null>(null)
  const [unit, pick] = useState<Unit | undefined>()
  const [member, choose] = useState<Member | undefined>()
  const [isAdmin, admin] = useState(false)
  const initial = [b.starts, nowMonth()].sort().at(-1)!
  const building = b.id
  const label = (id: string | null) => v.units.find((u) => u.id === id)?.label ?? 'General'
  const close = () => show(null)
  const commit: Save = async (cmd, msg) => {
    await save(cmd, msg)
    close()
  }
  const addRate = (u?: Unit) => {
    pick(u)
    show('rate')
  }
  const editMember = (m?: Member) => {
    choose(m)
    admin(m?.role === 'admin')
    show('member')
  }
  return (
    <section className="panel settings">
      <div className="tabs">
        {(['Unidades', 'Cuotas', 'Accesos', 'General', 'Historial'] as Tab[]).map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => select(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Unidades' && (
        <>
          <CardTitle
            end={
              <button className="secondary" onClick={() => show('unit')}>
                <Plus />
                Nueva unidad
              </button>
            }
          >
            Apartamentos
          </CardTitle>
          {!v.units.length ? (
            <Empty>Agrega la primera unidad del condominio.</Empty>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Unidad</th>
                    <th>Vigencia</th>
                    <th className="number">Cuota vigente</th>
                    <th>Vencimiento y mora</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {v.units.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <b>{u.label}</b>
                      </td>
                      <td>
                        {periodName(u.starts)}
                        {u.ends ? ' – ' + periodName(u.ends) : ''}
                      </td>
                      <td className="number">
                        {u.starts > initial || (u.ends && u.ends < initial)
                          ? '—'
                          : money(rateAt(v.rates, u.id, initial))}
                      </td>
                      <td>
                        {termsAt(u, initial)
                          ? 'Día ' +
                            termsAt(u, initial)!.day +
                            ' · ' +
                            termsAt(u, initial)!.bps / 100 +
                            '%'
                          : Object.keys(u.terms ?? {}).length
                            ? 'Programado'
                            : 'Sin regla'}
                      </td>
                      <td>
                        <div className="actions">
                          <button className="link" onClick={() => addRate(u)}>
                            Tarifa
                          </button>
                          <button
                            aria-label={'Editar ' + u.label}
                            className="icon"
                            onClick={() => {
                              pick(u)
                              show('change')
                            }}
                          >
                            <Pencil />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {tab === 'Cuotas' && (
        <>
          <CardTitle
            end={
              <button className="secondary" onClick={() => addRate()}>
                <Plus />
                Nueva tarifa
              </button>
            }
          >
            Cuotas predeterminadas
          </CardTitle>
          <div className="insight">
            Cuota general de {periodName(initial)} · {money(rateAt(v.rates, null, initial))}. Las tarifas
            individuales tienen prioridad.
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Alcance</th>
                  <th>Desde</th>
                  <th className="number">Monto</th>
                </tr>
              </thead>
              <tbody>
                {v.rates.map((r) => (
                  <tr key={r.since + r.unit}>
                    <td>{label(r.unit)}</td>
                    <td>{periodName(r.since)}</td>
                    <td className="number">{r.amount === null ? 'Usar general' : money(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {tab === 'Accesos' && (
        <>
          <CardTitle
            end={
              <button className="secondary" onClick={() => editMember()}>
                <UserPlus />
                Dar acceso
              </button>
            }
          >
            Personas autorizadas
          </CardTitle>
          <div className="insight">
            <ShieldCheck />
            Solo los correos autorizados pueden consultar este edificio. Cada propietario ve sus unidades
            y el resumen general.
          </div>
          {v.members.map((m) => (
            <button
              className="list-row"
              key={m.email}
              onClick={() => editMember(m)}
              disabled={m.email === email}
            >
              <span>
                {m.email}
                <small>
                  {m.role === 'admin'
                    ? 'Administrador'
                    : 'Propietario · ' + m.units.map(label).join(', ')}{' '}
                  · {m.bound ? 'Vinculado' : 'Pendiente de ingreso'}
                </small>
              </span>
              {m.email === email ? 'Tú' : <ChevronRight />}
            </button>
          ))}
        </>
      )}
      {tab === 'General' && (
        <div className="limit">
          <CardTitle>Datos del condominio</CardTitle>
          <Form
            onSave={(f) =>
              commit(
                { op: 'rename', building, name: field(f, 'name'), address: field(f, 'address') },
                'Datos guardados.',
              )
            }
          >
            <label>
              Nombre
              <input required name="name" defaultValue={b.name} minLength={2} maxLength={90} />
            </label>
            <label>
              Dirección
              <input name="address" defaultValue={b.address} maxLength={180} />
            </label>
          </Form>
          <div className="line">
            Inicio<b>{periodName(b.starts)}</b>
          </div>
          <div className="line">
            Saldo inicial<b>{money(b.opening)}</b>
          </div>
          <div className="line">
            Cerrado hasta<b>{b.closed ? periodName(b.closed) : 'Sin cierres'}</b>
          </div>
          <button
            className="secondary"
            disabled={(b.closed ? shift(b.closed, 1) : b.starts) >= nowMonth()}
            onClick={() => show('close')}
          >
            <Lock />
            Cerrar caja
          </button>
        </div>
      )}
      {tab === 'Historial' && (
        <>
          <CardTitle>Últimos 100 cambios</CardTitle>
          {v.history.map((row, i) => (
            <details key={row.at + i}>
              <summary>
                {actions[row.action] || row.action}
                <small>
                  {row.actor} ·{' '}
                  {new Date(row.at).toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo' })}
                </small>
              </summary>
              <pre>{JSON.stringify(row.detail, null, 2)}</pre>
            </details>
          ))}
        </>
      )}
      {modal === 'unit' && (
        <Fold title="Nueva unidad" onClose={close}>
          <Form
            label="Agregar unidad"
            onSave={(f) =>
              commit(
                {
                  op: 'unit',
                  ...readTerms(f),
                  building,
                  label: field(f, 'label'),
                  starts: field(f, 'starts'),
                  amount: field(f, 'amount') ? positive(field(f, 'amount')) : null,
                },
                'Unidad agregada.',
              )
            }
          >
            <label>
              Identificador
              <input required name="label" placeholder="Ej. 3B" maxLength={24} />
            </label>
            <label>
              Primera cuota
              <input
                type="month"
                name="starts"
                required
                defaultValue={b.closed ? shift(b.closed, 1) : b.starts}
                min={b.closed ? shift(b.closed, 1) : b.starts}
              />
            </label>
            <label>
              Cuota específica (RD$) · opcional
              <input name="amount" inputMode="decimal" placeholder="Usar tarifa general" />
            </label>
            <BillingRule b={b} />
          </Form>
        </Fold>
      )}
      {modal === 'change' && unit && (
        <Fold title="Editar unidad" onClose={close}>
          <Form
            onSave={(f) =>
              commit(
                {
                  op: 'changeUnit',
                  ...readTerms(f),
                  building,
                  unit: unit.id,
                  label: field(f, 'label'),
                  ends: field(f, 'ends') || null,
                },
                'Unidad actualizada.',
              )
            }
          >
            <label>
              Identificador
              <input name="label" required defaultValue={unit.label} maxLength={24} />
            </label>
            <label>
              Última cuota · opcional
              <input type="month" name="ends" min={unit.starts} defaultValue={unit.ends ?? ''} />
            </label>
            <p className="caption">Deja el mes final vacío para mantener esta unidad activa.</p>
            <BillingRule b={b} unit={unit} />
          </Form>
        </Fold>
      )}
      {modal === 'rate' && (
        <Fold title="Configurar tarifa mensual" onClose={close}>
          <Form
            onSave={(f) =>
              commit(
                {
                  op: 'rate',
                  building,
                  unit: unit?.id ?? null,
                  amount: unit && !field(f, 'amount') ? null : positive(field(f, 'amount')),
                  since: field(f, 'since'),
                },
                'Tarifa guardada.',
              )
            }
          >
            <label>
              Aplicar a
              <select
                value={unit?.id ?? ''}
                onChange={(e) => pick(v.units.find((u) => u.id === e.target.value))}
              >
                <option value="">General del condominio</option>
                {v.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Vigente desde
              <input name="since" type="month" min={initial} defaultValue={initial} required />
            </label>
            <label>
              Cuota mensual (RD$)
              <input
                key={unit?.id ?? 'all'}
                name="amount"
                required={!unit}
                defaultValue={inputMoney(rateAt(v.rates, unit?.id ?? null, initial))}
                inputMode="decimal"
              />
            </label>
            <p className="caption">
              La tarifa sustituye la del mismo mes y continúa hasta el siguiente cambio.{' '}
              {unit ? 'Deja el importe vacío para volver a la cuota general.' : ''}
            </p>
          </Form>
        </Fold>
      )}
      {modal === 'member' && (
        <Fold title={member ? 'Editar acceso' : 'Dar acceso'} onClose={close}>
          <Form
            label="Guardar acceso"
            footer={
              member && (
                <button className="link red" type="button" onClick={() => show('revoke')}>
                  Retirar acceso
                </button>
              )
            }
            onSave={(f) =>
              commit(
                {
                  op: 'grant',
                  building,
                  email: field(f, 'email'),
                  role: isAdmin ? 'admin' : 'owner',
                  units: isAdmin ? [] : f.getAll('units').map(String),
                  since: isAdmin ? b.starts : field(f, 'since'),
                },
                'Permisos guardados.',
              )
            }
          >
            <label>
              Correo de acceso
              <input
                name="email"
                type="email"
                required
                readOnly={!!member}
                defaultValue={member?.email}
              />
            </label>
            <label>
              Perfil
              <select
                value={isAdmin ? 'admin' : 'owner'}
                onChange={(e) => admin(e.target.value === 'admin')}
              >
                <option value="owner">Propietario</option>
                <option value="admin">Administrador</option>
              </select>
            </label>
            {isAdmin ? (
              <div className="warn">
                Podrá modificar movimientos, accesos y configuración del condominio.
              </div>
            ) : (
              <>
                <label>
                  Visible desde
                  <input
                    name="since"
                    type="month"
                    required
                    max={nowMonth()}
                    min={b.starts}
                    defaultValue={member?.since ?? initial}
                  />
                </label>
                <fieldset>
                  <legend>Apartamentos</legend>
                  {v.units.length
                    ? v.units.map((u) => (
                        <label className="check" key={u.id}>
                          <input
                            type="checkbox"
                            name="units"
                            value={u.id}
                            defaultChecked={member?.units.includes(u.id)}
                          />
                          {u.label}
                        </label>
                      ))
                    : 'Agrega una unidad primero.'}
                </fieldset>
              </>
            )}
            <p className="caption">
              Comparte la dirección de la aplicación con la persona. El permiso se vincula a su cuenta
              verificada al entrar.
            </p>
          </Form>
        </Fold>
      )}
      {modal === 'revoke' && member && (
        <Fold title="Retirar acceso" onClose={close}>
          <Form
            danger
            label="Retirar acceso"
            onSave={() => commit({ op: 'revoke', building, email: member.email }, 'Permiso retirado.')}
          >
            <p>
              {member.email} perderá el acceso a {b.name}.
            </p>
          </Form>
        </Fold>
      )}
      {modal === 'close' && (
        <Fold title="Cierre de caja" onClose={close}>
          <Form
            label="Cerrar definitivamente"
            danger
            onSave={(f) =>
              commit({ op: 'close', building, through: field(f, 'through') }, 'Cierre registrado.')
            }
          >
            <label>
              Cerrar hasta
              <input
                name="through"
                type="month"
                min={b.closed ? shift(b.closed, 1) : b.starts}
                required
                max={shift(nowMonth(), -1)}
              />
            </label>
            <label className="check">
              <input required type="checkbox" />
              He conciliado la caja. Entiendo que todos los movimientos hasta ese mes quedarán
              bloqueados.
            </label>
          </Form>
        </Fold>
      )}
    </section>
  )
}

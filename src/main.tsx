import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  CalendarClock,
  ArrowRightLeft,
  Building2,
  ChartNoAxesCombined,
  Settings2,
  LogOut,
  RefreshCw,
  Plus,
  ArrowRight,
  CheckCircle2,
  House,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import './style.css'
import { api, configure, userId, logout, session, view, ApiError } from './api.ts'
import {
  type Session,
  type View,
  type Entry,
  type Due,
  periodName,
  nowMonth,
  money,
  total,
  remaining,
  fineLeft,
  shortDate,
  today,
} from './model.ts'
import {
  Logo,
  Period,
  Buildings,
  ErrorBox,
  Kpis,
  Empty,
  errorText,
  type Save,
  CardTitle,
} from './ui.tsx'
import { NewBuilding, Settings } from './settings.tsx'
import { Collection, Trend } from './charts.tsx'
import { Entries, Dues, Movement, ImportButton } from './ledger.tsx'
import { Report } from './report.tsx'
import { Importer } from './importer.tsx'
import { BillAlert, Payables } from './bills.tsx'
import { needsAttention, CalendarPanel, useCalendars } from './calendarPanel.tsx'

const nav = [
  ['Resumen', LayoutDashboard],
  ['Movimientos', ArrowRightLeft],
  ['Cuotas', Building2],
  ['Cuentas por pagar', CalendarClock],
  ['Reportes', ChartNoAxesCombined],
  ['Configuración', Settings2],
] as const
type Tab = 0 | 1 | 2 | 3 | 4 | 5
type Overlay = { name: 'create' | 'import' } | { name: 'movement'; entry?: Entry; due?: Due }
import { Login } from './login.tsx'
function App() {
  const [connected, setConnected] = useState(false)
  const [groupReport, setGroupReport] = useState(false)
  const [billMonth, setBillMonth] = useState(nowMonth)
  const [demo, setDemo] = useState(false),
    [me, identify] = useState<Session>(),
    [loading, busy] = useState(true),
    [error, fail] = useState('')
  const [id, choose] = useState(''),
    [period, setPeriod] = useState(nowMonth()),
    [tab, setTab] = useState<Tab>(0)
  const [data, display] = useState<View>(),
    [overlay, open] = useState<Overlay>(),
    [message, notify] = useState('')
  const b = me?.buildings.find((x) => x.id === id)
  const request = useRef(0)
  const admin = b?.role === 'admin'
  const calendar = useCalendars(me, id)
  const close = () => open(undefined)
  const pageName = (i: Tab) =>
    i === 1 && !admin ? 'Mis pagos' : i === 2 && !admin ? 'Mis cuotas' : nav[i][0]
  function go(i: Tab) {
    if (i === 3) setBillMonth(nowMonth())
    setGroupReport(false)
    setTab(i)
    close()
    window.scrollTo({ top: 0 })
  }
  async function load(selected: string, periodWanted: string, reset = false) {
    const seq = ++request.current
    busy(true)
    fail('')
    try {
      const next = await session()
      if (seq !== request.current) return
      const building = next.buildings.find((x) => x.id === selected) ?? next.buildings[0]
      const p =
        building &&
        periodWanted < (periodWanted.length === 4 ? building.starts.slice(0, 4) : building.starts)
          ? building.starts
          : periodWanted
      const info = building ? await view(building.id, p) : undefined
      if (seq !== request.current) return
      identify(next)
      choose(building?.id ?? '')
      setPeriod(p)
      display(info)
      if (reset || building?.id !== selected) go(0)
      if (building?.role !== 'admin' && (tab === 3 || tab === 5)) go(0)
    } catch (e) {
      if (seq !== request.current) return
      display(undefined)
      fail(errorText(e))
      close()
      if (
        !me ||
        (e instanceof ApiError && ['401', 'permission-denied', 'P_LOGIN'].includes(e.code ?? ''))
      ) {
        identify(undefined)
        await logout().catch(() => {})
      }
    } finally {
      if (seq === request.current) busy(false)
    }
  }
  useEffect(() => {
    configure()
      .then(async (result) => {
        setDemo(result.demo)
        setConnected(true)
        if (result.logged) await load('', nowMonth())
        else busy(false)
      })
      .catch((e) => {
        fail(errorText(e))
        busy(false)
      })
  }, [])
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => notify(''), 4000)
    return () => clearTimeout(t)
  }, [message])
  async function exit() {
    ++request.current
    display(undefined)
    identify(undefined)
    close()
    go(0)
    fail('')
    busy(true)
    try {
      await logout()
    } catch {
      fail('No se pudo cerrar la sesión. Vuelve a intentarlo.')
    } finally {
      busy(false)
    }
  }
  const save: Save = async (cmd, msg) => {
    const seq = request.current
    const result = await api<{ id: string }>(cmd)
    if (seq !== request.current) return
    close()
    const next =
      cmd.op === 'create'
        ? nowMonth()
        : cmd.op === 'post' && tab !== 2
          ? cmd.entries.at(-1)!.date.slice(0, 7)
          : cmd.op === 'payBill'
            ? cmd.date.slice(0, 7)
            : cmd.op === 'correct' && cmd.entry
              ? cmd.entry.date.slice(0, 7)
              : period
    await load(result.id, next, cmd.op === 'create')
    if (cmd.op === 'create') go(5)
    notify(msg)
  }
  if (!me)
    return (
      <Login
        demo={demo}
        loading={loading}
        err={error}
        connected={connected}
        done={() => load('', nowMonth(), true)}
      />
    )
  const edit = (entry?: Entry, due?: Due) => open({ name: 'movement', entry, due })
  const dashboard = data && b && (
    <>
      {admin ? <Kpis v={data} /> : <OwnerSummary v={data} go={() => go(2)} />}
      {admin && <BillAlert rows={data.payables ?? []} open={() => go(3)} />}
      {admin && calendar && needsAttention(calendar.state) && (
        <CalendarPanel model={calendar} name={b.name} />
      )}
      <div className="analytics">
        {admin ? <Trend v={data} /> : <Entries v={data} go={() => go(1)} edit={edit} />}
        <Collection v={data} go={() => go(2)} />
      </div>
      {admin ? (
        <Entries v={data} go={() => go(1)} edit={edit} />
      ) : (
        <section className="panel owner-report">
          <CardTitle
            end={
              <button className="link" onClick={() => go(4)}>
                Generar reporte <ArrowRight />
              </button>
            }
          >
            Caja del condominio
          </CardTitle>
          <Kpis v={data} />
        </section>
      )}
    </>
  )
  return (
    <div className="shell">
      <header className="top">
        <div className="wrap">
          <Logo />
          {b && (
            <Buildings
              list={me.buildings}
              selected={b}
              choose={(value) => {
                display(undefined)
                close()
                void load(value, period, true)
              }}
            />
          )}
          {me.root && (
            <button
              className="icon"
              aria-label="Nuevo condominio"
              title="Nuevo condominio"
              onClick={() => open({ name: 'create' })}
            >
              <Plus />
            </button>
          )}
          <div className="identity">
            {demo && <span className="tag tone-slate">Demostración</span>}
            <span className="avatar">{me.email.slice(0, 2).toUpperCase()}</span>
            <span>
              {me.email}
              <small>{admin ? 'Administrador' : b ? 'Propietario' : 'Cuenta'}</small>
            </span>
            <button className="icon" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={exit}>
              <LogOut />
            </button>
          </div>
        </div>
        {b && (
          <nav className="wrap">
            {nav.map(([, Icon], index) =>
              (index === 3 || index === 5) && !admin ? null : (
                <button
                  key={index}
                  aria-current={tab === index ? 'page' : undefined}
                  onClick={() => go(index as Tab)}
                >
                  <Icon />
                  {pageName(index as Tab)}
                </button>
              ),
            )}
          </nav>
        )}
      </header>
      <main className="wrap workspace" aria-busy={loading}>
        {error ? (
          <div className="stack">
            <ErrorBox>{error}</ErrorBox>
            <button className="secondary" onClick={() => load(id, period)}>
              Actualizar
            </button>
          </div>
        ) : loading ? (
          <div className="loading" role="status">
            Cargando…
          </div>
        ) : !b || !data ? (
          <section className="panel stack">
            <Empty>
              {me.root
                ? 'Crea tu primer condominio.'
                : 'Tu correo aún no tiene una unidad asignada. Solicita acceso a la administración.'}
            </Empty>
            {!me.root && userId() && (
              <p className="caption">
                Identificador de tu cuenta (UID) · <code>{userId()}</code>
              </p>
            )}
            <button
              className="primary"
              onClick={() => (me.root ? open({ name: 'create' }) : load('', period))}
            >
              {me.root ? 'Nuevo condominio' : 'Comprobar permisos'}
            </button>
          </section>
        ) : tab === 3 && admin ? (
          <Payables
            key={id}
            calendarModel={calendar}
            building={b}
            rows={data.payables ?? []}
            month={billMonth}
            setMonth={setBillMonth}
            save={save}
            refresh={() => void load(id, period)}
          />
        ) : (
          <>
            <div className="page-title">
              <div>
                <h1>
                  {tab === 0 ? (admin ? 'Resumen financiero' : 'Mi estado de cuenta') : pageName(tab)}
                </h1>
                <p>
                  {tab === 5
                    ? b.name
                    : periodName(period) +
                      ' · ' +
                      (data.until > today() && data.from <= today()
                        ? 'Corte al ' + shortDate(today())
                        : b.closed && data.until.slice(0, 7) <= b.closed
                          ? 'Caja cerrada'
                          : 'Caja abierta')}
                </p>
              </div>
              <div className="actions">
                {tab !== 5 && (
                  <>
                    <button
                      className="icon refresh"
                      onClick={() => load(id, period)}
                      aria-label="Actualizar"
                    >
                      <RefreshCw />
                    </button>
                    <Period
                      value={period}
                      b={b}
                      change={(p) => {
                        close()
                        void load(id, p)
                      }}
                    />
                  </>
                )}
                {admin && tab === 1 && <ImportButton open={() => open({ name: 'import' })} />}
                {admin && tab < 3 && (
                  <button className="primary" onClick={() => edit()}>
                    <Plus />
                    Nuevo movimiento
                  </button>
                )}
              </div>
            </div>
            <div className="section-stack" key={id + period + tab}>
              {tab === 0 ? (
                dashboard
              ) : tab === 1 ? (
                <Entries v={data} edit={edit} />
              ) : tab === 2 ? (
                <Dues v={data} b={b} save={save} edit={edit} register={(d) => edit(undefined, d)} />
              ) : tab === 4 ? (
                <Report
                  b={b}
                  v={data}
                  period={period}
                  group={groupReport && !!admin}
                  setGroup={setGroupReport}
                />
              ) : admin ? (
                <Settings v={data} b={b} save={save} email={me.email} />
              ) : null}
            </div>
          </>
        )}
      </main>
      {message && (
        <div className="toast" role="status">
          <CheckCircle2 />
          {message}
        </div>
      )}
      {overlay?.name === 'create' && me.root && <NewBuilding save={save} close={close} />}
      {overlay?.name === 'movement' && data && b && (
        <Movement
          b={b}
          v={data}
          period={period}
          entry={overlay.entry}
          due={overlay.due}
          save={save}
          close={close}
        />
      )}
      {overlay?.name === 'import' && admin && data && b && (
        <Importer b={b} v={data} save={save} close={close} />
      )}
    </div>
  )
}
function OwnerSummary({ v, go }: { v: View; go: () => void }) {
  const due = total(v.dues, remaining),
    unknown = v.dues.some((d) => d.pending > 0)
  return (
    <section className="owner-summary panel">
      <div>
        <span>
          <House /> {v.units.map((u) => u.label).join(', ')}
        </span>
        <h2>{unknown ? 'Pagos por desglosar' : money(due)}</h2>
        <p>Cuotas y moras pendientes del período</p>
      </div>
      <div>
        <p>Cuotas aplicadas</p>
        <b>{money(total(v.dues, (d) => d.paid))}</b>
      </div>
      <div>
        <p>Moras pagadas</p>
        <b>{money(total(v.dues, (d) => d.fine))}</b>
      </div>
      <div>
        <p>Moras pendientes</p>
        <b>{unknown ? 'Revisar' : money(total(v.dues, fineLeft))}</b>
      </div>
      <button className="secondary" onClick={go}>
        Ver mis cuotas <ArrowRight />
      </button>
    </section>
  )
}
createRoot(document.getElementById('root')!).render(<App />)

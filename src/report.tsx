import { useEffect, type ReactNode } from 'react'
import { ChartPie, Download, Printer, Users } from 'lucide-react'
import {
  money,
  shortDate,
  periodName,
  today,
  num,
  summarize,
  type Building,
  type View,
} from './model.ts'
import { download, Empty } from './ui.tsx'
import { Breakdown } from './report-charts.tsx'
import { groupReport, ledgerRows } from './reporting.ts'
import { GroupSheet } from './group-report.tsx'
import { MovementIcon, CategoryBadge, AmountCell } from './movement-visuals.tsx'
import './reports.css'

type Props = { v: View; b: Building; period: string; group: boolean; setGroup: (value: boolean) => void }
export function Report({ v, b, period, group, setGroup }: Props) {
  const admin = v.role === 'admin'
  const sharing = admin && group
  const title = 'Reporte ' + (period.length === 4 ? 'anual' : 'mensual') + ' · ' + periodName(period)
  useEffect(() => {
    const original = document.title
    document.title = sharing ? 'Cuotas y moras pendientes' : b.name + ' · ' + title
    return () => {
      document.title = original
    }
  }, [b.name, title, sharing])
  const selector = admin && (
    <div className="tabs reports-switch noprint" role="group" aria-label="Tipo de reporte">
      <button aria-pressed={!sharing} onClick={() => setGroup(false)}>
        <ChartPie /> Financiero
      </button>
      <button aria-pressed={sharing} onClick={() => setGroup(true)}>
        <Users /> Para grupos
      </button>
    </div>
  )
  return sharing ? (
    <>
      {selector}
      <GroupSheet data={groupReport(v)} period={period} />
    </>
  ) : (
    <Financial v={v} b={b} period={period} title={title} selector={selector} />
  )
}

function Financial({
  v,
  b,
  period,
  title,
  selector,
}: {
  v: View
  b: Building
  period: string
  title: string
  selector: ReactNode
}) {
  const { incoming, outgoing, net, closing } = summarize(v)
  const annual = period.length === 4
  const owner = v.role === 'owner'
  const asOf = today()
  const state =
    b.closed && b.closed >= v.until.slice(0, 7) ? 'Cerrado' : v.until > asOf ? 'Parcial' : 'Abierto'
  const periodLabel =
    shortDate(v.from) + ' – ' + shortDate(v.until > asOf && asOf >= v.from ? asOf : v.until)
  const mix = v.groups.some((g) => g.key === 'Cuota y mora')
  const labels = new Map(v.units.map((u) => [u.id, u.label]))
  const unit = (id: string | null) => (id ? (labels.get(id) ?? '') : '')
  const rows = ledgerRows(v)
  let balance = v.opening
  const trend = v.buckets.map((x) => ({ ...x, balance: (balance += x.income - x.expense) }))
  const historyTitle = owner ? 'Mis pagos del período' : 'Historial de movimientos'
  function exportData() {
    download(
      [
        [b.name, title, periodLabel, state],
        ['Moneda', 'DOP'],
        ['Saldo inicial', v.opening / 100],
        ['Ingresos', incoming / 100],
        ['Gastos', -outgoing / 100],
        ['Flujo neto', net / 100],
        ['Saldo al corte', closing / 100],
        [],
        ['Categoría', 'Ingresos', 'Gastos'],
        ...v.groups.map((g) => [
          g.key === 'Cuota y mora' ? 'Cuota y mora sin desglose' : g.key,
          g.income / 100,
          g.expense / 100,
        ]),
        [],
        ['Período', 'Ingresos', 'Gastos', 'Saldo'],
        ...trend.map((t) => [t.key, t.income / 100, t.expense / 100, t.balance / 100]),
        [],
        [historyTitle],
        [
          'Fecha',
          'Categoría',
          ...(!owner ? ['Comentario'] : []),
          'Apartamento',
          'Mes aplicado',
          'Monto RD$',
          'Cuota RD$',
          'Mora RD$',
          ...(!owner ? ['Saldo RD$'] : []),
        ],
        ...rows.map((e) => [
          e.date,
          e.category,
          ...(!owner ? [e.description] : []),
          unit(e.unit),
          e.period ?? '',
          e.amount / 100,
          e.category === 'Cuota' || e.fine ? (e.amount - (e.fine ?? 0)) / 100 : '',
          e.category === 'Mora' ? e.amount / 100 : e.fine ? e.fine / 100 : '',
          ...(!owner ? [e.balance / 100] : []),
        ]),
      ],
      'reporte-' + period,
    )
  }
  return (
    <>
      <div className="report-tools noprint">
        {selector}
        <div className="actions report-exports">
          <button className="secondary" onClick={exportData}>
            <Download /> Descargar CSV
          </button>
          <button className="primary" onClick={() => window.print()}>
            <Printer /> Imprimir o guardar PDF
          </button>
        </div>
      </div>
      <article className="panel paper">
        <div className="letterhead">
          <div>
            <h2 className="building-title">{b.name}</h2>
            {b.address && <span>{b.address}</span>}
          </div>
          <div className="report-period">
            <h2>{title}</h2>
            <small>{periodLabel} · RD$</small>
          </div>
        </div>
        <div className="cash-summary">
          <div>
            <small>Saldo inicial</small>
            <b>{money(v.opening)}</b>
          </div>
          <div className="emphasis">
            <small>Saldo al corte</small>
            <b>{money(closing)}</b>
          </div>
          <span className="tag tone-blue">{state}</span>
        </div>
        <Breakdown v={v} annual={annual} />
        {annual && (
          <section className="cash-trend">
            <h3>Desglose mensual</h3>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Mes</th>
                    <th className="number">Ingresos</th>
                    <th className="number">Gastos</th>
                    <th className="number">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {trend.map((x) => (
                    <tr key={x.key}>
                      <td>{periodName(x.key)}</td>
                      <td className="number">{num(x.income)}</td>
                      <td className="number">{num(x.expense)}</td>
                      <td className="number">{num(x.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <section className="movement-history">
          <h3>
            {historyTitle} <span>{rows.length}</span>
          </h3>
          {!rows.length ? (
            <Empty>Sin movimientos en estas fechas.</Empty>
          ) : (
            <div className="table-scroll">
              <table className="journal">
                <thead>
                  <tr>
                    <th>{owner ? 'Concepto' : 'Concepto / comentario'}</th>
                    <th>Fecha</th>
                    <th>{owner ? 'Aplicado a' : 'Categoría'}</th>
                    <th className="number">Monto (RD$)</th>
                    {!owner && <th className="number">Saldo (RD$)</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.id}>
                      <td className="journal-memo">
                        <div className="journal-concept">
                          <MovementIcon entry={e} />
                          <div>
                            {owner ? e.category : e.description}
                            {e.unit && (
                              <small>
                                Apto. {unit(e.unit)}
                                {!owner && e.period ? ' · ' + periodName(e.period) : ''}
                              </small>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="journal-date">{shortDate(e.date)}</td>
                      <td className="journal-category">
                        <CategoryBadge entry={e} applied={owner} />
                        {e.category === 'Cuota y mora' && (
                          <small>{e.fine ? 'Mora ' + money(e.fine) : 'Sin desglose'}</small>
                        )}
                      </td>
                      <AmountCell amount={e.amount} />
                      {!owner && <td className="number journal-balance">{num(e.balance)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <footer className="report-note">
          <p>
            Caja general por fecha de movimiento. Los anticipos se incluyen al recibirlos.{' '}
            {mix ? 'Los pagos sin desglose se contabilizan una sola vez. ' : ''}
            {owner ? 'El detalle incluye solo tus pagos autorizados.' : ''}
          </p>
          <span>Generado el {shortDate(asOf)}</span>
        </footer>
      </article>
    </>
  )
}

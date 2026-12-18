import { useEffect } from 'react'
import { Download, Printer } from 'lucide-react'
import { shortDate, periodName, today, num, summarize, type Building, type View } from './model.ts'
import { CardTitle, download, Empty } from './ui.tsx'
export function Report({ v, b, period }: { v: View; b: Building; period: string }) {
  const { incoming, outgoing, net, closing } = summarize(v)
  const annual = period.length === 4
  const title = 'Reporte ' + (annual ? 'anual' : 'mensual') + ' · ' + periodName(period)
  useEffect(() => {
    const original = document.title
    document.title = b.name + ' · ' + title
    return () => {
      document.title = original
    }
  }, [b.name, title])
  const summary: [string, number][] = [
    ['Saldo inicial', v.opening],
    ['Ingresos', incoming],
    ['Gastos', -outgoing],
    ['Flujo neto', net],
    ['Saldo al corte', closing],
  ]
  const state =
    b.closed && b.closed >= v.until.slice(0, 7) ? 'Cerrado' : v.until > today() ? 'Parcial' : 'Abierto'
  const periodLabel =
    shortDate(v.from) + ' – ' + shortDate(v.until > today() && today() >= v.from ? today() : v.until)
  const mix = v.groups.find((g) => g.key === 'Cuota y mora')
  const category = (key: string) => (key === 'Cuota y mora' ? 'Cuota y mora sin desglose' : key)
  const owner = v.role === 'owner'
  let balance = v.opening
  const trend = v.buckets.map((x) => ({ ...x, balance: (balance += x.income - x.expense) }))
  const key = (s: string) => (s.length === 7 ? periodName(s) : shortDate(s))
  function exportData() {
    download(
      [
        [b.name, title, periodLabel, state],
        ['Moneda', 'DOP'],
        ...summary.map(([s, n]) => [s, n / 100]),
        [],
        ['Categoría', 'Ingresos', 'Gastos'],
        ...v.groups.map((g) => [category(g.key), g.income / 100, g.expense / 100]),
        [],
        ['Período', 'Ingresos', 'Gastos', 'Saldo'],
        ...trend.map((t) => [t.key, t.income / 100, t.expense / 100, t.balance / 100]),
      ],
      'reporte-' + period,
    )
  }
  return (
    <>
      <div className="actions noprint">
        <button className="secondary" onClick={exportData}>
          <Download />
          Descargar CSV
        </button>
        <button className="primary" onClick={() => window.print()}>
          <Printer />
          Imprimir o guardar PDF
        </button>
      </div>
      <article className="panel paper">
        <div className="letterhead">
          <div>
            <h2>{b.name}</h2>
            <span>{b.address}</span>
          </div>
        </div>
        <div className="line">
          <div>
            <h2>{title}</h2>
            <small>{periodLabel} · Pesos dominicanos (RD$)</small>
          </div>
          <span className="tag mint">{state}</span>
        </div>
        {summary.map(([s, n], i) => (
          <div className={'line ' + (i === 4 ? 'emphasis' : '')} key={s}>
            {s}
            <b className={i === 2 ? 'red' : ''}>{num(n)}</b>
          </div>
        ))}
        <div className="breakdowns">
          {['Ingresos', 'Gastos'].map((label, i) => (
            <section key={label}>
              <CardTitle>{label} por categoría</CardTitle>
              {v.groups
                .filter((g) => (i ? g.expense : g.income))
                .map((g) => {
                  const n = i ? g.expense : g.income
                  return (
                    <div className="bar-row" key={g.key}>
                      <div>
                        {category(g.key)}
                        <strong>{num(n)}</strong>
                      </div>
                      <div className="track">
                        <span style={{ width: (100 * n) / (i ? outgoing : incoming) + '%' }} />
                      </div>
                    </div>
                  )
                })}
              {!(i ? outgoing : incoming) && <Empty>Sin registros</Empty>}
            </section>
          ))}
        </div>
        <h3>{annual ? 'Desglose mensual' : 'Días con movimientos'}</h3>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Período</th>
                <th className="number">Ingresos</th>
                <th className="number">Gastos</th>
                <th className="number">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {trend.map((x) => (
                <tr key={x.key}>
                  <td>{key(x.key)}</td>
                  <td className="number">{num(x.income)}</td>
                  <td className="number">{num(x.expense)}</td>
                  <td className="number">{num(x.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="report-note">
          Caja general por fecha de movimiento.{' '}
          {mix
            ? 'Los pagos sin desglose se incluyen una sola vez en ingresos hasta que se indique la mora. '
            : ''}
          Los pagos anticipados aparecen en el período en que se recibieron.{' '}
          {owner ? 'El reporte omite datos individuales.' : ''}
        </div>
        <div className="report-note">Generado el {shortDate(today())}</div>
      </article>
    </>
  )
}

import { useState } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import {
  money,
  pad,
  today,
  monthName,
  shortDate,
  total,
  remaining,
  fineLeft,
  type View,
} from './model.ts'
import { CardTitle, Empty } from './ui.tsx'
export function Trend({ v }: { v: View }) {
  const [hover, setHover] = useState<number | null>(null)
  const annual = v.from.slice(0, 7) !== v.until.slice(0, 7)
  const prefix = v.from.slice(0, annual ? 5 : 8),
    start = annual ? +v.from.slice(5, 7) : 1
  let balance = v.opening
  const end = v.until > today() && v.from <= today() ? today() : v.until
  const data = Array.from(
    { length: (annual ? +end.slice(5, 7) : +end.slice(8)) - start + 1 },
    (_, i) => {
      const k = prefix + pad(start + i),
        row = v.buckets.find((x) => x.key === k)
      balance += (row?.income || 0) - (row?.expense || 0)
      return {
        k,
        n: balance,
        name: annual ? monthName(k).slice(0, 3) : pad(start + i) + ' ' + monthName(k).slice(0, 3),
      }
    },
  )
  const vs = data.map((x) => x.n),
    max = Math.max(...vs, 0),
    min = Math.min(...vs, 0)
  const rough = (max - min || 10000) / 4,
    base = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].find((d) => d * base >= rough) ?? 10) * base
  const lo = Math.floor(min / step) * step,
    hi = Math.ceil(max / step) * step || (!min ? step : 0)
  const x = (i: number) => (data.length > 1 ? (i * 100) / (data.length - 1) : 50),
    y = (n: number) => 100 - (100 * (n - lo)) / (hi - lo)
  const line = data.map(({ n }, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(n)).join(' ')
  const net = balance - v.opening,
    at = hover === null ? null : data[hover]
  const compact = new Intl.NumberFormat('es-DO', { maximumFractionDigits: 1, notation: 'compact' })
  return (
    <section className="panel chart">
      <CardTitle
        end={
          <div className="chart-info">
            {at ? (annual ? monthName(at.k) : shortDate(at.k)) : 'Flujo neto'}{' '}
            <b className={(at?.n ?? net) < 0 ? 'red' : 'green'}>{money(at?.n ?? net)}</b>
          </div>
        }
      >
        {annual ? 'Saldo por mes' : 'Saldo diario'}
      </CardTitle>
      <div className="plot" onMouseLeave={() => setHover(null)}>
        {Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => (
          <div className="gridline" key={i} style={{ top: y(lo + i * step) + '%' }}>
            <span>{compact.format((lo + i * step) / 100)}</span>
          </div>
        ))}
        <svg preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <linearGradient id="shade" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="var(--accent)" stopOpacity=".22" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <path d={line + ' L100 ' + y(0) + ' H0Z'} fill="url(#shade)" />
          <path
            d={line}
            stroke="var(--accent)"
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeWidth="2.5"
          />
        </svg>
        {data.map((row, i) => (
          <div
            key={i}
            style={{ left: x(i) + '%', top: y(row.n) + '%' }}
            className={
              'point ' + (i === data.length - 1 || hover === i ? 'on' : data.length > 15 ? 'off' : '')
            }
          />
        ))}
        {[...new Set([0, 1, 2, 3, 4].map((d) => Math.round((d * (data.length - 1)) / 4)))].map((i) => (
          <span className="tick" key={i} style={{ left: x(i) + '%' }}>
            {data[i].name}
          </span>
        ))}
        <input
          aria-label="Consultar saldo por fecha"
          aria-valuetext={(at ?? data.at(-1))?.name + ' ' + money(at?.n ?? balance)}
          type="range"
          min={0}
          max={data.length - 1}
          value={hover ?? data.length - 1}
          onChange={(e) => setHover(+e.target.value)}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            setHover(
              Math.min(
                data.length - 1,
                Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (data.length - 1))),
              ),
            )
          }}
          onBlur={() => setHover(null)}
        />
      </div>
    </section>
  )
}
export function Collection({ v, go }: { v: View; go: () => void }) {
  const ds = v.dues,
    done = ds.filter((d) => !remaining(d) && !d.pending).length,
    partial = ds.filter((d) => (d.paid > 0 && remaining(d) > 0) || d.pending).length
  const left = ds.length - done - partial,
    paidAhead = total(ds, (d) => d.early),
    unknown = total(ds, (d) => d.pending)
  const labels = ['Cubiertas', 'En revisión', 'Sin pago'],
    counts = [done, partial, left]
  const pending = total(ds, remaining)
  const fines = total(ds, fineLeft)
  return (
    <section className="panel collect">
      <CardTitle
        end={
          <button aria-label="Ver cuotas" className="icon" onClick={go}>
            <ArrowRight />
          </button>
        }
      >
        Cuotas del período
      </CardTitle>
      {!ds.length ? (
        <Empty>Agrega unidades en Configuración.</Empty>
      ) : (
        <>
          <div className="ring-row">
            <div
              className="donut"
              style={{
                background:
                  'conic-gradient(var(--accent) 0 ' +
                  (done / ds.length) * 100 +
                  '%, var(--mist) 0 ' +
                  ((partial + done) / ds.length) * 100 +
                  '%, var(--row) 0)',
              }}
            >
              <div>
                <span>
                  <b>{done}</b> / {ds.length}
                </span>
                <small>cubiertas</small>
              </div>
            </div>
            <div className="legend">
              {labels.map((label, i) => (
                <div key={label}>
                  <i />
                  {label}
                  <b>{counts[i]}</b>
                </div>
              ))}
            </div>
          </div>
          <div className="insight">
            <Sparkles size={17} />
            {unknown
              ? money(unknown) + ' de pagos con mora por desglosar.'
              : fines
                ? money(pending) + ' pendientes, incluidos ' + money(fines) + ' de mora.'
                : paidAhead
                  ? money(paidAhead) + ' recibidos por adelantado.'
                  : pending
                    ? money(pending) + ' pendientes de cubrir.'
                    : 'Todas las cuotas tienen cobertura.'}
          </div>
        </>
      )}
    </section>
  )
}

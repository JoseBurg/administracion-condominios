import { money, num, summarize, type Bucket, type View } from './model.ts'

// Alternar claros y oscuros ayuda a distinguir los sectores vecinos.
const dark = (color: string) => ({ color, ink: '#fff' })
const light = (color: string) => ({ color, ink: 'var(--ink)' })
const income = [
  dark('var(--accent)'),
  light('var(--mist)'),
  dark('var(--slate)'),
  light('#85c9f7'),
  dark('var(--navy)'),
]
const expenses = [
  dark('var(--navy)'),
  light('var(--mist)'),
  dark('var(--accent)'),
  light('#85c9f7'),
  dark('var(--ink)'),
  light('#93abc0'),
  dark('#5075a8'),
  light('#c5dcf4'),
  dark('var(--slate)'),
  light('#87a6dc'),
  dark('#42708d'),
  light('#b3d1df'),
]
const tau = Math.PI * 2
const x = (a: number, r: number) => 175 + Math.sin(a) * r
const y = (a: number, r: number) => 151 - Math.cos(a) * r
const point = (a: number, r: number) => x(a, r) + ' ' + y(a, r)

export function categoryName(key: string) {
  return key === 'Cuota y mora'
    ? 'Cuota y mora sin desglose'
    : key === 'Cuota'
      ? 'Cuotas'
      : key === 'Mora'
        ? 'Moras'
        : key
}
function sector(start: number, end: number) {
  const large = end - start > Math.PI ? 1 : 0
  return (
    'M' +
    point(start, 126) +
    ' A126 126 0 ' +
    large +
    ' 1 ' +
    point(end, 126) +
    ' L' +
    point(end, 74) +
    ' A74 74 0 ' +
    large +
    ' 0 ' +
    point(start, 74) +
    'Z'
  )
}

function chartData(groups: Bucket[], kind: 'income' | 'expense', total: number) {
  const palette = kind === 'income' ? income : expenses
  let sum = 0
  const slices = groups
    .filter((g) => g[kind] > 0)
    .sort((a, b) => b[kind] - a[kind])
    .map((g, i) => {
      const start = (sum / total) * tau
      sum += g[kind]
      const end = (sum / total) * tau,
        angle = (start + end) / 2
      const pct = (100 * g[kind]) / total
      const percent = pct < 0.05 ? '<0.1' : pct.toFixed(1)
      const { color, ink } = palette[i % palette.length]
      const side = Math.sin(angle) < 0 ? -1 : 1
      return {
        name: categoryName(g.key),
        amount: g[kind],
        color,
        ink,
        start,
        end,
        angle,
        side,
        percent,
        tiny: pct < 5.5,
        ly: y(angle, 136),
      }
    })
  // Las etiquetas externas se reparten en cada lado para no tapar los sectores anteriores.
  for (const side of [-1, 1]) {
    const labels = slices.filter((s) => s.tiny && s.side === side).sort((a, b) => a.ly - b.ly)
    let top = 13
    for (const [i, label] of labels.entries()) {
      label.ly = Math.min(289 - (labels.length - i - 1) * 19, Math.max(label.ly, top))
      top = label.ly + 19
    }
  }
  return slices
}
function CategoryChart({
  groups,
  kind,
  total,
}: {
  groups: Bucket[]
  kind: 'income' | 'expense'
  total: number
}) {
  const title = kind === 'income' ? 'Ingresos' : 'Gastos'
  const slices = chartData(groups, kind, total)
  const amount = money(total).replace('RD$ ', 'RD$')
  const singleSmall = slices.filter((s) => s.tiny).length === 1
  const paired = kind === 'expense' && slices.length > 4
  return (
    <section className="category-chart">
      <h3>{title} por categoría</h3>
      <div className="percent-title">(%)</div>
      <svg
        className="report-ring"
        viewBox="0 0 350 302"
        role="img"
        aria-label={title + ' por categoría. Total ' + amount}
      >
        {!slices.length && (
          <circle
            cx="175"
            cy="151"
            r="100"
            fill="none"
            stroke="var(--row)"
            style={{ strokeWidth: 52 }}
          />
        )}
        {slices.map((s) => (
          <g key={s.name}>
            <title>{s.name + ' · ' + s.percent + '% · ' + money(s.amount)}</title>
            {slices.length === 1 ? (
              <circle
                cx="175"
                cy="151"
                r="100"
                stroke={s.color}
                style={{ strokeWidth: 52 }}
                fill="none"
              />
            ) : (
              <path
                d={sector(s.start, s.end)}
                fill={s.color}
                stroke={s.color}
                style={{ strokeWidth: 0.35 }}
              />
            )}
          </g>
        ))}
        {slices.map((s) => {
          if (!s.tiny)
            return (
              <text
                key={s.name}
                className="ring-value"
                dominantBaseline="central"
                textAnchor="middle"
                x={x(s.angle, 100)}
                y={y(s.angle, 100)}
                fill={s.ink}
              >
                {s.percent}
              </text>
            )
          const corner = singleSmall && Math.cos(s.angle) > 0.94
          const last = corner ? Math.max(207, x(s.angle, 126) + 32) : 175 + s.side * 137
          const ly = corner ? 13 : s.ly
          const line = corner
            ? 'M' + point(s.angle, 125) + ' V' + ly + ' H' + last
            : 'M' + point(s.angle, 125) + ' L' + point(s.angle, 131) + ' L' + last + ' ' + ly
          return (
            <g key={s.name}>
              <path d={line} stroke="var(--steel)" fill="none" style={{ strokeWidth: 1.6 }} />
              <text
                x={last + (corner ? 6 : s.side * 4)}
                y={ly}
                dominantBaseline="central"
                textAnchor={corner || s.side > 0 ? 'start' : 'end'}
                className="ring-value external"
                fill="var(--ink)"
              >
                {s.percent}
              </text>
            </g>
          )
        })}
        <text x="175" y="136" textAnchor="middle" fontSize="13" fill="var(--muted)">
          Total {title.toLowerCase()}
        </text>
        <text
          x="175"
          y="161"
          textAnchor="middle"
          fontSize={Math.min(18, 222 / amount.length)}
          fill="var(--navy)"
          fontWeight="730"
        >
          {amount}
        </text>
      </svg>
      <ul
        className={'category-legend' + (paired ? ' paired-legend' : '')}
        aria-label={title + ' por categoría'}
        style={
          paired ? { gridTemplateRows: 'repeat(' + Math.ceil(slices.length / 2) + ', auto)' } : undefined
        }
      >
        {slices.map((s) => (
          <li className="category-line" key={s.name} title={s.name + ' · ' + s.percent + '%'}>
            <i style={{ backgroundColor: s.color }} aria-hidden="true" />
            <span>
              {s.name}
              <span className="sr-percentage"> {s.percent}%</span>
            </span>
            <strong>{num(s.amount)}</strong>
          </li>
        ))}
        {!slices.length && <li className="category-empty">Sin registros</li>}
      </ul>
    </section>
  )
}
export function Breakdown({ v, annual }: { v: View; annual: boolean }) {
  const { incoming, outgoing, net } = summarize(v)
  return (
    <div className="report-figures">
      <div className="category-pair">
        <CategoryChart groups={v.groups} kind="income" total={incoming} />
        <CategoryChart groups={v.groups} kind="expense" total={outgoing} />
      </div>
      <div className="period-net">
        <strong>Balance del {annual ? 'año' : 'mes'}</strong>
        <b className={net < 0 ? 'debit' : net ? 'credit' : ''}>
          {net > 0 ? '+' : ''}
          {money(net).replace('RD$ ', 'RD$')}
        </b>
      </div>
    </div>
  )
}

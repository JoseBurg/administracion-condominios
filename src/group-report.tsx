import { useState } from 'react'
import { Copy, Download, ImageDown, Printer, Share2 } from 'lucide-react'
import { groupTable, groupText, type GroupReport } from './reporting.ts'
import { Empty, download } from './ui.tsx'

// Se dibuja únicamente la tabla pública, sin capturar el resto de la pantalla.
async function saveImage(table: (string | number)[][], filename: string) {
  await document.fonts.ready
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error()
  const font = (weight: number, size: number) => weight + ' ' + size + 'px "Inter Variable", sans-serif'
  const widths = table[0].map((_, i) => {
    ctx.font = font(650, 23)
    return Math.max(
      i ? 305 : 240,
      ...table.map((row) => Math.ceil(ctx.measureText(String(row[i])).width) + 66),
    )
  })
  const width = widths.reduce((a, b) => a + b, 0),
    height = table.length * 66
  const scale = Math.min(1.75, 15000 / height, Math.sqrt(15500000 / (width * height)))
  if (scale < 0.75) throw Error()
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  ctx.scale(scale, scale)
  ctx.textBaseline = 'middle'
  const theme = getComputedStyle(document.documentElement)
  const header = theme.getPropertyValue('--tint').trim()
  const stripe = theme.getPropertyValue('--soft').trim()
  const title = theme.getPropertyValue('--navy').trim()
  const ink = theme.getPropertyValue('--ink').trim()
  table.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? header : i % 2 === 0 ? stripe : 'white'
    ctx.fillRect(0, i * 66, width + 1, 67)
    ctx.font = font(i === 0 ? 650 : 550, i === 0 ? 21 : 23)
    ctx.fillStyle = i === 0 ? title : ink
    let left = 0
    line.forEach((cell, j) => {
      ctx.textAlign = j ? 'right' : 'left'
      ctx.fillText(String(cell), left + (j ? widths[j] - 28 : 28), i * 66 + 33, widths[j] - 50)
      left += widths[j]
    })
  })
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw Error()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename + '.png'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function GroupSheet({ data, period }: { data: GroupReport; period: string }) {
  const [note, notify] = useState(''),
    [fallback, setFallback] = useState(false)
  const { rows, excluded } = data
  const table = groupTable(data)
  const text = groupText(rows)
  const file = 'pendientes-' + period
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      notify('Lista copiada. Revisa el destinatario antes de enviarla.')
    } catch {
      setFallback(true)
      notify('Selecciona y copia la lista de abajo.')
    }
  }
  async function share() {
    try {
      await navigator.share({ text })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify('Puedes copiar la lista o descargar la imagen.')
    }
  }
  return (
    <>
      <div className="group-intro noprint">
        <div>
          <h2>Pendientes del período</h2>
          <p>Una fila por apartamento. Solo se comparte la tabla, sin nombres ni comentarios.</p>
        </div>
        {rows.length > 0 && (
          <div className="actions">
            <button className="secondary" onClick={() => download(groupTable(data, true), file)}>
              <Download /> CSV
            </button>
            <button className="secondary" onClick={() => window.print()}>
              <Printer /> PDF
            </button>
            <button
              className="secondary"
              onClick={() =>
                saveImage(table, file).catch(() =>
                  notify('No se pudo generar la imagen. Puedes guardar la lista en PDF.'),
                )
              }
            >
              <ImageDown /> Imagen
            </button>
            <button className="primary" onClick={copy}>
              <Copy /> Copiar lista
            </button>
            {typeof navigator.share === 'function' && (
              <button className="secondary" onClick={share}>
                <Share2 /> Compartir
              </button>
            )}
          </div>
        )}
      </div>
      {excluded.length > 0 && (
        <div role="alert" className="warn noprint">
          La lista excluye las unidades con pagos sin desglosar ({excluded.join(', ')}). Revisa esos
          pagos en Movimientos antes de compartir la lista completa.
        </div>
      )}
      {note && (
        <p className="insight noprint" role="status">
          {note}
        </p>
      )}
      {fallback && (
        <textarea
          className="noprint"
          rows={6}
          readOnly
          value={text}
          aria-label="Lista para copiar"
          onFocus={(e) => e.target.select()}
        />
      )}
      {rows.length ? (
        <article className="panel group-sheet">
          <table>
            <thead>
              <tr>
                {table[0].map((h, j) => (
                  <th scope="col" key={j}>
                    {String(h).replace(' (RD$)', '')} {j > 0 && <span>(RD$)</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.slice(1).map((line, i) => (
                <tr key={i}>
                  {line.map((value, j) => (
                    <td key={j}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      ) : (
        <div className="panel noprint">
          <Empty>
            {excluded.length
              ? 'No hay saldos confirmados para compartir.'
              : 'No hay cuotas ni moras pendientes para este período.'}
          </Empty>
        </div>
      )}
    </>
  )
}

import { useState } from 'react'
import { fromExcel } from './import.ts'
import { money, type Building, type View } from './model.ts'

import { Fold, Form, ErrorBox, type Save } from './ui.tsx'
export function Importer({
  v,
  b,
  close,
  save,
}: {
  v: View
  b: Building
  close: () => void
  save: Save
}) {
  const [value, set] = useState('')
  const [preview, show] = useState<ReturnType<typeof fromExcel>>()
  const [error, warn] = useState('')
  const [ok, accept] = useState(false)
  return (
    <Fold wide title="Importar desde Excel" onClose={close}>
      {!preview ? (
        <div className="stack">
          <p>
            Copia un bloque consecutivo del libro. Sugerimos hasta 200 filas por lote. Fechas en
            mes/día/año, AAAA-MM-DD o número de Excel.
          </p>
          <label>
            Fecha · Concepto · Gasto · Ingreso · Saldo
            <textarea
              rows={8}
              placeholder="Pega aquí las cinco columnas de Excel"
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <p className="caption">
            Crea antes los apartamentos. Para identificar una cuota, termina el concepto con el número de
            unidad.
          </p>
          {error && <ErrorBox>{error}</ErrorBox>}
          <button
            className="primary"
            onClick={() => {
              try {
                show(fromExcel(value, v.units))
                warn('')
              } catch (e) {
                warn((e as Error).message)
              }
            }}
          >
            Comprobar y revisar
          </button>
        </div>
      ) : (
        <Form
          label={'Importar ' + preview.entries.length + ' movimientos'}
          onSave={() =>
            save(
              { op: 'post', building: b.id, entries: preview.entries, allowDuplicate: false },
              'Importación completada.',
            )
          }
          footer={
            <button
              className="link"
              type="button"
              onClick={() => {
                show(undefined)
                accept(false)
              }}
            >
              Editar origen
            </button>
          }
        >
          <div className="insight">
            Saldo previo del bloque {money(preview.first)} · Saldo final {money(preview.balance)}. El
            saldo de apertura configurado es {money(b.opening)}.
          </div>
          {!!preview.warnings.length && (
            <details>
              <summary>{preview.warnings.length} observaciones</summary>
              {preview.warnings.map((t) => (
                <p key={t}>{t}</p>
              ))}
            </details>
          )}
          <div className="table-scroll preview">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Concepto</th>
                  <th>Clasificación</th>
                  <th className="number">Monto</th>
                </tr>
              </thead>
              <tbody>
                {preview.entries.map((e) => (
                  <tr key={e.id}>
                    <td>{e.date}</td>
                    <td>{e.description}</td>
                    <td>
                      {e.category}
                      <small>{e.period}</small>
                    </td>
                    <td className="number">{money(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="check">
            <input type="checkbox" required checked={ok} onChange={(e) => accept(e.target.checked)} />
            Verifiqué las fechas, categorías y saldos del bloque en {b.name}. El saldo inicial del
            condominio no cambiará.
          </label>
        </Form>
      )}
    </Fold>
  )
}

import { useEffect, useRef, useState } from 'react'
import { CalendarCheck2, RefreshCw, Pause, BellRing, ChevronRight } from 'lucide-react'
import { calendarAccess, userId } from './api.ts'
import type { CalendarControls, SyncState } from './cloud/calendar.ts'
import { Fold } from './ui.tsx'
import type { Session } from './model.ts'
export type CalendarModel = {
  state: SyncState
  controls: CalendarControls
  email: string
}

export function useCalendars(session: Session | undefined, id: string) {
  const uid = userId()
  const homes = JSON.stringify(
    session?.buildings.filter((b) => b.role === 'admin').map(({ id, name }) => ({ id, name })) ?? [],
  )
  const [states, set] = useState<Record<string, SyncState>>({})
  const links = useRef(new Map<string, CalendarControls>())
  useEffect(() => {
    const open = calendarAccess()
    set({})
    if (!open || !uid) return
    let active = true
    const current = links.current
    for (const home of JSON.parse(homes) as { id: string; name: string }[]) {
      const control = open(home, (s) => {
        if (active) set((prev) => ({ ...prev, [home.id]: s }))
      })
      if (control) current.set(home.id, control)
    }
    return () => {
      active = false
      current.forEach((c) => c.close())
      current.clear()
    }
  }, [uid, homes])
  const state = states[id],
    controls = links.current.get(id)
  if (!controls || !state || !session) return
  return { state, controls, email: session.email }
}

export const needsAttention = (s: SyncState) =>
  s.active && ['auth', 'problem', 'missing'].includes(s.status)
export function CalendarPanel({ model, name }: { model?: CalendarModel; name: string }) {
  const [open, show] = useState(false)
  const [pausing, pause] = useState(false)
  const { state, controls, email } = model ?? {}
  const status = state?.status
  const busy = status === 'loading' || status === 'busy'
  const connected = status === 'ready'
  const attention = state && needsAttention(state)
  const message = !state
    ? 'Disponible en la aplicación con Google'
    : (state.message ??
      (status === 'loading'
        ? 'Comprobando conexión…'
        : status === 'busy'
          ? 'Sincronizando…'
          : connected
            ? 'Actualizado a las ' + state.at
            : status === 'auth'
              ? 'Reconecta para enviar los cambios'
              : status === 'paused'
                ? 'Sincronización en pausa'
                : 'Recibe avisos en tu celular'))
  const action =
    status === 'missing'
      ? 'Crear nuevo calendario'
      : status === 'auth'
        ? 'Reconectar con Google'
        : status === 'paused'
          ? 'Reanudar sincronización'
          : 'Conectar con Google'
  function close() {
    show(false)
    pause(false)
  }
  return (
    <>
      <button
        type="button"
        className={'google-panel' + (attention ? ' attention' : connected ? ' linked' : '')}
        onClick={() => show(true)}
      >
        <span className="symbol">
          <CalendarCheck2 />
        </span>
        <span>
          <b>Google Calendar</b>
          <small aria-live="polite">{message}</small>
        </span>
        <ChevronRight />
      </button>
      {open && (
        <Fold title="Google Calendar" onClose={close}>
          <div className="stack">
            <div className="bill-detail">
              <small>{email ?? 'Demostración'}</small>
              <h3>Pórtico · {name}</h3>
            </div>
            {pausing ? (
              <>
                <p>
                  Se detendrá la sincronización de este condominio en tu cuenta. Los eventos que ya están
                  en Google Calendar conservarán sus avisos hasta que los retires o reanudes la
                  sincronización.
                </p>
                <div className="actions">
                  <button className="secondary" onClick={() => pause(false)}>
                    Cancelar
                  </button>
                  <button
                    className="primary"
                    onClick={() => {
                      pause(false)
                      void controls?.pause()
                    }}
                  >
                    Confirmar pausa
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>
                  Los vencimientos pendientes desde hoy se envían a un calendario separado. Se incluye el
                  condominio, el proveedor, la categoría y la fecha. El monto y el comentario quedan en
                  Pórtico.
                </p>
                <p className="caption">
                  Al editar, pagar o retirar una cuenta, Pórtico actualiza sus eventos. Si anulas el
                  pago, el aviso vuelve si aún corresponde. Los cambios que hagas en Google no modifican
                  la contabilidad.
                </p>
                <div className="insight">
                  <BellRing />
                  Activa la sincronización de este calendario y las notificaciones en tu celular. Los
                  avisos se programan para las 9 a. m. de Santo Domingo, el día del pago previsto y con
                  la anticipación elegida.
                </div>
                <p className="caption">
                  Mantén Pórtico abierto y conectado para enviar cambios. Si Google vuelve a pedir
                  permiso, pulsa Reconectar. Los avisos ya guardados funcionan con Pórtico cerrado. Evita
                  importar también el archivo .ics.
                </p>
                {!model ? (
                  <p>
                    Para activar los avisos, entra en la aplicación con tu cuenta de Google como
                    administrador.
                  </p>
                ) : (
                  <>
                    <p role="status" className={attention || status === 'problem' ? 'warn' : 'caption'}>
                      {message}
                    </p>
                    <div className="actions">
                      {state?.active && (
                        <button className="link" disabled={busy} onClick={() => pause(true)}>
                          <Pause />
                          Pausar
                        </button>
                      )}
                      {connected || status === 'problem' ? (
                        <button
                          className="secondary"
                          onClick={() => {
                            controls?.retry()
                          }}
                        >
                          <RefreshCw />
                          {connected ? 'Sincronizar ahora' : 'Reintentar'}
                        </button>
                      ) : (
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() => void controls?.connect()}
                        >
                          <CalendarCheck2 />
                          {busy ? 'Conectando…' : action}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </Fold>
      )}
    </>
  )
}

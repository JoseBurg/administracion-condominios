import { useState, type FormEvent } from 'react'
import { ArrowRight, Mail, ShieldCheck } from 'lucide-react'
import { login, type SignIn } from './api.ts'
import { Logo, ErrorBox, errorText } from './ui.tsx'

export function Login({
  demo,
  loading,
  err,
  connected,
  done,
}: {
  demo: boolean
  loading: boolean
  err: string
  connected: boolean
  done: () => Promise<void>
}) {
  const [mode, change] = useState<'password' | 'register' | 'reset'>('password')
  const [status, notice] = useState(''),
    [error, fail] = useState(''),
    [working, set] = useState(false)
  const waiting = loading || working
  const [knownCalendar] = useState(() => {
    try {
      return localStorage.getItem('portico-calendar-login') === '1'
    } catch {
      return false
    }
  })
  const [withCalendar, include] = useState(knownCalendar)
  const label = { password: 'Iniciar sesión', register: 'Crear cuenta', reset: 'Enviar enlace' }[mode]
  async function enter(method: SignIn, fields?: FormData) {
    if (waiting) return
    fail('')
    notice('')
    set(true)
    try {
      const info = await login(
        method,
        String(fields?.get('email') || '').trim(),
        String(fields?.get('password') || ''),
      )
      if (info) {
        notice(info)
        change('password')
      } else await done()
    } catch (e) {
      fail(errorText(e))
    } finally {
      set(false)
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void enter(mode, new FormData(e.currentTarget))
  }
  return (
    <main className="login">
      <div className="login-card">
        <div className="welcome">
          <Logo />
          <h1>La vida financiera de tu condominio.</h1>
          <p>Pagos, gastos y cuentas claras para toda la comunidad.</p>
        </div>
        <div className="access">
          <ShieldCheck size={32} />
          <h2>
            {demo
              ? 'Explora Pórtico'
              : mode === 'register'
                ? 'Crear cuenta'
                : mode === 'reset'
                  ? 'Recupera tu acceso'
                  : 'Acceso al condominio'}
          </h2>
          <p>
            {demo
              ? import.meta.env.MODE === 'pages'
                ? 'Prueba ambos perfiles con datos ficticios. Los cambios se pierden al recargar. Evita usar información real.'
                : 'Entorno local con dos edificios ficticios. Los cambios se reinician al detener el servidor.'
              : mode === 'register'
                ? 'La administración debe autorizar tu correo antes de que puedas consultar un edificio.'
                : mode === 'reset'
                  ? 'Escribe el correo asociado a tu cuenta.'
                  : 'Usa el correo autorizado por la administración.'}
          </p>
          {status && (
            <div role="status" className="insight">
              {status}
            </div>
          )}
          {(error || err) && <ErrorBox>{error || err}</ErrorBox>}
          {loading ? (
            <span role="status">Preparando tu espacio…</span>
          ) : !connected ? (
            <button className="secondary" onClick={() => location.reload()}>
              Reintentar
            </button>
          ) : demo ? (
            <>
              <button className="primary" disabled={waiting} onClick={() => enter('manager')}>
                Entrar como administrador <ArrowRight />
              </button>
              <button className="secondary" disabled={waiting} onClick={() => enter('resident')}>
                Entrar como propietario
              </button>
            </>
          ) : (
            <>
              {mode === 'password' && (
                <button
                  disabled={waiting}
                  className="secondary"
                  onClick={() => enter(withCalendar ? 'google-calendar' : 'google')}
                >
                  Continuar con Google <ArrowRight />
                </button>
              )}
              {mode === 'password' && knownCalendar && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={withCalendar}
                    disabled={waiting}
                    onChange={(e) => include(e.target.checked)}
                  />
                  Sincronizar mis calendarios de Pórtico
                </label>
              )}
              <form className="fields" key={mode} onSubmit={submit}>
                <label>
                  Correo electrónico
                  <input
                    name="email"
                    required
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    placeholder="nombre@ejemplo.com"
                  />
                </label>
                {mode !== 'reset' && (
                  <label>
                    Contraseña
                    <input
                      name="password"
                      type="password"
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      required
                      minLength={mode === 'register' ? 10 : 1}
                      placeholder={mode === 'register' ? 'Mínimo 10 caracteres' : ''}
                    />
                  </label>
                )}
                <button className="primary" disabled={waiting}>
                  {mode === 'reset' ? <Mail /> : <ArrowRight />}
                  {working ? 'Un momento…' : label}
                </button>
              </form>
              <div className="auth-options">
                {mode === 'password' ? (
                  <>
                    <button
                      disabled={waiting}
                      className="link"
                      onClick={() => {
                        fail('')
                        notice('')
                        change('register')
                      }}
                    >
                      Crear cuenta
                    </button>
                    <button
                      disabled={waiting}
                      className="link"
                      onClick={() => {
                        fail('')
                        notice('')
                        change('reset')
                      }}
                    >
                      Olvidé mi contraseña
                    </button>
                  </>
                ) : (
                  <button
                    disabled={waiting}
                    className="link"
                    onClick={() => {
                      fail('')
                      change('password')
                    }}
                  >
                    Volver a iniciar sesión
                  </button>
                )}
              </div>
            </>
          )}
          {import.meta.env.MODE === 'github' && (
            <a className="demo-link" href="../preview/">
              Explorar una demostración con datos ficticios
            </a>
          )}
          {import.meta.env.MODE === 'pages' && (
            <a className="demo-link" href="../app/">
              Volver al acceso de mi condominio
            </a>
          )}
        </div>
      </div>
    </main>
  )
}

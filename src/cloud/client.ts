import { initializeApp, type FirebaseOptions } from 'firebase/app'
import {
  browserSessionPersistence,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import type { createStore } from './store.ts'
import type { observeCalendar } from './calendar.ts'
import { scope } from './googleEvents.ts'
import { ApiError, asApiError } from './errors.ts'

const project = {
  projectId: 'administracion-condomini-1ab49',
  authDomain: 'administracion-condomini-1ab49.firebaseapp.com',
  storageBucket: 'administracion-condomini-1ab49.firebasestorage.app',
  messagingSenderId: '337223445814',
  appId: '1:337223445814:web:5831d0731845a8da8c1797',
}
const local = import.meta.env.DEV && import.meta.env.MODE === 'emulator'
async function settings(): Promise<FirebaseOptions> {
  if (local)
    return {
      apiKey: 'demo-only',
      appId: '1:000000000000:web:0000000000000000000000',
      projectId: 'demo-portico',
      authDomain: 'localhost',
    }
  if (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_API_KEY)
    return { ...project, apiKey: import.meta.env.VITE_FIREBASE_API_KEY }
  const apiKey = import.meta.env.VITE_FIREBASE_BROWSER_KEY
  if (!apiKey)
    throw new ApiError('Falta la configuración web del sitio. Contacta con la administración.')
  return { ...project, apiKey }
}
export type LoginAction = 'google' | 'google-calendar' | 'password' | 'register' | 'reset'
function provider(calendar: boolean) {
  const google = new GoogleAuthProvider()
  if (calendar) google.addScope(scope)
  return google
}
export async function connect() {
  const app = initializeApp(await settings())
  const auth = getAuth(app)

  if (local) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  }
  await setPersistence(auth, browserSessionPersistence)
  await auth.authStateReady()
  let access: ReturnType<typeof createStore> | undefined
  let activeId = ''
  let observe: typeof observeCalendar | undefined
  let permission: { uid: string; token: string; expires: number } | undefined
  function remember(uid: string, token?: string) {
    if (!token || auth.currentUser?.uid !== uid)
      throw new ApiError('No se recibió permiso de Google Calendar.')
    permission = { uid, token, expires: Date.now() + 60 * 60 * 1000 }
    window.dispatchEvent(new Event('portico-calendar-authorized'))
    try {
      localStorage.setItem('portico-calendar-login', '1')
    } catch {
      /* Almacenamiento opcional. */
    }
    return token
  }
  function calendar(
    home: Parameters<typeof observeCalendar>[2],
    notify: Parameters<typeof observeCalendar>[4],
  ) {
    const user = auth.currentUser
    if (!user || user.uid !== activeId || !boundDb || !observe) return
    const uid = user.uid
    const grant = {
      read: () =>
        permission &&
        permission.uid === uid &&
        auth.currentUser?.uid === uid &&
        permission.expires > Date.now()
          ? permission.token
          : undefined,
      forget: () => {
        if (permission?.uid === uid) permission = undefined
      },
      request: async () => {
        if (
          auth.currentUser?.uid !== uid ||
          !user.providerData.some((x) => x.providerId === 'google.com')
        )
          throw new ApiError(
            'Entra con Google usando el mismo correo autorizado en Pórtico para conectar el calendario.',
          )
        if (local) throw new ApiError('El emulador no conecta con Google Calendar.')
        const google = provider(true)
        google.setCustomParameters({ login_hint: user.email!, prompt: 'consent' })
        const result = await reauthenticateWithPopup(user, google)
        return remember(uid, GoogleAuthProvider.credentialFromResult(result)?.accessToken)
      },
    }
    return observe(boundDb, uid, home, grant, notify)
  }
  let boundDb: Awaited<ReturnType<typeof openDatabase>> | undefined
  async function openDatabase() {
    const { getFirestore, connectFirestoreEmulator } = await import('firebase/firestore')
    const db = getFirestore(app)
    if (local) connectFirestoreEmulator(db, '127.0.0.1', 8087)
    return db
  }
  let database: ReturnType<typeof openDatabase> | undefined
  async function bind() {
    const user = auth.currentUser
    if (!user?.email || !user.emailVerified)
      throw new ApiError('Verifica tu correo e inicia sesión de nuevo.', '401')
    if (!access || activeId !== user.uid) {
      database ??= openDatabase()
      const [db, { createStore }, { observeCalendar: listen }] = await Promise.all([
        database,
        import('./store.ts'),
        import('./calendar.ts'),
      ])
      if (auth.currentUser?.uid !== user.uid) throw new ApiError('La sesión cambió.', '401')
      activeId = user.uid
      boundDb = db
      observe = listen
      access = createStore(db, { uid: user.uid, email: user.email })
    }
    return access
  }
  async function out() {
    permission = undefined
    access = undefined
    activeId = ''
    await signOut(auth)
  }
  async function enter(method: LoginAction, email = '', password = ''): Promise<string | null> {
    try {
      if (method === 'reset') {
        await sendPasswordResetEmail(auth, email)
        return 'Si hay una cuenta registrada, recibirás un enlace de recuperación.'
      }
      const result =
        method === 'google' || method === 'google-calendar'
          ? await signInWithPopup(auth, provider(method === 'google-calendar'))
          : method === 'register'
            ? await createUserWithEmailAndPassword(auth, email, password)
            : await signInWithEmailAndPassword(auth, email, password)
      if (!result.user.emailVerified) {
        try {
          await sendEmailVerification(result.user)
        } finally {
          await out()
        }
        return 'Abre el enlace de verificación que te enviamos y después inicia sesión.'
      }
      if (method === 'google-calendar') {
        const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken
        if (token) remember(result.user.uid, token)
      }
      return null
    } catch (err) {
      throw asApiError(err)
    }
  }
  if (auth.currentUser && !auth.currentUser.emailVerified) await out()
  return {
    enter,
    out,
    bind,
    calendar,
    logged: Boolean(auth.currentUser),
    uid: () => auth.currentUser?.uid ?? '',
  }
}

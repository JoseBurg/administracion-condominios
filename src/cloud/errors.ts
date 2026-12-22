export class ApiError extends Error {
  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
  code?: string
}
const messages: Record<string, string> = {
  P_LOGIN: 'Vuelve a entrar con un correo verificado.',
  P_ACCESS: 'Tu cuenta no tiene permisos para esta operación.',
  P_RATE: 'La tarifa debe entrar en vigor en un mes abierto desde el actual.',
  P_PERIOD: 'Verifica las fechas de caja, de apertura y de vigencia.',
  P_LOCKED: 'El mes de caja está cerrado.',
  P_UNIT: 'Comprueba la unidad y su período de actividad.',
  P_DUP: 'Ya existe un movimiento similar. Revisa si se trata de otro pago.',
  P_BILL_DUP: 'Ya existe una cuenta de este proveedor con el mismo concepto y vencimiento.',
  P_BILL_LINK: 'Para cambiar este pago, anúlalo y vuelve a registrarlo desde Cuentas por pagar.',
  P_PROTECTED: 'No se puede modificar tu propio acceso ni el de la cuenta fundadora.',
  P_STALE: 'Hay cambios más recientes. Actualiza la vista y revisa la información.',
  P_SIZE: 'Se alcanzó el límite para esta operación. Divide la importación en lotes más pequeños.',
  P_BOOK:
    'El libro mensual alcanzó el tamaño permitido. Solicita asistencia antes de añadir más registros.',
  P_LABEL: 'Ya hay una unidad con ese identificador.',
  P_INVALID: 'Verifica los campos, las fechas y los importes.',
  'permission-denied': 'Acceso denegado. Revisa los permisos de tu cuenta y las reglas de Firestore.',
  'failed-precondition':
    'La consulta no está disponible. Comprueba que se publicaron los índices de Firestore.',
  unavailable: 'El servicio no está disponible. Comprueba tu conexión y recarga la página.',
  'auth/invalid-credential': 'El correo o la contraseña son incorrectos.',
  'auth/popup-closed-by-user': 'Se cerró la ventana de Google. Puedes volver a intentarlo.',
  'auth/popup-blocked': 'Permite las ventanas emergentes para entrar con Google.',
  'auth/user-mismatch': 'Selecciona la misma cuenta de Google con la que entraste a Pórtico.',
  'auth/invalid-oauth-scope': 'No se pudo solicitar el permiso para Google Calendar.',
  'auth/redirect-cancelled-by-user': 'La autorización se canceló. Puedes intentarlo de nuevo.',
  'auth/unauthorized-domain': 'Falta autorizar este dominio en Firebase Authentication.',
  'auth/operation-not-allowed': 'El proveedor de acceso no está activo en Firebase Authentication.',
  'auth/too-many-requests': 'Espera unos minutos antes de volver a intentarlo.',
  'auth/weak-password': 'Elige una contraseña más segura.',
  'auth/email-already-in-use': 'Si ya tienes cuenta, inicia sesión o recupera tu contraseña.',
  'auth/network-request-failed': 'Comprueba tu conexión antes de volver a intentarlo.',
}
export function asApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e
  const code = (e as { code?: string })?.code ?? (e as Error)?.message
  return new ApiError(
    messages[code] ?? 'No se pudo completar la operación. Actualiza la vista y vuelve a intentarlo.',
    code,
  )
}

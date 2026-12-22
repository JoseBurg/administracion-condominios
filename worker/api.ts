import { command, type Command } from './schema.ts'
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    },
  })
}
const errors: Record<string, [number, string]> = {
  P_LOGIN: [401, 'Inicia sesión con un correo verificado.'],
  P_ACCESS: [403, 'No tienes permiso para esta operación.'],
  P_PERIOD: [422, 'Período fuera del rango permitido. Revisa las fechas de apertura y cierre.'],
  P_RATE: [422, 'La tarifa solo puede cambiar desde el mes actual, en períodos abiertos.'],
  P_LOCKED: [409, 'La caja de ese mes ya está cerrada.'],
  P_UNIT: [422, 'La unidad no está disponible en ese condominio o período.'],
  P_BILL_DUP: [409, 'Ya existe una cuenta de este proveedor con el mismo concepto y vencimiento.'],
  P_BILL_LINK: [409, 'Anula el pago y vuelve a registrarlo desde Cuentas por pagar.'],
  P_DUP: [
    409,
    'Hay otro movimiento similar. Verifica que no estés registrando el mismo pago dos veces.',
  ],
  P_PROTECTED: [403, 'No puedes modificar tu propio acceso ni el de la cuenta principal.'],
  P_STALE: [409, 'El movimiento fue modificado. Actualiza los datos antes de continuar.'],
  '23505': [409, 'Ese identificador ya existe. Comprueba el registro antes de repetirlo.'],
  '23514': [422, 'Hay un valor o rango de fechas incorrecto.'],
}
export type Rpc = (user: string, command: Command) => Promise<unknown>
export async function handle(req: Request, authenticate: () => Promise<string | null>, run: Rpc) {
  if (req.method !== 'POST') return json({ error: 'Usa POST.' }, 405)
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return json({ error: 'Se requiere JSON.' }, 415)
  const origin = req.headers.get('origin')
  if (origin && origin !== new URL(req.url).origin) return json({ error: 'Origen no permitido.' }, 403)
  const id = await authenticate().catch(() => null)
  if (!id) return json({ error: 'La sesión ha caducado. Vuelve a iniciar sesión.' }, 401)
  const max = 384 * 1024
  if (Number(req.headers.get('content-length')) > max)
    return json({ error: 'Divide la importación en lotes más pequeños.' }, 413)
  const raw = await req.text()
  if (raw.length > max) return json({ error: 'La solicitud es demasiado grande.' }, 413)
  let input
  try {
    input = JSON.parse(raw)
  } catch {
    return json({ error: 'Datos inválidos.' }, 400)
  }
  const result = command.safeParse(input)
  if (!result.success)
    return json({ error: 'Verifica los campos, fechas, montos y unidades del formulario.' }, 422)
  try {
    return json(await run(id, result.data))
  } catch (e) {
    const err = e as { message: string; code?: string }
    const code = Object.hasOwn(errors, err.message) ? err.message : err.code || ''
    if (Object.hasOwn(errors, code)) {
      const [status, error] = errors[code]
      return json({ error, code }, status)
    }
    const ref = crypto.randomUUID()
    console.error('portico.database', { ref, op: result.data.op, code: err.code })
    return json({ error: 'No se pudo completar la operación. Referencia ' + ref }, 500)
  }
}

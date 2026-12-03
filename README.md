# Torre Carlitin IV · Administración residencial

Versión 0.2.0. Aplicación estática responsive (HTML, CSS, JavaScript), con Supabase Auth, PostgreSQL y Storage. Puede alojarse en GitHub Pages sin servidor propio. Los datos de demostración son ficticios, usan los códigos y cuotas visibles de referencia y **no son una importación**. No introduzca información real en el modo demo (localStorage sin autenticación).

## Probar en Windows

1. Descomprima el ZIP y abra la carpeta del proyecto en VS Code.
2. Abra una terminal en la carpeta y ejecute `python -m http.server 8000` (o `py -m http.server 8000`).
3. Abra `http://localhost:8000`. La configuración vacía activa el modo demo local. Puede alternar entre administrador y propietario en la barra lateral. Si cambia a modo propietario, el apartamento de muestra es 2A.
4. Para limpiar la demo, borre el almacenamiento del sitio del navegador (`carlitin-demo-v1`).

## Conectar Supabase (proyecto independiente del gimnasio)

1. Entre en https://supabase.com/dashboard y cree un proyecto nuevo, por ejemplo `torre-carlitin-iv`.
2. En SQL Editor > New query, pegue `supabase/schema.sql` completo y ejecútelo **una sola vez**. El script crea tablas, índices, políticas RLS, RPC de reportes, bitácora y bucket privado de comprobantes. No lo ejecute en una base con tablas existentes de igual nombre.
3. En Project Settings / API Keys (o Connect), copie Project URL y la clave **publishable**. Edite `config.js`:

```js
export const SUPABASE_URL = 'https://TU-PROYECTO.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_...';
```

Nunca coloque una clave `service_role`, `sb_secret_...`, contraseña de base de datos o credenciales de usuarios en este archivo ni en GitHub. La clave publishable es pública y requiere RLS correctamente configurado.

4. En Authentication > configuración de proveedores, deshabilite el registro público de nuevos usuarios y conserve Email/Password. En Authentication > Users > Add user, cree el administrador con su correo y una contraseña fuerte. Verifique el correo conforme al mecanismo de alta seleccionado. No comparta la contraseña administrativa.
5. En SQL Editor, asigne el rol (reemplace el correo por el verdadero):

```sql
insert into public.profiles (id, role, apartment_id)
select id, 'admin', null from auth.users
where email = 'administrador@ejemplo.com';
```

6. Recargue la aplicación e inicie sesión. En Configuración, defina primero el saldo de apertura y fecha inicial del libro. El saldo corresponde al instante inmediatamente anterior al primer día incluido. No ingrese movimientos históricos antes de esa fecha sin planificar la migración.
7. Si dispone del archivo privado 02-historico-carlitin-privado.sql, ejecútelo en SQL Editor ANTES de introducir apartamentos o movimientos y después de crear el esquema. No publique ese archivo. En caso contrario, registre los apartamentos y las cuotas vigentes. No cargue el Excel sin conciliarlo: las 14 cuotas visibles suman RD$110,000 y el total de la captura indica RD$117,700. Falta determinar la diferencia. El saldo y las fechas reales deben proceder de los archivos completos.

## Alta de un propietario

Cree una cuenta individual por propietario en Authentication > Users. En SQL Editor, sustituya el correo y el código de apartamento:

```sql
insert into public.profiles (id, role, apartment_id)
select u.id, 'owner', a.id
from auth.users u cross join public.apartments a
where u.email='propietario@ejemplo.com' and a.code='2A';
```

Compruebe que se insertó exactamente una fila. Esta versión admite una cuenta vinculada a un apartamento, con varios usuarios para el mismo apartamento si se necesita. Un propietario con varias unidades requerirá ampliar el modelo a una tabla de membresías. No se permite que un usuario modifique su propio rol. Revocar un perfil desde SQL Editor elimina su acceso a los datos; también se puede deshabilitar su cuenta en Auth. En caso de cambio de propietario, revise permisos e historial antes de reasignar el apartamento.

## GitHub Pages

1. Cree un repositorio nuevo `torre-carlitin-iv` (solo código y configuración pública; no suba Excel, PDF de recibos ni datos privados). Si usa una opción de alojamiento que exija repositorio público, recuerde que su código será visible; la base de datos seguirá protegida por RLS. Alternativa: repositorio privado y un servicio de despliegue compatible.
2. Suba todos los archivos de esta carpeta a la rama `main` (no la carpeta externa). Incluya `.nojekyll`.
3. Settings > Pages > Build and deployment > Deploy from a branch > `main` > `/ (root)` > Save. Espere a que GitHub muestre el enlace publicado. No requiere npm para desplegar.
4. Pruebe el enlace HTTPS con administrador y propietario en ventanas separadas. En Supabase Authentication URL Configuration, configure Site URL y las URLs de redirección autorizadas que utilice para futuras invitaciones o restablecimiento de contraseña.

## Cómo operar

- Apartamentos: modificar cuotas futuras; las cuotas generadas conservan su monto original. Desactivar una unidad no borra su historial.
- Cuotas: elegir mes y pulsar Generar ordinarias; no se duplican cuotas ordinarias activas. Las cuotas extraordinarias y mora se crean manualmente para un apartamento o todos los activos. No se calcula mora automáticamente (se requiere definir la regla aprobada).
- Cobros: registrar un movimiento de ingreso por cada obligación; puede ser parcial, anticipado o atrasado. Si un depósito cubre varias obligaciones, dividirlo en líneas que sumen el total del depósito; no registrar de nuevo el depósito completo. No se admite exceder el monto de una obligación; los anticipos de una cuota futura requieren generar esa cuota primero.
- Gastos: registrar fecha real, categoría, descripción y monto. Elija compartir únicamente si el detalle y el comprobante pueden ser vistos por todos los propietarios. Nómina individual y otros datos sensibles deben quedar sin compartir.
- Recibos: un PDF/JPG/PNG/WEBP de hasta 10 MB por movimiento. Para reemplazarlo, adjunte otro al editar. Se guarda en un bucket privado y se abre con enlace temporal. La demo no sube archivos.
- Presupuesto: ingresar cada partida mensual; puede copiar las partidas faltantes del mes previo. Los ingresos ordinarios, extraordinarios y mora provienen de las obligaciones generadas; Otros ingresos es una partida separada.
- Reportes: seleccione mes, genere CSV de resúmenes, movimientos y cuotas o use PDF mensual/anual (impresión del navegador > Guardar como PDF). El CSV de pendientes sale del filtro que seleccione. El reporte anual se calcula por flujo de caja, no sumando saldos mensuales.
- Correcciones: editar o anular movimientos; una anulación conserva el registro, pero lo excluye de saldos. Para anular una cuota con cobros, primero corregir/anular los cobros. La bitácora SQL conserva cambios de tablas, incluyendo valores anteriores, y no se expone a propietarios. No se implementa cierre contable irreversible en esta versión.

## Criterio contable y de proyección

`saldo cierre = saldo anterior + ingresos de caja - egresos de caja`

`pendiente del mes = obligaciones generadas para el mes - pagos aplicados a ellas hasta el último día del mes`

`proyección = saldo actual + pendiente del mes + otros ingresos presupuestados restantes - gastos presupuestados restantes`

Para cada categoría, el pendiente de ejecución del presupuesto es `max(presupuesto - realizado, 0)`; los excesos ya afectan el saldo actual. La deuda anterior se informa por separado y no se presupone cobrable. No se incluyen gastos sin presupuesto aún no realizados. Para meses futuros el saldo se arrastra desde el último movimiento registrado; no representa un cierre confirmado. Para una proyección confiable, genere las obligaciones del mes y complete todas las partidas del presupuesto. El saldo de apertura no debe mezclarse con ingresos del mes. Los reportes históricos pueden cambiar si se corrigen registros; la fecha de anulación no funciona como una contrapartida de caja en esta versión.

## Accesos y controles

| Función | Administrador | Propietario |
| --- | --- | --- |
| Resúmenes generales y presupuesto | Sí | Sí, solo lectura |
| Cuotas y pagos individuales | Todos | Solo su apartamento |
| Gastos y recibos comunes | Todos | Solo los marcados como compartidos |
| Nómina y movimientos reservados | Sí | No (solo totales por categoría) |
| Modificaciones | Sí | No |
| Alta de cuentas | Supabase Dashboard | No |

Las políticas RLS están en la base y no dependen del menú de la interfaz. `month_summary` devuelve agregados y exige una cuenta con perfil autorizado. Las rutas de Storage no son públicas. Los enlaces firmados pueden ser usados por quien los tenga hasta que expiren (90 segundos). Nunca suba documentos con datos personales innecesarios. Antes de producción, ejecute las comprobaciones de seguridad, habilite MFA para la cuenta de gestión de Supabase, revise backups y exportaciones, y supervise errores y límites del servicio.

## Verificación antes de utilizar datos reales

`npm test` ejecuta las pruebas locales del modelo (Node 20+). El despliegue en Supabase no ha sido ejecutado ni verificado con credenciales reales. La siguiente lista debe completarse en un proyecto de prueba antes de migrar:

- Crear administrador, propietario 2A, propietario de otra unidad y usuario sin perfil; comprobar inicio de sesión y que cada uno recibe únicamente datos permitidos.
- Intentar consultar/editar filas directamente con la clave publishable y el token de un propietario (sin confiar en el menú). La consulta de otras unidades no debe devolver filas; la edición debe fallar. El usuario sin perfil no debe recibir resumen ni documentos.
- Verificar que el propietario no pueda abrir comprobantes de otro apartamento ni documentos de gastos reservados; sí puede abrir los suyos y los compartidos. No usar URLs públicas.
- Registrar cuotas, abonos parciales, anticipos, gastos, presupuesto, edición y anulación. Comparar los resultados del RPC con un cálculo manual.
- Probar el flujo de PDFs, CSV, móvil, login/logout y persistencia entre dispositivos.
- Validar límites, formatos y datos de migración, especialmente saldos iniciales, cuotas anticipadas, moras y depósitos distribuidos en varias cuotas. Si hay pagos anteriores al inicio del libro, retroceder la fecha de apertura a un período que permita registrarlos o diseñar una migración de saldos de obligaciones, evitando duplicar caja.
- Revisar recuperación de contraseña, copias de seguridad, concurrencia entre dispositivos y reportes antes de uso oficial. Esta versión no incorpora notificaciones automáticas, conciliación bancaria ni autoservicio de contraseñas.

Documentación: https://supabase.com/docs/guides/database/postgres/row-level-security · https://supabase.com/docs/guides/storage/security/access-control · https://supabase.com/docs/guides/auth/passwords

## Exoneración e histórico
En Apartamentos, editar el mes inicial de exoneración y el mes final opcional. No se crean cuotas ordinarias ni mora en ese intervalo; extraordinarias quedan permitidas. No se puede aplicar una exoneración retroactiva sobre cuotas activas sin conciliar. Se conserva la tarifa nominal. Un intervalo por apartamento; cambios quedan en bitácora. El histórico importado representa cobros observados, no todas las obligaciones: no generar cuotas retrospectivas con tarifas actuales hasta conciliar.

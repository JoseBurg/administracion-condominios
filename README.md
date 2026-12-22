# Pórtico

Aplicación web en español para administrar varios condominios en pesos dominicanos. La web está hecha en React y TypeScript. Usa Firebase Authentication para entrar con Google o correo verificado, Cloud Firestore para la contabilidad y GitHub Pages para publicar la aplicación. El libro de caja y las cuotas por período se calculan por separado.

[Entrar a Pórtico](https://joseburg.github.io/administracion-condominios/app/) · [Explorar la demostración](https://joseburg.github.io/administracion-condominios/preview/)

Para el primer ingreso, pulsa **Continuar con Google** con la cuenta autorizada en Firebase. La invitación de administración se activa una sola vez. En la demostración puedes probar los dos perfiles con datos ficticios que se restablecen al recargar. Evita introducir allí información real.

## Probar en local

Usa Node.js 24 LTS (24.14 o posterior) y npm. Desde la raíz del proyecto ejecuta

```sh
npm ci
npm run dev
```

Abre [la demo local](http://127.0.0.1:5173) y elige administrador o propietario. Hay dos edificios ficticios. La demo local usa un simulador independiente con PGlite. Para probar el sistema de producción en local, sigue la sección de emuladores en la [guía de Firebase](OPERACION.md). Los cambios se pierden al reiniciarlo. El selector de identidades solo está disponible en las demostraciones. No introduzcas datos reales en esta modalidad ni expongas el servidor de desarrollo a Internet.

## Operación

| Función | Administración | Propietario |
| --- | --- | --- |
| Consultar las finanzas generales del edificio | Sí | Totales sin descripciones ni nombres |
| Ver movimientos detallados | Toda la caja | Sus cobros desde la fecha autorizada |
| Consultar cuotas | Todas las unidades | Sus unidades |
| Programar cuentas por pagar y consultar el calendario | Sí | Sin acceso |
| Generar reportes mensuales o anuales | Sí | Sí |
| Preparar la lista de pendientes para grupos | Sí | Sin acceso |
| Corregir, anular e importar | Sí | Sin acceso |
| Configurar unidades, cuotas, cierres y accesos | Sí | Sin acceso |

Después de [activar la invitación](OPERACION.md), la cuenta principal crea edificios con el botón **+** del encabezado. Cada persona puede tener un perfil distinto en cada edificio. Los permisos se conceden en **Configuración → Accesos**. El correo verificado se vincula al UID de Firebase al primer ingreso. Dar acceso no envía un correo automático.

1. Define el primer mes contable y el saldo inmediatamente anterior. El saldo inicial se fija al crear el edificio. Revisa ambos antes de cargar el libro.
2. Agrega las unidades. La cuota base se aplica por defecto. Puedes indicar una tarifa individual desde el primer mes de cada unidad.
3. En **Configuración → Cuotas**, programa cambios desde el mes actual o uno posterior. Las tarifas individuales tienen prioridad. Para volver a la cuota general, elige una unidad y deja vacío el importe. Una actualización con la misma vigencia sustituye esa tarifa y queda en el historial.
4. En **Cuotas**, usa **Cobrar** para proponer la diferencia pendiente. En **Nuevo movimiento**, indicar apartamento y mes propone la tarifa. El importe recibido admite abonos sin modificar la tarifa.
5. En **Reportes**, elige un mes o **Todo el año**. Puedes guardar un PDF desde la impresión del navegador o descargar un CSV en UTF-8. El libro y las cuotas tienen exportaciones propias.
6. Revisa los movimientos y el respaldo antes de cerrar caja. El cierre abarca meses completos ya terminados y es irreversible desde la interfaz. Un cobro posterior puede aplicarse a una cuota anterior sin tocar la caja cerrada.

## Cuentas por pagar

1. Elige el condominio y abre **Cuentas por pagar → Nueva cuenta**. Indica proveedor, concepto, categoría de gasto, monto y vencimiento. Puedes elegir un día del calendario antes de abrir el formulario.
2. Ajusta el aviso de 0 a 30 días. El valor inicial es 7 y con 0 se avisa el día del vencimiento. Para servicios recurrentes puedes crear 2, 3, 6 o 12 vencimientos mensuales independientes. Si eliges el 31 de enero, el segundo vence el último día de febrero y el tercero el 31 de marzo. Puedes editar el importe de cada factura al recibirla.
3. **Resumen** destaca lo que requiere atención según la fecha de Santo Domingo. Las tarjetas del calendario filtran todas las pendientes, incluidas las de otros meses. Pulsa una fecha para ver sus cuentas. **Pagadas** agrupa por mes de vencimiento.
4. Cuando ya hayas pagado al proveedor, abre la cuenta y usa **Registrar pago** con la fecha real. Esto registra el importe completo una vez en **Movimientos** y en los reportes de caja del período del pago. Evita duplicarlo como gasto manual o en una importación. Pórtico no realiza transferencias bancarias.
5. Si hay un error, puedes anular el gasto en **Movimientos** mientras la caja esté abierta. La factura volverá a pendientes y podrás editarla. **Retirar** elimina solo el vencimiento pendiente seleccionado y deja constancia en el historial.

### Avisos de Google Calendar

1. Entra con Google como administrador. En **Cuentas por pagar**, debajo del calendario, abre **Google Calendar → Conectar con Google** y concede el permiso en la misma cuenta. Actívalo una vez por condominio.
2. Pórtico crea un calendario separado para ese condominio. Envía el proveedor, la categoría, el nombre del condominio y la fecha de cada cuenta pendiente desde hoy. El monto y los comentarios se quedan en Pórtico. Las modificaciones de Google Calendar no cambian la caja.
3. En el celular abre Google Calendar con la misma cuenta. Comprueba que el calendario de Pórtico esté visible, tenga la [sincronización activa](https://support.google.com/calendar/answer/6261951?hl=es) y que la aplicación tenga permiso para [mostrar notificaciones](https://support.google.com/calendar/answer/37242?hl=es). Los avisos se programan a las 9 a. m. de Santo Domingo el día del vencimiento y con los días previos elegidos. Si ese momento ya pasó, consulta la agenda de Pórtico.
4. Mientras Pórtico esté abierto y autorizado, se enviarán las altas y modificaciones y se retirarán los eventos de las cuentas pagadas o eliminadas. Una anulación vuelve a programar la cuenta si su fecha es hoy o posterior. Espera a ver **Actualizado** antes de cerrar la pestaña. Los avisos que ya están en Google Calendar siguen funcionando con la web cerrada.
5. Al iniciar sesión en este navegador puedes marcar **Sincronizar mis calendarios de Pórtico**. Tras una recarga o si caducó el permiso temporal, pulsa **Reconectar con Google**. Pórtico aplicará los cambios pendientes. **Pausar** detiene el envío de cambios para ese condominio y conserva los eventos ya creados.

**Exportar calendario** descarga una copia independiente en formato `.ics`. Evita importar los mismos vencimientos si activaste la conexión con Google. Los registros importados con anterioridad se administran manualmente.

## Reportes financieros y para grupos

En **Reportes**, selecciona el mes o **Todo el año**. El informe financiero muestra los ingresos y gastos en dos gráficos de anillo. Los porcentajes se calculan por separado sobre cada total. El balance del período es la diferencia entre ingresos y gastos. El saldo al corte añade ese balance al saldo inicial.

El historial del PDF conserva los iconos, las etiquetas de categoría y los colores de los importes de **Movimientos**. Los encabezados se repiten en cada página del historial. A partir de cinco categorías, la leyenda de gastos muestra dos pares de categoría e importe por fila. Ocho categorías ocupan cuatro filas.

La administración puede revisar en el historial la fecha, el concepto o comentario registrado, la categoría, la unidad, el mes aplicado, el importe y el saldo después de cada movimiento. Los propietarios reciben el resumen general y solo el detalle de sus pagos autorizados. La versión anual mantiene el desglose por mes.

Para compartir con un grupo, la administración elige **Para grupos**. Se muestra una fila por apartamento con el saldo pendiente de cuota y, cuando corresponda, de mora. El año consolida los meses transcurridos de la selección. Se descuentan los abonos, se incluyen las moras pendientes de cuotas ya pagadas y se omiten las unidades al día. Si hay un pago sin desglosar, la unidad se excluye de la lista y la administración ve un aviso para revisarla.

Puedes copiar el texto, usar el menú de compartir si el dispositivo lo admite o guardar la tabla como imagen, PDF o CSV. Estos formatos omiten nombres, fechas, comentarios, balances de caja y datos del condominio. Para el PDF, desactiva los encabezados y pies del navegador si añade la URL o la fecha. Revisa el período y el destinatario antes de enviar la lista.

## Cuotas cobradas antes de la apertura

El saldo inicial es el efectivo que había antes de comenzar el libro. Para una cuota del primer mes cobrada antes de esa fecha, el administrador puede usar estas opciones mientras el mes esté abierto.

- Si ya se registró en el primer mes, abre **Movimientos → cobro → Ya incluido en el saldo inicial**. Confirma el pago completo. El ingreso sale de caja y el apartamento conserva el importe aplicado. El saldo inicial queda intacto. También puedes abrir el recibo desde **Cuotas → Ver cobro**.
- Si la cuota sigue pendiente y nunca registraste el cobro, selecciona **Cuotas → Ya pagada**. Puedes indicar el importe anterior a la apertura, incluso si fue parcial.
- Si aplicaste un anticipo por error, selecciona **Cuotas → Ver cobro → Eliminar aplicación**. Se elimina el crédito de la unidad sin tocar la caja. Para anular un movimiento ordinario y quitar también el pago del apartamento, abre el movimiento y pulsa **Anular**.

## Vencimientos y recordatorios

1. En **Configuración → Unidades**, agrega o edita el apartamento. Activa **Fijar fecha límite y porcentaje**. Indica el día de cada mes y el porcentaje. Las unidades existentes siguen sin mora automática hasta configurarlas. Al editar puedes elegir el primer mes abierto al que se aplicará la regla. Un cambio posterior conserva las reglas de los meses anteriores.
2. El día límite se incluye hasta el final del día en Santo Domingo. Si el mes termina antes del día elegido, se toma el último día. Una cuota de RD$ 6,900.00 con mora de 5% genera RD$ 345.00 al día siguiente si queda cualquier saldo de cuota. Un abono no reduce la base. El recargo se genera una sola vez por cuota. No se capitaliza ni se registra como ingreso hasta el cobro.
3. En **Cuotas**, revisa las columnas de mora pagada y pendiente. El lápiz permite fijar la mora total de un mes abierto, exonerarla con cero o volver al cálculo automático. Los abonos de mora ya registrados se descuentan del importe exigido. Cada ajuste requiere un motivo y queda en el historial.
4. Usa **Cobrar** para proponer la deuda de un mes. Puedes cambiar la categoría a **Cuota** si solo recibiste el principal. Si quedó únicamente la mora, verás **Cobrar mora**. Confirma siempre el importe y la fecha reales antes de guardar.
5. En **Cuotas → Estado de cuenta**, selecciona el apartamento. Se consultan los períodos disponibles hasta el mes actual, incluso de años anteriores. Puedes copiar el texto, guardar el PDF o compartir desde dispositivos compatibles. Revisa el destinatario antes de enviar. Si hay pagos sin desglose, primero deben aclararse para preparar un recordatorio completo.

## Moras y reportes

Para un recibo de RD$ 6,090.75 que contiene RD$ 290.75 de mora, elige **Cuota y mora** e indica el total recibido y la mora incluida. Los reportes mensual y anual muestran RD$ 5,800.00 en Cuota y RD$ 290.75 en Mora. El ingreso total sigue siendo RD$ 6,090.75. Si se desconoce la mora, se muestra el pago completo en **Cuota y mora sin desglose**. Usa **Movimientos → cobro → Corregir** para completar el dato antes de cerrar el mes.

## Importación desde Excel

Copia las cinco columnas consecutivas y pégalas en **Movimientos → Importar**. Se pueden previsualizar hasta 500 filas por lote, separadas por tabulaciones, con encabezado opcional que comience por Fecha.

| Fecha | Concepto | Gasto | Ingreso | Saldo |
| --- | --- | ---: | ---: | ---: |
| 2026-01-02 | Cuota enero 101 | | 5800.00 | 6300.00 |
| 2026-01-03 | Reparación puerta | 950.50 | | 5349.50 |

Usa AAAA-MM-DD, mes/día/año o serial de Excel con sistema 1900. El separador decimal es el punto. Para las cuotas, escribe el mes en español y termina con el identificador de unidad. El importador comprueba los saldos en el orden de origen y el libro usa fechas de caja. Confirma el saldo previo del bloque frente a la caja ya existente. Los importes de cuota y mora sin desglose quedan por revisar hasta corregirlos. Un posible duplicado cancela el lote entero. Se recomiendan lotes de hasta 200 filas porque también se cuentan las escrituras de resúmenes y pagos.

## Verificar la aplicación

Instala Java 25 para el emulador de Firestore. Tras instalar las dependencias, ejecuta

```sh
npx playwright install chromium
npm run deploy:check
```

También puedes usar Chrome instalado definiendo `CHROME_CHANNEL=chrome`. La comprobación compila, prueba la demo, comprueba las reglas de acceso y ejecuta un registro completo contra emuladores. GitHub Actions usa datos ficticios y no publica en Firebase.

## Publicar en GitHub Pages y configurar Firebase

Lee [la guía de despliegue y operación](OPERACION.md) antes de registrar datos. El proyecto de destino es `administracion-condomini-1ab49`. La versión de producción solo se conecta al proyecto configurado. Permite crear cuentas, verificar el correo y recuperar contraseñas. El registro por sí solo no da acceso a ningún edificio.

- `src/cloud/` administra la sesión, las transacciones de Firestore y las vistas por perfil.
- `firestore.rules` e `firestore.indexes.json` definen las reglas e índices. `firebase.json` configura Firestore y los emuladores.
- `src/` incluye vistas, controles, importación y reportes.
- `worker/schema.ts` valida los comandos. `worker/api.ts` y `db/` se usan en la demo local. En `dev/` se preparan los datos ficticios y el almacenamiento en memoria de la demo web.
- `npm run build:pages` compila la aplicación en `app/` y la demostración en `preview/`. GitHub Pages las publica desde la raíz de `main`.
- `tests/` y `e2e/` contienen las pruebas.

La aplicación calcula la deuda al consultar los datos. Actualiza la vista si ha cambiado el día. No procesa pagos bancarios ni envía mensajes automáticos. Los importes pendientes dependen de la carga de datos inicial.

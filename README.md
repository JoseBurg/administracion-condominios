# Pórtico

Aplicación web en español para administrar varios condominios en pesos dominicanos. La web está hecha en React y TypeScript. Usa Firebase Authentication para entrar con Google o correo verificado, Cloud Firestore para la contabilidad y Firebase Hosting para servir la aplicación. El libro de caja y las cuotas por período se calculan por separado.

## Probar en local

Usa Node.js 24 LTS (24.14 o posterior) y npm. Desde la raíz del proyecto ejecuta

```sh
npm ci
npm run dev
```

Abre [la demo local](http://127.0.0.1:5173) y elige administrador o propietario. Hay dos edificios ficticios. La demo local usa un simulador independiente con PGlite. Para probar el sistema de producción en local, sigue la sección de emuladores en la [guía de Firebase](OPERACION.md). Los cambios se pierden al reiniciarlo. El selector de identidades solo está disponible en desarrollo. No introduzcas datos reales en esta modalidad ni expongas el servidor de desarrollo a Internet.

## Operación

| Función | Administración | Propietario |
| --- | --- | --- |
| Consultar las finanzas generales del edificio | Sí | Totales sin descripciones ni nombres |
| Ver movimientos detallados | Toda la caja | Sus cobros desde la fecha autorizada |
| Consultar cuotas | Todas las unidades | Sus unidades |
| Generar reportes mensuales o anuales | Sí | Sí |
| Corregir, anular e importar | Sí | Sin acceso |
| Configurar unidades, cuotas, cierres y accesos | Sí | Sin acceso |

Después de [autorizar el UID inicial](OPERACION.md), la cuenta principal crea edificios con el botón **+** del encabezado. Cada persona puede tener un perfil distinto en cada edificio. Los permisos se conceden en **Configuración → Accesos**. El correo verificado se vincula al UID de Firebase al primer ingreso. Dar acceso no envía un correo automático.

1. Define el primer mes contable y el saldo inmediatamente anterior. El saldo inicial se fija al crear el edificio. Revisa ambos antes de cargar el libro.
2. Agrega las unidades. La cuota base se aplica por defecto. Puedes indicar una tarifa individual desde el primer mes de cada unidad.
3. En **Configuración → Cuotas**, programa cambios desde el mes actual o uno posterior. Las tarifas individuales tienen prioridad. Para volver a la cuota general, elige una unidad y deja vacío el importe. Una actualización con la misma vigencia sustituye esa tarifa y queda en el historial.
4. En **Cuotas**, usa **Cobrar** para proponer la diferencia pendiente. En **Nuevo movimiento**, indicar apartamento y mes propone la tarifa. El importe recibido admite abonos sin modificar la tarifa.
5. En **Reportes**, elige un mes o **Todo el año**. Puedes guardar un PDF desde la impresión del navegador o descargar un CSV en UTF-8. El libro y las cuotas tienen exportaciones propias.
6. Revisa los movimientos y el respaldo antes de cerrar caja. El cierre abarca meses completos ya terminados y es irreversible desde la interfaz. Un cobro posterior puede aplicarse a una cuota anterior sin tocar la caja cerrada.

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

## Instalar en Firebase

Lee [la guía de despliegue y operación](OPERACION.md) antes de registrar datos. El proyecto de destino es `administracion-condomini-1ab49`. La versión de producción solo se conecta al proyecto configurado. Permite crear cuentas, verificar el correo y recuperar contraseñas. El registro por sí solo no da acceso a ningún edificio.

- `src/cloud/` administra la sesión, las transacciones de Firestore y las vistas por perfil.
- `firestore.rules` e `firestore.indexes.json` definen las reglas e índices. `firebase.json` configura el alojamiento.
- `src/` incluye vistas, controles, importación y reportes.
- `worker/schema.ts` valida los comandos. `worker/api.ts`, `db/` y `dev/` se usan solo en la demo local.
- `tests/` y `e2e/` contienen las pruebas.

La aplicación registra importes y moras cobradas. No procesa pagos bancarios, no aplica recargos automáticos y no incluye envío de reportes ni archivos adjuntos. Los importes pendientes dependen de la carga de datos inicial.

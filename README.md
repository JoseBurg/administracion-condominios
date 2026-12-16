# Pórtico

Aplicación web en español para administrar varios condominios en pesos dominicanos. React y TypeScript en el navegador, API en Cloudflare Workers, PostgreSQL y autenticación administrada de Neon con Google. La primera versión separa el libro de caja de las cuotas por período.

## Probar en local

Usa Node.js 24 LTS (24.14 o posterior) y npm. Desde la raíz del proyecto ejecuta

```sh
npm ci
npm run dev
```

Abre [la demo local](http://127.0.0.1:5173) y elige administrador o propietario. Hay dos edificios ficticios. El servidor local usa las mismas migraciones y funciones SQL con PGlite. Los cambios se pierden al reiniciarlo. El selector de identidades solo está disponible en desarrollo. No introduzcas datos reales en esta modalidad ni expongas el servidor de desarrollo a Internet.

## Operación

| Función | Administración | Propietario |
| --- | --- | --- |
| Consultar las finanzas generales del edificio | Sí | Totales sin descripciones ni nombres |
| Ver movimientos detallados | Toda la caja | Sus cobros desde la fecha autorizada |
| Consultar cuotas | Todas las unidades | Sus unidades |
| Generar reportes mensuales o anuales | Sí | Sí |
| Corregir, anular e importar | Sí | Sin acceso |
| Configurar unidades, cuotas, cierres y accesos | Sí | Sin acceso |

La cuenta principal crea edificios con el botón **+** del encabezado. Cada persona puede tener un perfil distinto en cada edificio. Los permisos se conceden en **Configuración → Accesos**. El correo verificado se vincula a la identidad de Neon al primer ingreso. Dar acceso no envía un correo automático.

1. Define el primer mes contable y el saldo inmediatamente anterior. El saldo inicial se fija al crear el edificio. Revisa ambos antes de cargar el libro.
2. Agrega las unidades. La cuota base se aplica por defecto. Puedes indicar una tarifa individual desde el primer mes de cada unidad.
3. En **Configuración → Cuotas**, programa cambios desde el mes actual o uno posterior. Las tarifas individuales tienen prioridad. Para volver a la cuota general, elige una unidad y deja vacío el importe. Una actualización con la misma vigencia sustituye esa tarifa y queda en el historial.
4. En **Cuotas**, usa **Cobrar** para proponer la diferencia pendiente. En **Nuevo movimiento**, indicar apartamento y mes propone la tarifa. El importe recibido admite abonos sin modificar la tarifa.
5. En **Reportes**, elige un mes o **Todo el año**. Puedes guardar un PDF desde la impresión del navegador o descargar un CSV en UTF-8. El libro y las cuotas tienen exportaciones propias.
6. Revisa los movimientos y el respaldo antes de cerrar caja. El cierre abarca meses completos ya terminados y es irreversible desde la interfaz. Un cobro posterior puede aplicarse a una cuota anterior sin tocar la caja cerrada.

## Importación desde Excel

Copia las cinco columnas consecutivas y pégalas en **Movimientos → Importar**. Se admiten hasta 500 filas por lote, separadas por tabulaciones, con encabezado opcional que comience por Fecha.

| Fecha | Concepto | Gasto | Ingreso | Saldo |
| --- | --- | ---: | ---: | ---: |
| 2026-01-02 | Cuota enero 101 | | 5800.00 | 6300.00 |
| 2026-01-03 | Reparación puerta | 950.50 | | 5349.50 |

Usa AAAA-MM-DD, mes/día/año o serial de Excel con sistema 1900. El separador decimal es el punto. Para las cuotas, escribe el mes en español y termina con el identificador de unidad. El importador comprueba los saldos en el orden de origen y el libro usa fechas de caja. Confirma el saldo previo del bloque frente a la caja ya existente. Los importes de cuota y mora sin desglose quedan por revisar hasta corregirlos. Un posible duplicado cancela el lote entero.

## Compilar y comprobar

```sh
npm run check
npx playwright install chromium
npm run e2e
npm run deploy:check
```

El primer comando valida TypeScript, compila y ejecuta pruebas de autorización, integridad contable, validación y autenticación. El segundo instala el navegador de prueba. También se puede usar Chrome instalado definiendo CHROME_CHANNEL=chrome. El último comando prepara el Worker sin publicarlo.

## Instalación real

Lee [la guía de despliegue y operación](OPERACION.md) antes de registrar información privada. GitHub conserva el código. La base real se crea en Neon y el sitio se sirve con Cloudflare. La aplicación no contiene usuarios, credenciales ni saldos de producción.

## Estructura

- `src/` contiene las pantallas y reglas de presentación, el importador y los reportes.
- `worker/` valida las sesiones y los comandos recibidos.
- `db/` contiene las migraciones y la autorización por edificio, persona y unidad.
- `dev/` contiene el simulador de acceso y dos edificios de ejemplo.
- `scripts/`, `tests/` y `e2e/` incluyen migración, pruebas de PostgreSQL y pruebas de navegador.

La versión incluida gestiona caja y cuotas. No procesa transferencias bancarias ni calcula automáticamente penalidades. Se registran las moras cobradas. Los importes pendientes dependen de la integridad de la carga inicial. No se incluye alojamiento de fotos o facturas ni envío programado de correos.

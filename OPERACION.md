# Operar Pórtico con GitHub Pages y Firebase

El proyecto configurado es **administracion-condomini-1ab49**. GitHub Pages sirve el sitio. Cloud Firestore guarda los datos y Firebase Authentication gestiona el acceso. No requiere Cloud Functions, App Hosting, Cloud Storage ni Analytics. Comprueba las cuotas del [plan Spark](https://firebase.google.com/pricing?hl=es-419) antes de incorporar más edificios.

## 1. Preparar el proyecto

1. Abre la [consola del proyecto](https://console.firebase.google.com/project/administracion-condomini-1ab49/overview). Comprueba que estés en la cuenta y el proyecto correctos.
2. En Authentication, habilita Google con un correo de asistencia y el acceso por correo y contraseña. Mantén el dominio joseburg.github.io en la lista de dominios autorizados. Para pruebas locales con Google, añade el dominio local únicamente si lo necesitas.
3. La base existente de Firestore Standard tiene el identificador `(default)` y está en `us-east1` (Carolina del Sur, EE. UU.). La zona horaria contable es America/Santo_Domingo. La moneda es el peso dominicano.
4. En el equipo de desarrollo usa Node.js 24 LTS, npm y Java 25. Instala las dependencias con `npm ci`. Mantén las cuentas de servicio, las copias de seguridad y las credenciales privadas fuera del repositorio.

## 2. Probar sin tocar los datos reales

- `npm run dev` abre la demo ficticia con dos perfiles. El servidor solo escucha en la dirección local.
- Para probar Firebase local, ejecuta `npm run emulators` en una terminal y `npm run dev:emulator` en otra. Los emuladores de Authentication y Firestore usan el identificador demo-portico y los puertos 9099 y 8087. Los datos desaparecen al detenerlos. El emulador de Auth muestra los enlaces de verificación en su terminal.
- Para probar con el proyecto real en local, coloca `VITE_FIREBASE_API_KEY` en un archivo privado `.env.local` con la clave web de tu app de Firebase. Ejecuta `npm run dev:firebase`. Esta modalidad sí puede escribir datos reales. El archivo local está excluido de Git.
- Para las comprobaciones automáticas, detén antes los emuladores manuales y ejecuta `npx playwright install chromium` y `npm run deploy:check`. Las pruebas usan exclusivamente datos ficticios. No uses una cuenta real en las pruebas.

## 3. Actualizar el sitio y las reglas

GitHub Pages publica la raíz de la rama `main`. El archivo `.nojekyll` permite servir los archivos estáticos directamente. La portada redirige a [la aplicación](https://joseburg.github.io/administracion-condominios/app/). La [demostración](https://joseburg.github.io/administracion-condominios/preview/) funciona en memoria y carece de conexión a Firebase.

1. Crea el archivo local `.env.github.local` con una línea `VITE_FIREBASE_BROWSER_KEY=valor`. Usa la clave web restringida de Pórtico para Pages que figura en las credenciales del proyecto de Google Cloud. La clave de navegador es pública en el código compilado. Limita sus orígenes a `https://joseburg.github.io/*` y al dominio de autenticación del proyecto. El acceso a los datos depende de la sesión y de las reglas de Firestore.
2. Ejecuta `npm run deploy:check` y `npm run build:pages`. El segundo comando regenera las carpetas `app/` y `preview/`. La compilación de `npm run build` se utiliza en las pruebas y por sí sola no actualiza Pages.
3. Si cambian las reglas o los índices, comprueba el proyecto con `npx firebase login` y `npx firebase projects:list`. Guarda una copia de las reglas anteriores. Ejecuta `npm run deploy` para comprobar el proyecto y publicar únicamente las reglas e índices de Firestore. Espera a que los índices estén activos.
4. Revisa los cambios e incluye ambas carpetas generadas junto al código fuente en el mismo commit en `main`. Espera a que terminen **Calidad** y **pages build and deployment** en GitHub Actions. Comprueba la portada y los enlaces en una ventana privada. Para volver a una versión anterior revierte el cambio completo y verifica la compatibilidad con las reglas y datos actuales.

## 4. Activar la administración

1. Abre [Pórtico](https://joseburg.github.io/administracion-condominios/app/) y pulsa **Continuar con Google**. Elige la cuenta autorizada para la administración inicial. Al verificar el correo, Pórtico consume la invitación pendiente de `platformInvites` y vincula el permiso al UID de Firebase en una misma transacción.
2. Si ves la pantalla de espera, comprueba primero el correo seleccionado. Solo si falta la invitación, una persona con permisos en la consola de Firestore puede crear el documento `platformInvites/{correo}` con el correo exacto en minúsculas y el campo booleano `enabled` en `true`. Este permiso permite crear condominios. Pulsa **Comprobar permisos** después de recibirlo.
3. Pulsa **Nuevo condominio** para crear el primero o **+** para agregar otro. Define el saldo inicial, mes de apertura y cuota base. Crea sus unidades en Configuración.
4. En **Configuración → Accesos**, autoriza cada correo para ese edificio. Elige Administrador o Propietario. Para los propietarios selecciona sus unidades y el mes de inicio. La cuenta queda vinculada al UID en el primer acceso. No se envía una invitación automática.
5. Si el titular cambia, retira los permisos anteriores y autoriza al nuevo titular con la fecha correcta. Eliminar el permiso de plataforma evita crear más edificios. Las membresías de edificios ya existentes se gestionan por separado. Para transferir la cuenta fundadora, planifica un cambio controlado en la consola y conserva otro administrador autorizado.

### Google Calendar

Habilita la [API de Calendar en el proyecto](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=administracion-condomini-1ab49) y publica las reglas de Firestore antes de actualizar Pages. La integración solicita el [permiso de Google para calendarios creados por la aplicación](https://developers.google.com/workspace/calendar/api/auth) (`calendar.app.created`) mediante el proveedor de Google de Firebase. La demostración pública no conecta cuentas personales.

El vínculo en `buildings/{edificio}/calendarLinks/{uid}` solo guarda el identificador del calendario secundario y si está activo. Cada administrador accede únicamente a su vínculo. La autorización de Calendar se mantiene en memoria durante la sesión y se descarta al salir. El navegador recuerda únicamente si debe ofrecer la opción de sincronizar al entrar. Para retirar la autorización, revisa las [conexiones de la cuenta de Google](https://myaccount.google.com/connections).

La web observa las cuentas pendientes confirmadas por Firestore y compara los eventos identificados por edificio, cuenta y tipo de aviso. Para anticipaciones de 29 o 30 días, crea un segundo evento dado el [límite de cuatro semanas de Google](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert). Si caduca el acceso, hay que reconectar. La sincronización se ejecuta en el navegador. Un corte de red o un error de Calendar no revierte los movimientos guardados en Firestore.

## 5. Integridad y límites

Los movimientos se registran en centavos. Cada edificio tiene su propio libro mensual privado, tarifas, unidades, permisos, historial de cambios, pagos sin notas privadas y resúmenes agregados. Los propietarios acceden a sus propios pagos desde el mes autorizado y pueden generar informes generales sin obtener los conceptos internos del libro. Se toma el más antiguo entre mes de caja y mes aplicado para evitar revelar pagos anteriores a la autorización. La ficha del edificio contiene también los flujos netos mensuales necesarios para reconstruir el saldo de apertura.

Las reglas verifican el correo confirmado, UID, rol y edificio. Las escrituras de la aplicación actualizan atómicamente una revisión, un evento de historial y los documentos relacionados. Si dos administradores trabajan sobre versiones diferentes, la segunda operación pide actualizar. Los clientes carecen de permiso para editar el historial. Las reglas limitan qué personas pueden escribir. Los cálculos y parte de las validaciones de importes se ejecutan en el navegador de los administradores autorizados. Concede ese rol únicamente a personas de confianza.

Se limita el tamaño del libro mensual y de cada evento a 800 000 bytes serializados y cada operación a 490 escrituras estimadas. Divide los lotes grandes antes de enviar. Si el libro del mes se acerca al límite, particiona el libro antes de seguir creciendo. Las consultas de cobros de un propietario pueden leer el historial completo de cada unidad desde su alta. Revisa consumo y latencia. Si se necesita validación contable independiente del administrador, incorpora un backend de confianza antes de esa etapa.

## 6. Puesta en marcha y respaldo

- Ensaya primero con un edificio ficticio y una segunda cuenta. Revisa que un propietario no pueda abrir libros, historial o pagos de terceros. Comprueba que la revocación surta efecto en la siguiente consulta.
- Concilia las cuotas, anticipos y abonos con el libro de origen. La caja usa la fecha en que entró o salió el dinero. Las cuotas usan el mes que cubre el pago. Comprueba el saldo antes de cerrar cada mes.
- Guarda exportaciones privadas de caja y cuotas. Los CSV no reconstruyen todos los permisos, el historial o el estado de autenticación. Establece un procedimiento de copias cifradas fuera del repositorio, restaura una copia de prueba y revisa el coste de los respaldos administrados antes de activarlos.
- Revisa las reglas de acceso y la recuperación ante fallos con el equipo responsable antes del uso empresarial. No publiques datos de propietarios en GitHub.

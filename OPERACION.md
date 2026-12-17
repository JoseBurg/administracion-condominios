# Desplegar Pórtico en Firebase

El proyecto configurado es **administracion-condomini-1ab49**. Utiliza Firebase Hosting clásico, Cloud Firestore y Firebase Authentication. No requiere Cloud Functions, App Hosting, Cloud Storage ni Analytics. Comprueba las cuotas del [plan Spark](https://firebase.google.com/pricing?hl=es-419) antes de incorporar más edificios.

## 1. Preparar el proyecto

1. Abre la [consola del proyecto](https://console.firebase.google.com/project/administracion-condomini-1ab49/overview). Comprueba que estés en la cuenta y el proyecto correctos.
2. En Authentication, habilita Google con un correo de asistencia y el acceso por correo y contraseña. Autoriza los dominios que uses. Para pruebas locales con Google, añade el dominio local únicamente si lo necesitas.
3. Crea la base de Firestore Standard con identificador `(default)` y modo de producción si no existe. La zona horaria contable es America/Santo_Domingo. Si el proyecto ya contiene otras aplicaciones, revisa todas las reglas, índices y el sitio predeterminado antes del despliegue. Las reglas incluidas solo conceden permisos para los documentos de Pórtico.
4. En el equipo de desarrollo usa Node.js 24 LTS, npm y Java 25. Instala las dependencias con `npm ci`. La configuración de producción obtiene la clave pública de [la URL reservada de Hosting](https://firebase.google.com/docs/hosting/reserved-urls) y verifica el identificador del proyecto. No incluyas cuentas de servicio, archivos de respaldo o claves privadas en Git.

## 2. Probar sin tocar los datos reales

- `npm run dev` abre la demo ficticia con dos perfiles. El servidor solo escucha en la dirección local.
- Para probar Firebase local, ejecuta `npm run emulators` en una terminal y `npm run dev:emulator` en otra. Los emuladores de Authentication y Firestore usan el identificador demo-portico y los puertos 9099 y 8087. Los datos desaparecen al detenerlos. El emulador de Auth muestra los enlaces de verificación en su terminal.
- Para probar con el proyecto real en local, coloca `VITE_FIREBASE_API_KEY` en un archivo privado `.env.local` con la clave web de tu app de Firebase. Ejecuta `npm run dev:firebase`. Esta modalidad sí puede escribir datos reales. El archivo local está excluido de Git.
- Para las comprobaciones automáticas, detén antes los emuladores manuales y ejecuta `npx playwright install chromium` y `npm run deploy:check`. Las pruebas usan exclusivamente datos ficticios. No uses una cuenta real en las pruebas.

## 3. Publicar la web

Con la sesión de tu cuenta de Google activa, ejecuta desde el proyecto

```sh
npx firebase login
npx firebase projects:list
npx firebase hosting:sites:list --project administracion-condomini-1ab49
```

Revisa las reglas actuales en la consola y guarda una copia antes de reemplazarlas. Comprueba que el sitio de Hosting predeterminado corresponde a Pórtico. El siguiente comando ejecuta todas las comprobaciones y, si pasan, publica las reglas, los índices y el contenido de dist en el proyecto indicado.

```sh
npm run deploy
```

La dirección esperada del sitio predeterminado es `https://administracion-condomini-1ab49.web.app`. Usa la dirección que indique Firebase al terminar. Espera a que los índices estén activos. Ningún flujo de GitHub Actions usa credenciales de producción.

## 4. Autorizar a la persona responsable

1. Entra en la web con Google o registra tu correo, abre el enlace de verificación y vuelve a iniciar sesión. La pantalla de espera muestra tu identificador de usuario (UID). También está en Authentication → Usuarios.
2. Desde **Firestore Database → Datos**, en la consola del proyecto crea la colección `platformAdmins`. El ID del documento debe ser exactamente el UID de la persona responsable, sin espacios. Agrega el campo `enabled` de tipo booleano con valor `true`. Confirma el UID y el correo antes de guardar. La aplicación no puede crear ni editar estos permisos.
3. Vuelve a la web y pulsa **Comprobar permisos**. Usa el botón **+** para crear el condominio. Define el saldo inicial, mes de apertura y cuota base. Crea sus unidades en Configuración.
4. En **Configuración → Accesos**, autoriza cada correo para ese edificio. Elige Administrador o Propietario. Para los propietarios selecciona sus unidades y el mes de inicio. La cuenta queda vinculada al UID en el primer acceso. No se envía una invitación automática.
5. Si el titular cambia, retira los permisos anteriores y autoriza al nuevo titular con la fecha correcta. Eliminar el permiso de plataforma evita crear más edificios. Las membresías de edificios ya existentes se gestionan por separado. Para transferir la cuenta fundadora, planifica un cambio controlado en la consola y conserva otro administrador autorizado.

## 5. Integridad y límites

Los movimientos se registran en centavos. Cada edificio tiene su propio libro mensual privado, tarifas, unidades, permisos, historial de cambios, pagos sin notas privadas y resúmenes agregados. Los propietarios acceden a sus propios pagos desde el mes autorizado y pueden generar informes generales sin obtener los conceptos internos del libro. Se toma el más antiguo entre mes de caja y mes aplicado para evitar revelar pagos anteriores a la autorización. La ficha del edificio contiene también los flujos netos mensuales necesarios para reconstruir el saldo de apertura.

Las reglas verifican el correo confirmado, UID, rol y edificio. Las escrituras de la aplicación actualizan atómicamente una revisión, un evento de historial y los documentos relacionados. Si dos administradores trabajan sobre versiones diferentes, la segunda operación pide actualizar. Los clientes carecen de permiso para editar el historial. Las reglas limitan qué personas pueden escribir. Los cálculos y parte de las validaciones de importes se ejecutan en el navegador de los administradores autorizados. Concede ese rol únicamente a personas de confianza.

Se limita el tamaño del libro mensual y de cada evento a 800 000 bytes serializados y cada operación a 490 escrituras estimadas. Divide los lotes grandes antes de enviar. Si el libro del mes se acerca al límite, particiona el libro antes de seguir creciendo. Las consultas de cobros de un propietario pueden leer el historial completo de cada unidad desde su alta. Revisa consumo y latencia. Si se necesita validación contable independiente del administrador, incorpora un backend de confianza antes de esa etapa.

## 6. Puesta en marcha y respaldo

- Ensaya primero con un edificio ficticio y una segunda cuenta. Revisa que un propietario no pueda abrir libros, historial o pagos de terceros. Comprueba que la revocación surta efecto en la siguiente consulta.
- Concilia las cuotas, anticipos y abonos con el libro de origen. La caja usa la fecha en que entró o salió el dinero. Las cuotas usan el mes que cubre el pago. Comprueba el saldo antes de cerrar cada mes.
- Guarda exportaciones privadas de caja y cuotas. Los CSV no reconstruyen todos los permisos, el historial o el estado de autenticación. Establece un procedimiento de copias cifradas fuera del repositorio, restaura una copia de prueba y revisa el coste de los respaldos administrados antes de activarlos.
- Revisa las reglas de acceso y la recuperación ante fallos con el equipo responsable antes del uso empresarial. No publiques datos de propietarios en GitHub.

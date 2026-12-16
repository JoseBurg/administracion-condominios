# Despliegue y operación de Pórtico

## 1. Preparar la infraestructura

Crea un entorno de pruebas separado del de producción. Usa un proyecto de [Neon](https://neon.com/docs/auth/overview) con PostgreSQL 15 o posterior y activa Managed Better Auth en la misma rama. Configura Google como proveedor y registra el origen HTTPS del Worker entre los dominios permitidos. Para producción, configura tu propio cliente OAuth y limita las redirecciones a las direcciones autorizadas.

Usa un rol de migraciones de confianza que pueda leer `id`, `email` y `"emailVerified"` de `neon_auth."user"`. Crea un segundo rol desde SQL con permisos mínimos y una contraseña aleatoria generada y guardada en tu gestor. Por ejemplo, desde una sesión de psql conectada con el rol administrador ejecuta

```sql
CREATE ROLE portico_web LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT;
\password portico_web
```

La segunda línea es una instrucción de psql. No concedas al rol web membresía en el rol propietario ni privilegios directos sobre las tablas. Configura la URL directa del propietario solo en la terminal de migraciones mediante la variable `MIGRATION_DATABASE_URL` con TLS. No incluyas claves en el repositorio ni las imprimas en los registros. Ejecuta

```sh
npm ci
npm run migrate
```

El migrador toma un bloqueo, registra sumas SHA-256 y revierte el lote completo si falla una migración. Para modificar el esquema, agrega una nueva migración numerada. El rol web solo debe poder ejecutar `portico.command(text,text,jsonb)` dentro del esquema privado. No expongas este esquema mediante una API de SQL directa desde el navegador.

## 2. Desplegar en Cloudflare

Desde el directorio del proyecto ejecuta

```sh
npm run check
npm run deploy:check
npx wrangler login
npx wrangler deploy
```

La primera publicación sirve la interfaz. La API devuelve 503 hasta que se configuren los secretos. Si el nombre de Worker ya se usa en tu cuenta, cambia `name` en `wrangler.jsonc` antes de publicar. Usa el dominio final para configurar la autenticación.

Configura los siguientes valores en el panel del Worker o mediante `npx wrangler secret put NOMBRE`. Introdúcelos solo en tu equipo. Las URL de autenticación deben corresponder a la misma rama que la base de datos.

| Valor | Contenido |
| --- | --- |
| DATABASE_URL | Conexión TLS de Neon con el usuario restringido portico_web |
| ROOT_EMAIL | Correo verificado de la cuenta principal autorizada para crear condominios |
| NEON_AUTH_URL | URL base de Managed Better Auth de la rama, habitualmente terminada en /auth |
| AUTH_JWKS_URL | URL HTTPS de claves públicas de esa rama, generalmente NEON_AUTH_URL seguida de /.well-known/jwks.json |
| AUTH_ISSUER | Valor exacto del emisor de los JWT de sesión de esa rama, incluido el sufijo y barra final si corresponde |
| AUTH_AUDIENCE | Audiencia configurada para los JWT de sesión de la aplicación |

Confirma el emisor y la audiencia contra la configuración del proveedor. No uses el identificador del cliente de Google como sustituto del emisor de Neon. Si necesitas inspeccionar los campos de un token propio, usa herramientas locales sin pegar tokens en sitios externos ni guardarlos en archivos de diagnóstico. Para un dominio de autenticación propio, ajusta también connect-src en `public/_headers`.

El paquete se instala con `npm ci`. El comando `npm run deploy` compila, ejecuta las pruebas de servidor y publica el Worker con los archivos estáticos. El despliegue no ejecuta migraciones. La publicación en GitHub por sí sola no crea recursos externos ni configura secretos.

## 3. Validar antes de usar saldos reales

1. Accede con la cuenta principal, crea dos edificios de prueba y asigna unidades. Prueba con un segundo correo de propietario en un navegador distinto.
2. Comprueba que la sesión de propietario solo recibe sus unidades, sin conceptos internos, nómina individual ni lista de miembros. Retira el acceso y verifica que la siguiente consulta se rechaza.
3. Contrasta apertura, entradas, salidas, anticipos y saldo final de dos meses consecutivos con la fuente original. Los movimientos se almacenan en centavos enteros y las fechas usan la zona de Santo Domingo. El estado de cuotas refleja todos los pagos conocidos aplicados al período seleccionado. El estado de caja usa la fecha efectiva.
4. Imprime ambos reportes con cada perfil. Una cuenta de propietario recién autorizada recibe información desde el primer mes autorizado. Los datos del edificio se presentan en forma agregada.
5. Activa límites de solicitudes para la API en el perímetro, alertas de uso y monitorización de errores. Revisa las condiciones de disponibilidad, cuotas y recuperación del [plan contratado](https://neon.com/pricing). Prueba la carga con el volumen real. La vista anual devuelve el detalle autorizado del año y pagina en el navegador. Para edificios con libros muy extensos conviene paginar también la API.
6. Revisa los accesos periódicamente. Conserva una cuenta principal protegida con verificación en dos pasos. Mantén separados los secretos y los ambientes de ensayo y operación.

## 4. Respaldo y recuperación

Crea respaldos cifrados de la base en un destino privado independiente del repositorio. Usa las herramientas de respaldo de Neon o las herramientas PostgreSQL con una identidad de respaldo autorizada. Ejemplo para el esquema contable con un servicio de conexión de libpq llamado portico_backup

```sh
pg_dump --dbname=service=portico_backup --schema=portico --format=custom --no-owner --file=portico.dump
pg_restore --list portico.dump
```

El archivo contiene datos personales. Guárdalo fuera del proyecto, cifra la copia y limita su acceso. Este ejemplo solo cubre el esquema contable. Respalda por separado la configuración, la identidad administrada y la tabla de migraciones. Programa respaldos diarios y antes de cada cierre. Restaura una copia de prueba en un ambiente aislado, comprueba identidad y permisos y concilia los saldos antes de cualquier sustitución. Una exportación CSV no reemplaza un respaldo completo.

## Arquitectura de confianza

El navegador llama a una única API de origen propio con un token de sesión del proveedor. El Worker comprueba firma, emisor, audiencia y vencimiento. PostgreSQL obtiene el correo verificado del usuario, comprueba la membresía en cada operación y limita las filas y columnas de respuesta. Las funciones internas no admiten llamadas del rol web. Las escrituras de cada edificio se serializan en una transacción. Las anulaciones y sustituciones conservan el original y registran el motivo. El historial de la interfaz muestra los 100 eventos más recientes.

La conexión del Worker es de confianza y puede invocar el procedimiento con una identidad ya verificada. Nunca la entregues al cliente. Cambia las credenciales si se exponen y revisa los eventos afectados. La aplicación no sustituye una revisión de seguridad independiente ni una validación contable.

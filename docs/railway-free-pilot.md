# Piloto de lectura en Railway Free

El objetivo es abrir en Android la copia ficticia del perfil de desarrollo con el PC apagado. El resultado esperado es **Revisión 2, cuatro movimientos y tres carteras**, seguido del cierre de sesión. Esos valores proceden de una prueba anterior con Windows y un túnel temporal. La validación en Railway requiere una nueva lectura desde el teléfono. [Resultado de la prueba anterior](android-development-preview.md)

## Plan y permisos antes del despliegue

Railway publica un plan **Free a 0 USD al mes, sin tarjeta**, con 5 USD de uso mensual. El servicio puede dormir cuando está inactivo y se detiene si agota el crédito. Confirma en el panel del workspace que figura **Free**, que hay crédito disponible y que el proyecto cabe en los límites del plan. Las cuentas nuevas pueden mostrar primero **Trial**, con posibles restricciones de red. Si el panel exige tarjeta, cambio de plan o pago, deja pendiente el piloto. La aplicación necesita HTTPS saliente para Auth0 y la API de Neon, y TCP 5432 para PostgreSQL. [Railway Free](https://docs.railway.com/pricing/free-plan)

En Neon hay que confirmar **dos credenciales distintas** para el proyecto existente.

- **Acceso a metadatos.** Comprueba que hay una identidad exclusivamente técnica con rol de organización **Collaborator**, un único permiso de proyecto **Viewer** sobre `gentle-sea-32953783` y ningún otro acceso. Comprueba los permisos efectivos de esa identidad antes de dar al servicio una clave personal emitida por ella. Esa clave hereda sus permisos. Una clave del propietario tendría los de su cuenta y una clave de organización de tipo *project-scoped* otorga **Editor**. Ambas quedan fuera del piloto. Neon habilita el nuevo modelo de permisos gradualmente. **La disponibilidad de esta identidad y de su permiso Viewer en la cuenta está pendiente de verificación.** Si solo aparece el modelo antiguo, falta una credencial admisible. [Claves de la API de Neon](https://neon.com/docs/manage/api-keys) · [Permisos de Neon](https://neon.com/docs/manage/user-permissions)
- **Lectura del registro financiero.** Utiliza la conexión agrupada existente del rol `finanzas_runtime` en la base `neondb`, rama `development`. El piloto comprueba el proyecto, la rama y el endpoint mediante tres solicitudes HTTPS de lectura a la API de Neon. PostgreSQL verifica el certificado y el nombre del servidor y exige vinculación de canal. El servidor expone tres operaciones de lectura con consultas fijas. El registro existente utiliza bloqueos compartidos para comprobar identidad y propietario. [Destino autorizado](../server/neon/runtimeTarget.ts) · [Transporte del piloto](../server/registry/railwayConfig.ts)

## Servicio y variables

1. En el workspace Free, prepara un servicio web de contenedor en el entorno llamado exactamente `development`. Usa como origen la revisión que contiene el piloto y como raíz el directorio del repositorio que contiene el `Dockerfile`. La imagen compila la interfaz y ya incluye el comando de inicio. Deja vacías las sustituciones de compilación y arranque, y el comando previo al despliegue. El almacenamiento del perfil sigue en Neon. [Dockerfile del piloto](../Dockerfile) · [Dockerfiles en Railway](https://docs.railway.com/builds/dockerfiles)
2. En **Settings → Networking → Public Networking → Generate Domain**, obtén el dominio asignado al servicio. En esta guía, `ORIGEN` representa `https://` seguido exactamente de ese dominio, sin barra final. Sustituye el marcador por el valor real en los pasos siguientes. [Red pública de Railway](https://docs.railway.com/networking/public-networking)
3. En **Variables** del servicio, introduce cada valor para el entorno `development`. Sella los cuatro secretos indicados en la tabla. Introduce los secretos directamente en los campos protegidos. Mantén fuera de Git, la imagen, archivos de ejemplo, chats, capturas y registros las credenciales, las cookies, los códigos de callback y la URL de PostgreSQL. Las sesiones y los archivos privados de Windows se quedan en Windows. [Variables selladas en Railway](https://docs.railway.com/variables)

| Variable | Valor o procedencia |
| --- | --- |
| `RAILWAY_ENVIRONMENT_NAME`, `RAILWAY_PUBLIC_DOMAIN`, `PORT` | Las proporciona Railway. Deben corresponder a `development`, al dominio generado terminado en `.up.railway.app` y al puerto del servicio. |
| `NODE_ENV` | `development`, ya definido en la imagen. |
| `FINANZAS_RAILWAY_PILOT`, `FINANZAS_REGISTRY_MODE` | `true` y `neon-development`, respectivamente. |
| `APP_BASE_PATH` | Omitida o `/`. |
| `AUTH0_ENABLED`, `AUTH0_DEVELOPMENT_APPROVED` | `true` en ambas. |
| `AUTH0_BASE_URL` | El valor literal de `ORIGEN`. |
| `AUTH0_ISSUER_BASE_URL` | `https://dev-irvclpwjfkwujlel.us.auth0.com/`. |
| `AUTH0_CLIENT_ID` | Identificador público de la aplicación existente, `ftcL0ouXCxkwPOzGzRfrVyOEwXwkCWDn`. |
| `AUTH0_CLIENT_AUTH_METHOD` | Método configurado en esa aplicación. Admite `client_secret_basic` (predeterminado) y `client_secret_post`. |
| `AUTH0_EMAIL_CONNECTION` | Nombre exacto de la conexión de correo que ya utiliza el perfil. `AUTH0_GOOGLE_CONNECTION` y `AUTH0_APPLE_CONNECTION` son opcionales para conexiones ya habilitadas. |
| `AUTH0_CLIENT_SECRET` | **Secreto.** Credencial de esa misma aplicación Auth0 de desarrollo. |
| `AUTH0_SESSION_SECRET` | **Secreto.** Clave aleatoria propia del piloto, por ejemplo 32 bytes aleatorios codificados en 64 caracteres hexadecimales. |
| `FINANZAS_NEON_METADATA_TOKEN` | **Secreto.** Clave de la identidad técnica con permisos confirmados arriba. |
| `FINANZAS_REGISTRY_RUNTIME_URL` | **Secreto.** URL agrupada del rol `finanzas_runtime`, para `ep-damp-queen-bhfd9dyw-pooler.c-10.eu-central-1.aws.neon.tech` y base `neondb`. Debe incluir `sslmode=require` o `verify-full` y `channel_binding=require`. |

Usa el cliente PostgreSQL 18 y los certificados de la imagen. Deja sin configurar las variables de Gemini, Google API, depuración, testigo, túnel móvil, CLI de Neon y las fuentes alternativas de credenciales de PostgreSQL. El arranque comprueba que la etapa B y la activación del perfil están cerradas. [Configuración del servidor](../server/railwayPilot.ts)

## Auth0 y comprobación del servicio

En la aplicación web de desarrollo indicada en la tabla, conserva los valores anteriores y añade únicamente los dos retornos del dominio nuevo. En **Allowed Callback URLs**, añade `ORIGEN/api/identity/callback`. En **Allowed Logout URLs**, añade `ORIGEN/access`. Guarda y vuelve a abrir la configuración para comprobar las dos URL completas. Utiliza el dominio exacto, sin comodines. El flujo usa redirecciones de servidor y cookies del mismo origen. [Ajustes de aplicaciones en Auth0](https://auth0.com/docs/get-started/applications/application-settings)

Configura **Healthcheck Path** como `/healthz` y aplica los cambios del servicio cuando se hayan confirmado el plan y las credenciales. El proceso escucha en `0.0.0.0:$PORT`. Un arranque correcto anuncia `RAILWAY_PILOT_READY`. Ante un rechazo, el mensaje del lanzador es `RAILWAY_PILOT_START_REFUSED`. Revisa las variables y los permisos sin volcar sus valores. [Arranque del piloto](../scripts/railwayPilot.start.ts)

Abre `ORIGEN/healthz` y comprueba HTTP 200 con cuerpo vacío. La sonda de despliegue de Railway utiliza el host `healthcheck.railway.app`. En el dominio público, el servidor exige el host exacto y el protocolo HTTPS comunicado por el proxy. A continuación, abre `ORIGEN/api/identity/registry/profiles` en una ventana sin sesión y comprueba HTTP 401 con `SESSION_REQUIRED`. La lectura autenticada se verifica en el siguiente paso. [Sondas de Railway](https://docs.railway.com/deployments/healthchecks) · [Cabeceras del proxy](https://docs.railway.com/networking/public-networking/specs-and-limits)

## Prueba de aceptación en un Android físico

1. Apaga el PC antes de iniciar la prueba y mantenlo apagado hasta el cierre de sesión. En Android, abre una sesión privada nueva de Chrome o un navegador sin datos ni caché del dominio. Entra por `ORIGEN/access` usando la URL nueva de Railway.
2. Inicia sesión en Auth0 con la cuenta de desarrollo ya verificada y vinculada al perfil. Pulsa **Continuar a mis perfiles**. En **Sincronización**, selecciona el perfil de desarrollo y comprueba que indica **Revisión 2**.
3. Pulsa **Revisar copia del servidor**. En la vista previa, comprueba los **4 movimientos** y las **3 carteras**. Cierra la vista previa sin confirmar la restauración local. Si difieren la revisión o los recuentos, anota la discrepancia y conserva la copia existente. [Panel de sincronización](../src/components/ProfileSync.tsx)
4. Vuelve a `ORIGEN/access`, pulsa **Cerrar sesión** y comprueba el regreso al mismo dominio de Railway. En esa misma ventana, abre o recarga `ORIGEN/api/identity/registry/profiles` y comprueba que vuelve a responder con `SESSION_REQUIRED`.
5. Registra la fecha, el dominio público del servicio, el navegador y versión de Android, el estado del PC, la revisión, los dos recuentos y el resultado tras cerrar sesión. Omite correo, identidad, documentos y direcciones de callback con parámetros.

El despliegue real y esta prueba física quedan pendientes hasta disponer del servicio, la credencial de metadatos verificada y el resultado observado en Android. Al retirar el piloto, detén el servicio, retira **solo** sus dos retornos de Auth0 y revoca la clave de metadatos dedicada.

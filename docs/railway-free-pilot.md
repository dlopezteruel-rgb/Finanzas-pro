# Piloto de lectura en Railway a coste cero

El usuario confirmó en Android que pudo iniciar sesión en el piloto de Railway y consultar la copia ficticia con el PC apagado. Vio la **revisión 2, con cuatro movimientos y tres carteras**. En una prueba separada, después de cerrar sesión, la consulta de perfiles en la misma pestaña de incógnito devolvió `SESSION_REQUIRED`. El piloto de Railway permite consultar la copia. El envío desde Android se comprobó anteriormente mediante un túnel a Windows. [Prueba de envío con el túnel](android-development-preview.md)

## Plan y permisos antes del despliegue

El piloto utiliza el crédito de **Railway Trial**, con un límite de **0 € de gasto facturable, sin tarjeta**. Antes de desplegar o volver a desplegar, comprueba en el panel el plan activo, el crédito y la vigencia. El crédito inicial de Trial caduca. En Free se renueva cada mes. Si se agota el crédito o el panel exige un pago, detén el piloto. [Planes Free y Trial](https://docs.railway.com/pricing/free-plan)

Una sonda temporal de Railway verificó el certificado TLS del endpoint PostgreSQL por el puerto 5432. La API HTTPS de Neon respondió `401` a una petición anónima. Se retiró el despliegue de la sonda. Estas comprobaciones corresponden al transporte. Las pruebas de sesión y lectura del documento se describen más abajo.

- **Acceso a metadatos.** En Neon se comprobaron dos identidades distintas, la titular y la técnica. La técnica tiene rol de organización **Collaborator** y un único permiso efectivo de proyecto, **Viewer** en `finanzas-pro-dev`. Emite la clave personal para consultar metadatos desde esa identidad y vuelve a comprobar sus permisos efectivos si se rota o se sustituye. [Claves de la API de Neon](https://neon.com/docs/manage/api-keys) · [Permisos de Neon](https://neon.com/docs/manage/user-permissions)
- **Lectura del registro financiero.** Utiliza la conexión agrupada existente del rol `finanzas_runtime` en la base `neondb`, rama `development`. El piloto comprueba el proyecto, la rama y el endpoint mediante tres solicitudes HTTPS de lectura a la API de Neon. PostgreSQL verifica el certificado y el nombre del servidor y exige vinculación de canal. El servidor expone tres operaciones de lectura con consultas fijas. El registro existente utiliza bloqueos compartidos para comprobar identidad y propietario. [Destino autorizado](../server/neon/runtimeTarget.ts) · [Transporte del piloto](../server/registry/railwayConfig.ts)

## Servicio y variables

1. En el workspace autorizado, prepara el servicio web de contenedor en el entorno llamado exactamente `development`. Usa como origen la revisión que contiene el piloto y como raíz el directorio del repositorio que contiene el `Dockerfile`. La imagen compila la interfaz y ya incluye el comando de inicio. Deja vacías las sustituciones de compilación y arranque, y el comando previo al despliegue. El almacenamiento del perfil sigue en Neon. [Dockerfile del piloto](../Dockerfile) · [Dockerfiles en Railway](https://docs.railway.com/builds/dockerfiles)
2. Usa el dominio de desarrollo reservado para el servicio. Se consulta en **Settings → Networking → Public Networking**. En esta guía, `ORIGEN` representa `https://` seguido exactamente de ese dominio, sin barra final. Sustituye el marcador por el valor real en los pasos siguientes. [Red pública de Railway](https://docs.railway.com/networking/public-networking)
3. En **Variables** del servicio, introduce cada valor para el entorno `development`. Sella los cuatro secretos indicados en la tabla. Introduce los secretos directamente en los campos protegidos. Mantén fuera de Git, la imagen, archivos de ejemplo, chats, capturas y registros las credenciales, las cookies, los códigos de callback y la URL de PostgreSQL. Las sesiones y los archivos privados de Windows se quedan en Windows. [Variables selladas en Railway](https://docs.railway.com/variables)

| Variable | Valor o procedencia |
| --- | --- |
| `RAILWAY_ENVIRONMENT_NAME`, `RAILWAY_PUBLIC_DOMAIN`, `PORT` | Las proporciona Railway. Deben corresponder a `development`, al dominio generado terminado en `.up.railway.app` y al puerto del servicio. |
| `NODE_ENV` | `development`, ya definido en la imagen. |
| `FINANZAS_RAILWAY_PILOT`, `FINANZAS_REGISTRY_MODE` | `true` y `neon-development`, respectivamente. |
| `APP_BASE_PATH` | Omitida o `/`. |
| `AUTH0_ENABLED`, `AUTH0_DEVELOPMENT_APPROVED` | `true` en ambas. |
| `AUTH0_BASE_URL` | El valor literal de `ORIGEN`. |
| `AUTH0_ISSUER_BASE_URL` | Emisor HTTPS del tenant de desarrollo aprobado. |
| `AUTH0_CLIENT_ID` | Identificador público de la aplicación Auth0 de desarrollo que valida el piloto. |
| `AUTH0_CLIENT_AUTH_METHOD` | Método configurado en esa aplicación. Admite `client_secret_basic` (predeterminado) y `client_secret_post`. |
| `AUTH0_EMAIL_CONNECTION` | Nombre exacto de la conexión de correo que ya utiliza el perfil. `AUTH0_GOOGLE_CONNECTION` y `AUTH0_APPLE_CONNECTION` son opcionales para conexiones ya habilitadas. |
| `AUTH0_CLIENT_SECRET` | **Secreto.** Credencial de esa misma aplicación Auth0 de desarrollo. |
| `AUTH0_SESSION_SECRET` | **Secreto.** Clave aleatoria propia del piloto, por ejemplo 32 bytes aleatorios codificados en 64 caracteres hexadecimales. |
| `FINANZAS_NEON_METADATA_TOKEN` | **Secreto.** Clave de la identidad técnica con permisos confirmados arriba. |
| `FINANZAS_REGISTRY_RUNTIME_URL` | **Secreto.** URL agrupada del rol `finanzas_runtime`, en el endpoint de desarrollo aprobado y la base `neondb`. Debe incluir `sslmode=require` o `verify-full` y `channel_binding=require`. |

Usa el cliente PostgreSQL 18 y los certificados de la imagen. Deja sin configurar las variables de Gemini, Google API, depuración, testigo, túnel móvil, CLI de Neon y las fuentes alternativas de credenciales de PostgreSQL. El arranque comprueba que la etapa B y la activación del perfil están cerradas. [Configuración del servidor](../server/railwayPilot.ts)

## Auth0 y comprobación del servicio

En la aplicación web de desarrollo indicada en la tabla, conserva los valores anteriores y añade únicamente los dos retornos del dominio nuevo. En **Allowed Callback URLs**, añade `ORIGEN/api/identity/callback`. En **Allowed Logout URLs**, añade `ORIGEN/access`. Guarda y vuelve a abrir la configuración para comprobar las dos URL completas. Utiliza el dominio exacto, sin comodines. El flujo usa redirecciones de servidor y cookies del mismo origen. [Ajustes de aplicaciones en Auth0](https://auth0.com/docs/get-started/applications/application-settings)

Configura **Healthcheck Path** como `/healthz` y aplica los cambios del servicio cuando se hayan confirmado el plan y las credenciales. El proceso escucha en `0.0.0.0:$PORT`. Un arranque correcto anuncia `RAILWAY_PILOT_READY`. Ante un rechazo, el mensaje del lanzador es `RAILWAY_PILOT_START_REFUSED`. Revisa las variables y los permisos sin volcar sus valores. [Arranque del piloto](../scripts/railwayPilot.start.ts)

Abre la ejecución correcta de **Imagen del piloto Railway** en GitHub Actions. Descarga el artefacto `railway-pilot-dist-<SHA>` cuyo SHA coincide con el commit desplegado. Contiene la interfaz extraída de la imagen final de Linux y está disponible durante tres días. [Prueba de imagen](../.github/workflows/railway-pilot-image.yml)

En PowerShell, desde el repositorio en ese commit, asigna a `$paquete` la ruta del ZIP descargado y a `$origen` el origen HTTPS del servicio. Extrae el ZIP en una carpeta temporal nueva y ejecuta allí el verificador.

```powershell
$verificador = (Resolve-Path scripts/verify-development-site.mjs).Path
$referencia = Join-Path $env:TEMP ("finanzas-verificacion-" + [guid]::NewGuid())
Expand-Archive -LiteralPath $paquete -DestinationPath (Join-Path $referencia "dist")
Push-Location -LiteralPath $referencia
try {
    node $verificador "$origen" --railway-pilot
    if ($LASTEXITCODE -ne 0) { throw "La verificación pública ha fallado." }
} finally {
    Pop-Location
}
```

El verificador compara byte a byte el índice de las rutas `/`, `/access` y `/app` y los JS y CSS que ese índice referencia. Comprueba la política `no-store`, el estado de sesión anónima, la respuesta `401 SESSION_REQUIRED` de la lista de perfiles y su cabecera `X-Finanzas-Registry-Mode: read-only`. La sonda `/healthz` debe devolver `200` con cuerpo vacío. Guarda el resumen con la huella de la interfaz y vincúlalo al commit y al despliegue en el registro privado de la prueba. [Verificador](../scripts/verify-development-site.mjs) · [Sondas de Railway](https://docs.railway.com/deployments/healthchecks)

## Prueba de aceptación en un Android físico

La prueba local de navegador usa copias distintas en el dispositivo y en el servidor simulado. Verifica los recuentos en la ventana de revisión y que cancelar conserva ambas copias. Para comprobar el acceso a la copia real de desarrollo desde el móvil, sigue estos pasos tras pasar la verificación pública del servicio. [Prueba de navegador](../scripts/registrySync.browser.ts)

1. Apaga el PC antes de iniciar la prueba y mantenlo apagado hasta el cierre de sesión. En Android, abre una sesión privada nueva de Chrome o un navegador sin datos ni caché del dominio. Entra por `ORIGEN/access` usando la URL nueva de Railway.
2. Inicia sesión en Auth0 con la cuenta de desarrollo ya verificada y vinculada al perfil. Pulsa **Continuar a mis perfiles**. En **Sincronización**, selecciona el perfil de desarrollo y comprueba que indica **Revisión 2**.
3. Pulsa **Revisar copia del servidor**. En la vista previa, comprueba los **4 movimientos** y las **3 carteras**. Cierra la vista previa sin confirmar la restauración local. Si difieren la revisión o los recuentos, anota la discrepancia y conserva la copia existente. [Panel de sincronización](../src/components/ProfileSync.tsx)
4. Vuelve a `ORIGEN/access`, pulsa **Cerrar sesión** y comprueba el regreso al mismo dominio de Railway. En esa misma ventana, abre o recarga `ORIGEN/api/identity/registry/profiles` y comprueba que vuelve a responder con `SESSION_REQUIRED`.
5. Registra la fecha, el dominio público del servicio, el navegador y versión de Android, el estado del PC, la revisión, los dos recuentos y el resultado tras cerrar sesión. Omite correo, identidad, documentos y direcciones de callback con parámetros.

El registro privado de aceptación recoge ambas comprobaciones y el estado del PC durante la lectura. Al retirar el piloto, detén el servicio, retira sus dos retornos de Auth0 y revoca la clave de metadatos dedicada.

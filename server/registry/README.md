# Registro y almacenamiento financiero: candidato local

La migración `001_registry.sql` ya se verificó en Neon development. Esta carpeta
prepara la siguiente integración y **no está activada en el servidor desplegado**.
`server.ts` admite ahora un registro opcional exclusivamente local. Sin
`FINANZAS_REGISTRY_MODE=local-test` sigue construyendo identidad sin registro.
No se leen ni importan documentos del navegador o del almacén nativo.

## Implementado y probado localmente

- `002_financial_document.sql`: resolución acotada de identidad y un documento
  financiero JSONB por perfil, con RLS forzada y versión para control concurrente.
- `service.ts`: resolución de usuario, listado de perfiles, lectura y guardado
  transaccional, validación mediante el formato de respaldo existente, recibos
  idempotentes y auditoría. Dos escrituras con la misma versión no se sobreescriben.
- `router.ts`: rutas privadas bajo `/api/identity/registry`, sin actor aportado
  por el navegador; comprobación de origen en escrituras y respuestas no cacheables.
- El callback OIDC captura usuario interno y época de autorización dentro de
  la sesión del servidor. Cada operación vuelve a comprobar identidad, estado,
  época, propiedad y caducidad; una cookie manipulada no alcanza el registro.
- `createLocalRegistry` conserva el bloqueo de conexiones remotas del adaptador
  `node-postgres`. No equivale al transporte libpq ya probado en Neon.

## Avance local 04/12/2026

- `config.ts` acepta solamente una URI runtime local, una CA y una ruta absoluta
  a psql. Rechaza producción, hosts remotos y roles administrativos.
- `libpq.ts` utiliza TLS verify-full, channel_binding=require y SCRAM obligatorio;
  proceso independiente por transacción, cuatro simultáneos como máximo, tiempos
  y salida limitados. Nunca pasa contraseñas en argumentos ni registra SQL/errores
  del proveedor. Los parámetros se codifican sin permitir órdenes de psql.
- `migration.ts` fija la huella de 002, serializa con advisory lock, registra el
  ledger y comprueba permisos/resolvedor antes de COMMIT. Rechaza deriva; una
  interrupción deliberada probada revierte tabla y ledger. El ejecutor Neon
  continúa permitiendo únicamente 001: este plan NO autoriza ejecución remota.
- `src/app/registryClient.ts` prepara operaciones explícitas y usa cookies del
  mismo origen. No importa almacenamiento local. Los conflictos son explícitos y
  una respuesta incierta exige reconciliar con el mismo identificador, sin retry
  automático. Todavía no sustituye FinanceStore ni activa sincronización en UI.
- `scripts/registryFullStack.integration.ts` prueba de extremo a extremo proveedor
  OIDC ficticio firmado, cookies, cliente web, API, libpq y PostgreSQL real local:
  aislamiento A/B, lectura/escritura, recibos, cierre y revocación por época.
- Auth0 real: inicio, cierre y correo verificado comprobados por navegador en
  development. Estas pruebas reales no vinculan todavía una cuenta a un perfil.
- La ventana autorizada del 04/12 aplicó 002 en Neon development y verificó
  permisos directos y agrupados. Se restauró la copia previa en PostgreSQL 18.7.
  La puerta operativa volvió a cerrarse; `financialAccess=false` permanece.
  Véase `docs/phase-7b2a1-neon/financial-sync-2026-12-04.md`.

La conexión por proceso prioriza aislamiento y autenticación estricta. No es una
prueba de carga ni una certificación de rendimiento de producción. Antes de
publicar se deben medir concurrencia, memoria con documentos grandes y latencia
del endpoint gestionado. No se afirma que el laboratorio pruebe PgBouncer real.

La resolución es una función SECURITY DEFINER propiedad del migrador, con
search_path fijo, sin SQL dinámico, sin permisos PUBLIC y limitada al par exacto
issuer/subject de un usuario activo. El runtime debe ejecutarse únicamente en
un servidor confiable: los parámetros de identidad y GUC de actor no son credenciales.

## Rutas preparadas

| Método | Ruta bajo `/api/identity/registry` | Comportamiento |
| --- | --- | --- |
| GET | `/profiles` | Solo perfiles del usuario vinculado y activo |
| GET | `/profiles/:id/document` | Documento y revisión, o revisión 0 si no existe |
| GET | `/profiles/:id/operations/:operationId` | Recibo confirmado, aislado por propietario |
| PUT | `/profiles/:id/document` | `{operationId, expectedRevision, document}` |

El guardado valida todo el documento antes de iniciar la transacción. El recibo
y la auditoría se confirman junto con el documento. Repetir la misma operación
devuelve su revisión; reutilizar el identificador con otro contenido se rechaza.
No hay reintentos automáticos después de un resultado de red ambiguo.

## Comprobaciones

`npm run test:registry:local` utiliza PostgreSQL 18 temporal y un proveedor OIDC
ficticio con JWT firmado. En Windows, establecer `PG18_BIN` al directorio `bin`
de PostgreSQL 18 y añadir el directorio de OpenSSL de Git a PATH, como en el
laboratorio existente. Los informes quedan en `ci-artifacts/registry`.

Esto prueba la integración de código y la sesión firmada del SDK, pero no una
sesión real de Auth0 ni una publicación. Se probaron aislamiento, ausencia de
contexto, recibos, concurrencia, expiración, revocación por época, usuario
deshabilitado, CSRF, campos de actor falsificados y cookie manipulada.

## Antes de activarlo con cuentas o documentos reales

1. Transporte preparado en `remoteConfig.ts`: modo explícito `neon-development`,
   únicamente el endpoint pooled aprobado y el rol `finanzas_runtime`, TLS
   verify-full, channel binding y SCRAM obligatorios. Metadatos independientes
   al iniciar y renovación antes de conectar cada cuatro minutos. Producción
   sigue rechazada. La aplicación recibe una sola URI, nunca el archivo administrativo.
2. `002` aplicada mediante un ejecutor acotado y verificadores explícitos. El
   ejecutor genérico de 001 sigue sin admitir automáticamente la nueva migración.
3. Auth0 de desarrollo ya está configurado en almacenamiento privado y verificado.
   Vincular una identidad de prueba real mediante un proceso administrativo
   revisado; no aceptar un UUID ni un correo aportado por el cliente como propiedad.
4. Cliente conectado a la pantalla de sincronización explícita; recibos y CAS
   probados. Falta validar el recorrido con el servidor remoto activado y una
   identidad real provisionada. No hay envío ni sustitución automática.
5. Revisar la política de cifrado y retención del documento financiero. Este
   candidato JSONB no implementa cifrado de aplicación ni borrado/retención.
6. Probar el recorrido real completo y recuperación después de `002` antes de
   cambiar `financialAccess=false`. Producción continúa bloqueada.

No provisionar usuarios reales, cambiar grants ni activar el backend como
consecuencia de una simple petición HTTP de inicio de sesión.

`activation.ts` prepara, sin ejecutar, una asociación explícita a un perfil vacío
desde la identidad del servidor verificada y vigente del tenant de desarrollo.
No está expuesto por HTTP. Su recuperación deshabilita usuario y perfil e
incrementa la época de autorización, preservando documentos y recibos. Las
pruebas locales verifican idempotencia, conflicto de identidad y revocación.

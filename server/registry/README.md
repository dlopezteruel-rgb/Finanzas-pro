# Registro y almacenamiento financiero: desarrollo

Las migraciones `001_registry.sql` y `002_financial_document.sql` se verificaron
en Neon development. `server.ts` admite un registro opcional en `local-test` o
`neon-development`; sin modo explícito construye identidad sin registro.
El segundo modo está acotado al destino de desarrollo aprobado y rechaza
producción. No hay un despliegue de producción validado.
La interfaz web ofrece sincronización explícita: abrirla consulta perfiles, pero
no envía ni sustituye documentos. El almacén nativo mantiene su flujo separado.

## Acceso a perfiles, 10/12/2026

- Después de un login con correo verificado, «Continuar a mis perfiles» abre
  el diálogo de sincronización y consulta los perfiles disponibles. La URL
  consume el indicador de apertura para evitar reabrirlo en cada recarga.
- Una sesión ausente o caducada recibe `401 SESSION_REQUIRED`; una sesión
  auténtica sin asociación recibe `403 UNPROVISIONED`; un perfil ajeno recibe
  `404 RESOURCE_DENIED`. Cada caso tiene un mensaje distinto. Los dos primeros
  ofrecen volver al acceso y los tres descartan selecciones/copia preparada.
- El listado se puede cancelar con Cerrar o Escape y tiene un límite de 15 s.
  Cada consulta retira la selección anterior; una respuesta tardía de un diálogo
  cerrado no puede reemplazar la lista actual. Los envíos siguen bloqueando el
  cierre mientras están en curso. `403 REQUEST_REJECTED` tiene un mensaje propio
  y no se presenta como un perfil sin activar.
- La asociación y la época de autorización se capturan durante el callback
  verificado. Activar un perfil después del login exige iniciar sesión otra vez;
  la cookie anterior no adquiere permisos. Una respuesta del navegador no es
  autorización para crear usuarios o perfiles.
- La UI conserva la recuperación de envíos con respuesta incierta mediante su
  recibo. Abrir el diálogo y los errores de acceso no modifican datos financieros.
- `financialAccess=false` se conserva como contrato de esta fase; no es una
  bandera que otorgue permisos. La API sigue verificando identidad, vigencia,
  época, usuario activo y propiedad en cada operación.

La evidencia local cubre proveedor OIDC ficticio firmado, cookies manipuladas,
activación posterior al login sin vincular terceras identidades, navegador a
390/1440 px, accesibilidad, cancelación de lecturas, respuestas tardías y ausencia
de duplicación tras una respuesta perdida. Se compara también el documento
financiero enviado con la copia local. No sustituye la prueba pendiente
con Auth0 real, una identidad provisionada y un perfil en Neon development.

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
  automático. No sustituye FinanceStore; la UI de sincronización explícita ya
  está conectada a este cliente.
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
6. Probar el recorrido real completo y recuperación después de `002`: login
   vigente, asociación administrativa revisada a perfil vacío, nuevo login,
   selección, envío explícito de una copia ficticia, lectura/recibo y logout.
   Registrar destino, revisión y resultado sin credenciales ni datos personales.
   La recuperación deshabilita la asociación sin borrar documentos. Producción
   continúa bloqueada; no se activa cambiando `financialAccess=false`.

No provisionar usuarios reales, cambiar grants ni activar el backend como
consecuencia de una simple petición HTTP de inicio de sesión.

`activation.ts` prepara, sin ejecutar, una asociación explícita a un perfil vacío
desde la identidad del servidor verificada y vigente del tenant de desarrollo.
No está expuesto por HTTP. Su recuperación deshabilita usuario y perfil e
incrementa la época de autorización, preservando documentos y recibos. Las
pruebas locales verifican idempotencia, conflicto de identidad y revocación.

El SQL de activación comprueba también la caducidad de la identidad al ejecutarse;
un plan preparado no conserva permiso indefinido. El operador de Windows vuelve
a verificar la sesión auténtica, las huellas y el destino independiente antes de
aplicarlo. La recuperación no depende de que aquella sesión siga vigente, pero
rechaza la operación si el usuario ha adquirido más perfiles o identidades: no
amplía una revocación aprobada para una sola asociación. La titularidad única del
perfil queda además impuesta por la clave primaria de `profile_owner`.
Las pruebas de PostgreSQL comprueban los códigos exactos de rechazo, que esos
rechazos no alteran el acceso, la denegación de una sesión anterior a la
recuperación y la conservación física del documento y su recibo.

El operador `scripts/registryActivation.operator.ts` admite `prepare`, `execute`
y `reconcile`. `prepare` exige que el navegador haya presentado una sesión válida
en los últimos 60 segundos. Obtiene esa prueba del servidor local mediante un
canal autenticado; un archivo de identidad guardado no permite activarla. Fija
el SQL, su recuperación, el esquema de referencia, el transporte y las fuentes.
El artefacto y su diario permanecen fuera del control de versiones.

La ventana específica se abre desde el supervisor revisado del equipo Windows
(`../neon-readonly-review/execute-profile-window.ps1`), fijando las huellas del
artefacto y de la implementación. Su duración máxima es de dos minutos. Un mutex
de Windows impide supervisores simultáneos y se libera si el proceso termina.
La etapa B general permanece cerrada. Se usan exclusivamente las conexiones
directas del migrador y del runtime al destino de desarrollo aprobado.

El diario se crea antes de leer credenciales. Solo se permite un envío y la
observación posterior usa los mismos identificadores. Si se pierde la respuesta,
`reconcile` consulta la operación original sin repetir la escritura. Un resultado
ausente tras una interrupción sigue siendo indeterminado. Las reservas huérfanas
se archivan y la autorización se cierra; nunca habilitan un nuevo envío automático.
Tras la activación hay que renovar el login para vincular la nueva autorización.

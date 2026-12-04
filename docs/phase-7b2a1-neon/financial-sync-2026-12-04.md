# Perfiles financieros y sincronización explícita

La aplicación permite seleccionar un perfil autorizado, preparar una copia local y confirmar su envío. La recepción de una copia remota pasa por la revisión de restauración existente. No hay envío automático al iniciar sesión ni al abrir la pantalla.

El servidor resuelve la identidad verificada de Auth0, comprueba propietario y época de autorización en cada transacción, y aplica control de revisión, aislamiento por filas, recibo y auditoría atómicos. Una respuesta perdida deja un identificador de operación pendiente; tras recargar se consulta el recibo sin duplicar el envío. El marcador no contiene el documento financiero. Un recibo ausente mantiene la operación pendiente: no constituye prueba de que una transacción en curso haya fallado.

## Activación y límites

El 4 de diciembre de 2026 el propietario autorizó explícitamente la etapa B de desarrollo. Una ventana temporal aplicó `002_financial_document.sql` exclusivamente en `finanzas-pro-dev / development` (`gentle-sea-32953783`, `br-floral-firefly-bhltjf40`, endpoint `ep-damp-queen-bhfd9dyw`). El checksum de la migración es `3164873abf881da121f3c334e66a5caf79e9fcc04b4a77d668d4f83f14346ad0`; el plan ejecutado tiene SHA-256 `e8694573849d8fd70e6671b14c3e896070f0e71c7999f9904cd999029a7ad110`.

La copia previa privada, SHA-256 `32f1b6cf36e66129a49e9a0509c8a78b4b4e0f7ce02fbffa5c51d9a42746464a`, se restauró íntegra en un laboratorio desechable PostgreSQL 18.7. PostgreSQL 18.0 rechazaba `pg_attver`; se resolvió usando binarios oficiales 18.7 verificados con el checksum del proveedor, sin alterar el archivo de respaldo ni la instalación existente.

Se verificaron el registro de migraciones, la repetición idempotente del plan, los permisos de ejecución y la ausencia de visibilidad sin actor, tanto por conexión directa como agrupada. La puerta operativa de etapa B se cerró al terminar. No se modificó producción.

La configuración de servidor incluida en esta entrega admite únicamente `local-test`, con una sola credencial runtime y conexión loopback. La migración remota no activa por sí misma el servidor financiero remoto ni vincula una identidad real a un perfil. Esa puesta en servicio sigue pendiente: requiere un adaptador remoto de runtime con destino verificado, credencial privada separada y asociación explícita de la identidad verificada. La sesión de Auth0 existente debe renovarse antes de la comprobación real. `financialAccess` permanece en `false`.

## Verificación

- 874 pruebas unitarias completas, compilación TypeScript y build de producción.
- Cliente: nueve grupos de comprobación; coordinación de sincronización: ocho, incluidos respuesta perdida, recarga, conflictos y almacenamiento no disponible.
- Pila completa local: identidad firmada, cookie del servidor, libpq estricto, guardar/leer, recibos, aislamiento de dos propietarios, cierre de sesión y revocación.
- Navegador: sincronización explícita y recuperación tras recarga a 390 y 1440 píxeles, sin cambios en IndexedDB local ni envíos duplicados.
- Diseño: 32 superficies en cuatro anchuras y dos temas; controles de accesibilidad automatizados y navegación de teclado.

La evidencia local no sustituye a la CI del commit que se integre ni acredita dispositivos físicos, carga de producción o sincronización financiera real con una cuenta del propietario.

La preparación administrativa de perfiles también está implementada y probada: exige identidad verificada vigente del tenant de desarrollo, crea un perfil vacío sin importar datos, rechaza reasociaciones y prepara recuperación mediante bloqueo y revocación de sesiones. Siete comprobaciones locales pasaron. Esta preparación no ejecuta SQL remoto ni se expone a peticiones HTTP.

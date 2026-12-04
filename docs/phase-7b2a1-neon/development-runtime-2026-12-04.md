# Runtime de perfiles en development

El propietario autorizó la subida y fusión de PR39 y avanzar con el servidor y
los perfiles de development. La autorización se implementa en un transporte
separado de las operaciones administrativas: el ejecutor general de etapa B
permanece cerrado y no se cambian permisos ni se ejecutan migraciones al arrancar.

Destino fijo: proyecto `gentle-sea-32953783`, rama `br-floral-firefly-bhltjf40`,
endpoint `ep-damp-queen-bhfd9dyw`, base `neondb`. Solo conexión pooled con
`finanzas_runtime`. Se rechazan owner, migrator, otros hosts, bases, opciones
adicionales, TLS débil y producción. Los metadatos del plano de control se
contrastan al arrancar y se renuevan antes de nuevas transacciones cada cuatro
minutos; si la comprobación falla no se abre una conexión. El proceso de
metadatos recibe una lista limitada de variables, sin secretos de Auth0 ni URI.

La configuración privada local usa `FINANZAS_REGISTRY_MODE=neon-development`,
una URI runtime, un certificado raíz, libpq18 y el perfil autenticado de la CLI
Neon. Permanece fuera de Git y con ACL privada. La aplicación local conserva
Auth0 y la escucha en localhost; esto no es una publicación de producción.

Comprobaciones: URI exacta y rechazos, ausencia de secretos en procesos de
metadatos, rechazo de producción e identidad ajena; recorrido completo local
de sesión firmada, escritura/recibo, dos propietarios, cierre y revocación.
Prueba real desde Windows el 4 de diciembre: metadatos contrastados, conexión
runtime con TLS estricto y resolución de identidad ficticia inexistente devuelve
null. No se creó un perfil ni se escribió un documento en esa prueba.

La asociación de una persona a un perfil continúa siendo una operación
administrativa explícita desde una identidad verificada vigente; no se realiza
automáticamente al iniciar sesión. Recuperación preparada en `activation.ts`:
deshabilitar usuario, bloquear perfil e incrementar la época de autorización,
conservando documentos y recibos. Falta completar el recorrido real con una
sesión vigente y un perfil provisionado antes de declarar acceso financiero real.

Seguridad de dependencias: overrides exactos cross-spawn7.1.2, tar8.1.2 y
ws8.23.1; auditoría del lock sin vulnerabilidades. Se comprobaron la extracción
real de plantillas Android/iOS de Capacitor con tar8, ejecución en Windows y
compilación nativa. El registro conserva versiones e integridades anteriores y
nuevas en `docs/security-lock-review.json`, con las otras dependencias protegidas.

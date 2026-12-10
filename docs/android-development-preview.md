# Prueba de sincronización en Android

El 10 de diciembre de 2026 se cerró la prueba de Chrome en Android 17 con datos ficticios. El perfil de desarrollo sirvió la copia de Neon, el móvil la restauró y siguió mostrando cuatro movimientos y tres carteras tras recargar. El envío explícito desde el móvil confirmó la revisión 2. En Windows, una segunda sesión leyó esa revisión y los mismos recuentos en la vista previa del servidor.

Tras cerrar sesión en Android, el usuario recargó el recurso protegido de perfiles y obtuvo `SESSION_REQUIRED`. La prueba cubre autenticación y sincronización. La edición con el teclado móvil y la interacción con los gráficos quedan fuera de este resultado.

## Cierre operativo

Se detuvieron el túnel y el servidor temporal de `127.0.0.1:3001`. El enlace público devolvió HTTP 530 y la aplicación local en el puerto 3000 respondió con HTTP 200. Al recargar Auth0 se comprobó que las listas de retorno de inicio y salida contenían únicamente las dos rutas originales de localhost. El usuario confirmó la retirada de la excepción temporal de Avast. La etapa B y la activación de perfiles estaban cerradas.

El detalle local está en `ci-artifacts/neon/mobile-preview-live-20261210.json`, fuera del repositorio. La conexión anterior al ajuste de Avast falló durante la validación del certificado. En la prueba completada estuvo activa la validación TLS.

## Reproducir la prueba temporal en Windows

1. Desde el checkout, ejecutar `npm ci` y `npm run build`. El operador necesita los archivos privados de desarrollo `auth0.env` y `registry.env` en `.secrets/auth0-development`, con permisos restringidos al usuario y SYSTEM.
2. Iniciar el conector oficial de Cloudflare hacia `http://127.0.0.1:3001` y fijar una hora de cierre. Registrar en Auth0 únicamente el callback `/api/identity/callback` y el retorno de salida `/access` bajo el origen HTTPS asignado. Conservar los retornos de localhost.
3. Asignar ese origen a `$origen` y ejecutar `& .\scripts\start-mobile-preview.ps1 -PublicOrigin $origen -CheckOnly`. Con los permisos, la compilación y los cierres administrativos verificados, iniciar el servidor con el mismo comando sin `-CheckOnly`. `-Hours` fija la duración de la vista previa. El conector debe detenerse dentro de la ventana acordada.
4. Desde el directorio del proyecto, ejecutar `node scripts/verify-development-site.mjs $origen`. A continuación, verificar en el teléfono el acceso con Auth0 y la sincronización explícita del perfil de desarrollo. Comprobar la revisión en un segundo navegador.
5. Al terminar, cerrar sesión, recargar el recurso protegido, detener el servidor temporal y su conector, y retirar sus dos retornos de Auth0. Comparar las listas con los valores previos. Retirar cualquier excepción temporal de antivirus que el operador hubiera creado para la sesión.

## Siguiente entrega: piloto con URL estable

El objetivo es poder iniciar sesión y recuperar la misma revisión con el ordenador apagado. Para evaluar el alojamiento, usar una cuenta de desarrollo con coste cero, una URL HTTPS fija y datos ficticios. El proyecto de Cloud Run usado anteriormente devolvió un error de facturación. [AI Studio documenta un Starter Tier para cuentas elegibles](https://aistudio.google.com/docs/aistudio-deploying). Otra opción a evaluar es un servicio web Free de Render en un workspace sin método de pago. Si se agota su cuota de transferencia, ese servicio se suspende. [Condiciones de Render Free](https://render.com/docs/free).

El servidor actual usa una sesión de la CLI de Neon en Windows para verificar los metadatos. Antes de registrar el nuevo origen en Auth0, el piloto necesita un arranque compatible con el host, `psql` 18, certificados de confianza y un mecanismo de lectura de metadatos limitado al proyecto, independiente del ordenador. Las consultas de aplicación deben conservar el rol runtime, TLS `verify-full`, channel binding y aislamiento por perfil. La clave personal de la CLI se queda en Windows.

Validar la URL con los archivos `dist/` exactos producidos para esa entrega. `node scripts/verify-development-site.mjs https://<host-de-desarrollo>` compara las tres entradas web y los JS y CSS referenciados por el HTML. Comprueba también la sesión anónima, la política de caché y el rechazo de la lista de perfiles. El resultado identifica la compilación del cliente. El identificador de despliegue del proveedor y su commit acreditan la versión del servidor. Después, probar en frío y tras un redespliegue la autenticación real, la lectura del perfil ficticio y el cierre de sesión desde fuera de Windows.

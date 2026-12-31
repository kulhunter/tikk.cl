Tikk.cl · Estudio para transmisiones en vivo

Se ejecuta con Node 24. Instalar con npm ci, verificar con npm test, compilar con npm run build y probar con npx wrangler dev. La rama respaldo-mundo-2026 preserva el proyecto anterior. En kulhunter/DTD hay una restauración verificada y el motor MIT.

La versión web usa Cloudflare Workers con recursos estáticos y Durable Objects SQLite. Cada clave aleatoria identifica una sala. La clave se muestra una vez. Las partidas son temporales. Se conserva el último canal y las órdenes de la cuenta. Conector de TikTok no oficial, experimental. Usar solo en canales autorizados.

Los pagos están desactivados de forma predeterminada. Configurar FLOW_MODE=sandbox y las claves FLOW_API_KEY y FLOW_SECRET_KEY como secretos del Worker tikk-studio. Verificar alta, rechazo, duplicados y retorno antes de activar production con credenciales independientes. Pro es un pase manual de 30 días. No hay renovación automática. No reutilizar claves del checkout de otros productos.

## Distribución

Ejecuta node server/package.mjs tras compilar para generar los cuatro ZIP privados antes de iniciar Wrangler. Se importan como datos del Worker, fuera de dist. La ruta /api/download/<juego> verifica el acceso en la cuenta. No publiques private-packages. El código fuente está en un repositorio público, por lo que este control solo restringe la descarga alojada. Los ZIP incluyen dependencias de Node, sin el runtime. Prueba los lanzadores en cada sistema antes del lanzamiento.

Cada compra de descarga acredita un juego. El plan online cubre 30 días y se renueva con otro pago voluntario. Los períodos se acumulan desde el vencimiento si el plan sigue vigente. No se guardan tarjetas. La beta permanece abierta mientras el cobro no esté configurado. No habilitar producción sin probar órdenes y cancelaciones en sandbox.

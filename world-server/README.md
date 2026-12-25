# Tikk World — mundo persistente

Este servicio mantiene una simulación autónoma aunque no haya jugadores conectados. Está separado del sitio estático de GitHub Pages.

## Qué hace

- Un Durable Object mantiene el estado canónico del mundo y programa una alarma cada minuto.
- 24 habitantes conservan ubicación, oficio, necesidades, ánimo, relaciones, habilidades y recuerdos.
- El reloj avanza en tiempo real; el servidor recupera hasta siete días de simulación si estuvo inactivo.
- Los habitantes siguen horarios de sueño, comida, trabajo, paseo y convivencia.
- La experiencia laboral incrementa habilidades; las relaciones evolucionan cuando los habitantes coinciden.
- Los eventos quedan guardados junto con el estado.

La simulación es determinista y ligera. No llama a un LLM por minuto: eso sería caro e innecesario. El aprendizaje actual es incremental por habilidades y relaciones, no entrenamiento de un modelo neuronal.

## Desplegar en Cloudflare

1. Crea una cuenta Cloudflare.
2. En GitHub, abre Settings → Secrets and variables → Actions.
3. Crea los secretos `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`.
   - El token necesita permisos de Workers Scripts: Edit.
4. Ejecuta Actions → **Deploy Tikk World API** → Run workflow.
5. Copia la URL `workers.dev` que muestra el paso de despliegue.
6. Abre `https://tikk.cl/aventura-demo/`, abre **MUNDO VIVO**, pulsa **Conectar servidor** y pega esa URL.

El juego seguirá funcionando sin el backend, pero en ese caso el panel indica claramente que se trata de una simulación local del navegador y no de un mundo compartido.

## API

- `GET /api/world` — estado y habitantes.
- `GET /api/world/events` — últimos acontecimientos.
- `GET /api/map?bbox=sur,oeste,norte,este` — edificios, calles, amenidades, lugares turísticos/históricos, áreas verdes y cuerpos de agua de OpenStreetMap para una zona pequeña. Limita cada consulta a 0.025 grados cuadrados y 1.500 elementos; cachea resultados una hora. Incluye atribución OSM y licencia ODbL.
- Solo lectura pública; no hay endpoint para alterar el estado desde el navegador.

## Datos geográficos reales

El endpoint de mapas consulta Overpass API sobre datos de OpenStreetMap. Está deliberadamente limitado a ventanas pequeñas para no descargar el planeta ni abusar de servidores comunitarios. El cliente debe solicitar solo el área cercana al jugador, reutilizar respuestas cacheadas y mostrar siempre la atribución «© OpenStreetMap contributors». Para producción a escala planetaria habrá que migrar a extractos regionales propios o un proveedor de tiles/3D Tiles con capacidad y licencia verificadas; Overpass no es un backend de streaming global.

## Desarrollo local

```bash
npm install
npm run dev
```

El estado del Durable Object persiste en almacenamiento SQLite administrado por Cloudflare. La alarma mantiene el mundo avanzando sin clientes conectados.

## Próxima integración visual

El cliente 3D debe convertir el estado de habitantes del servidor en posiciones y actividades visibles. El servidor es la fuente de verdad; el navegador solo renderiza cerca del jugador. El terreno procedural actual sigue siendo el renderer hasta que se integre el motor de terreno avanzado en una iteración separada.

## Modo autónomo sin servidor propio: GitHub Actions

DAN también puede avanzar sin mantener un servidor encendido ni depender de una cuenta de Cloudflare:

- `.github/workflows/dan-world-simulation.yml` despierta la simulación cada 15 minutos y también permite ejecución manual.
- `scripts/github-world-tick.mjs` ejecuta el mismo motor NPC del Worker en Node.js. Cada ejecución simula los minutos transcurridos (hasta 60 por ejecución), incluyendo necesidades, decisiones, relaciones, habilidades, recuerdos y recursos.
- El estado canónico de esta modalidad se guarda en `world-server/state/world.json`. Git conserva el historial de cambios, por lo que también conserva versiones anteriores de las memorias.
- El cliente intenta primero leer el último snapshot público desde GitHub Raw. Si todavía no existe o no está disponible, intenta el Worker y finalmente usa la simulación local del navegador.
- No se necesitan tokens, secretos ni claves de API: el workflow usa el `GITHUB_TOKEN` automático con permiso de escritura al repositorio.

**Importante:** esto es simulación por lotes, no un servidor en tiempo real. GitHub programa ejecuciones periódicas, pero puede retrasarlas; el motor recupera el tiempo pendiente gradualmente. Para este prototipo, los NPC avanzan aunque no haya jugadores, pero no se ejecuta un LLM ni se garantiza disponibilidad continua. El repositorio debe tener GitHub Actions habilitado y permitir que el token del workflow escriba en el repositorio.

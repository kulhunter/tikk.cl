# Tikk Aventura — arquitectura de mundo abierto

## Motor y generación del mundo

- Renderer web en Three.js con terreno procedural por chunks, primera persona, biomas, caminos, asentamientos y carga por proximidad.
- Los chunks se crean al explorar y se descargan al alejarse. La geometría del terreno se libera sin destruir geometrías GLB compartidas por otros chunks.
- El cliente usa niveles de detalle: LOD1 en escritorio y LOD2 en dispositivos táctiles; sombras y mapas ambientCG pesados se omiten en móviles.
- Modelos CC0 Tevy: personajes humanoides rigged de 56 huesos con clips idle/walk/wave/look, fauna animada, vehículos, árboles, plantas, casas e interiores amoblados.
- Quaternius sigue como biblioteca auxiliar y fallback procedural.
- Texturas PBR de Poly Haven y ambientCG, cielo atmosférico, nubes, niebla, iluminación física y sombras en escritorio.

## Persistencia y simulación autónoma

- Servicio Cloudflare Workers + Durable Objects con estado canónico de 24 habitantes en el valle experimental.\n- El home de tikk.cl ahora abre un globo interactivo MapLibre + OpenFreeMap, con datos vectoriales globales derivados de OpenStreetMap y extrusión 3D de edificios donde existen alturas disponibles.\n- Al elegir un punto del globo, la URL de Tikk Aventura transmite latitud/longitud; el Worker consulta Overpass para traer edificios, calles y puntos de interés de esa región, y el renderer Three.js proyecta esos datos al terreno local.
- Reloj, rutinas, hambre, energía, ánimo, habilidades, relaciones, recuerdos y registro de eventos.
- Cron Trigger de un minuto para simular sin jugadores conectados; el catch-up está limitado a 60 minutos por ejecución y recupera retrasos gradualmente.
- Las consultas de jugadores son estrictamente de solo lectura: no escriben el estado, no incrementan contadores y no adelantan el reloj.
- Agua, cultivos y bosque regeneran existencias por hora simulada; el mercado se abastece periódicamente desde la producción real del valle.
- La simulación actual es determinista e incremental: los habitantes desarrollan habilidades y relaciones, pero no ejecutan un LLM ni entrenan una red neuronal.
- El cliente renderiza habitantes del servidor cuando sus chunks están cargados; la simulación global vive en el Worker.

## Límite y despliegue

El cliente incorpora modelos 3D detallados con animación esquelética, pero no todos los recursos son fotogrametría. Las casas, árboles y personajes de Tevy son modelos CC0 authored; no se ha validado una biblioteca de escaneos fotogramétricos apta para sustituir todo el mundo. El sistema conserva fallbacks si falla una descarga externa.

El Worker está desplegado en Cloudflare y el cliente usa su URL por defecto. La población persistente sigue siendo un valle experimental: la cartografía del planeta es global, pero todavía no existe población distribuida por todas las regiones ni un sistema planetario de economía y ecosistemas.

## Fuentes

- [Tevy — modelos CC0 con LODs](https://tevy.dev/models)
- [Quaternius](https://quaternius.com)
- [Poly Haven](https://polyhaven.com)
- [ambientCG](https://ambientcg.com)
- [ProceduralTerrains](https://github.com/ZyFou/ProceduralTerrains) — referencia MIT para terreno procedural avanzado; todavía no integrado.
- [Worldloom](https://github.com/IotA-asce/worldloom) — referencia MIT para simulación social autónoma; no se integra como dependencia.
\n## Sociedad autónoma y atribución\n\n- `world-server/src/npc-society.js` adapta en JavaScript conceptos de necesidades, memoria episódica/compacción y relaciones sociales inspirados por [Autonomous World](https://github.com/gddickinson/autonomous_world), cuyo código está bajo MIT. La implementación Tikk es nueva y se documenta en `THIRD_PARTY_NOTICES.md`.\n- `world-server/src/npc-ai.js` puntúa motivos competidores, conserva planes, explica decisiones y registra reflexiones. Es autonomía simulada determinista; no es conciencia ni un LLM.\n- El mapa global utiliza OpenFreeMap/OpenMapTiles y OpenStreetMap; ver `THIRD_PARTY_NOTICES.md` para atribuciones y licencias.\n
## Cognición neuronal local sin tokens

- Cada residente tiene una política neuronal compacta (10 entradas, 12 neuronas ocultas, 11 acciones).
- La inferencia se ejecuta en JavaScript dentro del Worker y no llama a proveedores de modelos ni requiere API keys o tokens.
- Aprende de resultados observables de sus acciones mediante actualización online de la capa de salida: necesidades satisfechas, energía, ánimo y progreso de habilidades.
- Los parámetros y experiencias se guardan dentro del estado persistente del NPC en Durable Objects.
- La red no genera lenguaje natural ni equivale a un LLM. La personalidad, memoria episódica, relaciones, planes y reglas del mundo aportan el contexto narrativo; la política neuronal adapta preferencias y decisiones.
- El motor conserva una capa heurística de seguridad y necesidades, de modo que el NPC sigue funcionando incluso si el aprendizaje no está disponible.

## Mundo vivo sin jugadores

- El Worker ejecuta un Cron Trigger cada minuto y despierta el Durable Object aunque no haya visitas a la web ni jugadores conectados.
- La simulación se inicializa desde ese proceso programado; no requiere que un jugador visite primero Tikk.
- Las peticiones de jugadores a `/api/world` y `/api/world/events` son de solo lectura: no adelantan el reloj ni provocan decisiones de NPC.
- Cada ciclo autónomo persiste el estado, los recuerdos, las relaciones, los recursos y el aprendizaje neuronal. Se registran `autonomousRuns`, `autonomousMinutes` y `lastAutonomousTickAt` para auditar que el mundo progresa sin visitas.
- El límite de recuperación por ciclo sigue siendo 60 minutos; el cron de cada minuto mantiene el mundo al día. Si el proveedor pausa o falla, el siguiente ciclo recupera gradualmente el tiempo pendiente.

## Simulación por lotes en GitHub Actions (sin servidor propio)

- `.github/workflows/dan-world-simulation.yml` programa una ejecución cada 15 minutos y permite disparo manual.
- `world-server/scripts/github-world-tick.mjs` importa el mismo motor `advance()` / `tickNPC()` que utiliza el Worker y procesa el tiempo transcurrido aunque no haya jugadores conectados.
- `world-server/state/world.json` es el snapshot persistente de esta modalidad: incluye habitantes, identidades, necesidades, planes, relaciones, memorias, recursos, eventos y contadores de simulación.
- Cada ejecución escribe el snapshot en el repositorio mediante el `GITHUB_TOKEN`; el historial Git conserva los estados anteriores. No se generan commits por cada recuerdo, sino uno por ciclo programado.
- `aventura-demo/world-client.js` consulta primero el snapshot de GitHub Raw y, si no está disponible, conserva el fallback al Worker y a la simulación local.
- La simulación por Actions es eventual y por lotes, no tiempo real: los cron pueden retrasarse o no ejecutarse puntualmente. El motor recupera hasta 60 minutos por ejecución. No ejecuta un LLM local; las decisiones actuales son deterministas y autónomas dentro de las reglas del mundo.

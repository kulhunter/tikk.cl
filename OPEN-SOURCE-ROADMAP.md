# Tikk Aventura — mapa de reutilización open source

Este documento registra candidatos evaluados para acelerar el desarrollo. No significa que todo el repositorio externo esté copiado ni que sus sistemas estén integrados.

## Arquitectura actual y decisiones

- Cliente: Three.js 0.164.1, WebGL, chunks, terreno procedural y assets GLB.
- Servidor: Cloudflare Worker + Durable Object SQLite.
- Simulación: determinista, persistida y ejecutada mediante alarmas; no es un LLM autónomo.
- Objetivo: mundo geográfico real a escala planetaria, regiones cargadas por demanda, NPC con necesidades/metas/memoria, y cliente optimizado para móvil.

## Candidatos priorizados

| Proyecto | Licencia reportada | Uso potencial | Decisión |
|---|---|---|---|
| https://github.com/voxelize/voxelize | MIT | Motor voxel multijugador, entidades y agentes headless | Investigar como alternativa de backend/render, no mezclar todavía con Three.js |
| https://github.com/Divine-Star-Software/DivineVoxelEngine | MIT | Chunks, workers, generación, almacenamiento | Reutilizar patrones y evaluar paquetes; renderer oficial principal Babylon |
| https://github.com/CesiumGS/cesium | Apache-2.0 | Globo WGS84, 3D Tiles y streaming geográfico | Candidato principal para capa planeta; probar como escena/mapa separado antes de reemplazar renderer |
| https://github.com/recastnavigation/recastnavigation | zlib | Navmesh y pathfinding | Adaptar a WASM o usar implementación compatible con navegador |
| https://github.com/fegennari/3DWorld | GPL-3.0 | Referencia de ciudad procedural, interiores, fauna y comportamiento | Estudiar ideas; no copiar código sin aceptar obligaciones GPL |
| https://github.com/Refloow/Minecraft-Like-Voxel-Game | MIT | Prototipo voxel JS pequeño | Referencia educativa, no motor base |
| https://github.com/aleksanderpalamar/voxterra | GPL-3.0 | Chunks, biomas, workers, persistencia local | Referencia técnica; licencia copyleft |
| https://github.com/YarnSpinnerTool/YarnSpinner | MIT | Diálogos narrativos con nodos y variables | Útil para conversaciones guionadas; C# core requiere adaptación |

## Integración que sí está activa

world-server/src/npc-ai.js incorpora una primera capa de Utility AI determinista:
- Compara metas de dormir, comer, trabajar, socializar y explorar.
- Evalúa necesidades, horario, personalidad y habitantes cercanos.
- Mueve al habitante hacia su hogar, trabajo o punto social.
- Persiste objetivo, decisión, relaciones y recuerdos en el estado del Durable Object.

Esto es una IA de selección de acciones basada en utilidades, no razonamiento lingüístico ni aprendizaje neuronal. Las decisiones y memorias son estructuradas.

## Siguientes etapas técnicas

1. Prototipo CesiumJS aislado con terreno de elevación abierto y atribución correcta; comprobar límites, formatos, coste y rendimiento antes de integrar.
2. Integrar navegación en cliente: rutas sobre terreno y obstáculos, luego navmesh por región.
3. Añadir economía y recursos: producción/consumo, inventario, comercio y cadenas de suministro.
4. Integrar diálogos narrativos con un runtime compatible con navegador.
5. Benchmark en móvil y escritorio; limitar entidades activas por distancia y simular agregados lejos del jugador.

## Reglas de reutilización

- Preferir MIT, Apache-2.0, BSD y zlib cuando encajen.
- Mantener LICENSE y avisos NOTICE de cada dependencia copiada.
- No copiar assets o código solo porque el repositorio sea público.
- Revisar dependencias, licencia de assets, actividad, build, compatibilidad de renderer y coste operativo antes de integrar.

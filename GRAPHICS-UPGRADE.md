# Tikk Aventura — plan de evolución gráfica

Fecha de revisión: 25-12-2026.

## Objetivo

Tikk Aventura pasa a ser la experiencia principal publicada en https://tikk.cl. La referencia de calidad es un mundo abierto cinematográfico de nueva generación: materiales físicamente correctos, iluminación realista, humanos articulados, vehículos detallados, vegetación densa, calles con vida, interiores y escenarios que se transmiten progresivamente. La identidad, personajes, mapa y narrativa deben ser originales de Tikk; GTA VI es una referencia de calidad, no contenido para copiar.

No prometer paridad literal con GTA VI: un navegador tiene límites de memoria, GPU, ancho de banda y compatibilidad. El objetivo es maximizar calidad percibida con streaming, LOD, compresión y perfiles gráficos adaptativos.

## Estado técnico encontrado

- La entrada principal de tikk.cl ahora muestra el juego a pantalla completa desde `/aventura-demo/leonida/`, manteniendo el dominio `tikk.cl` en la barra del navegador.
- El motor LEONIDA está incorporado como submódulo en `aventura-demo/leonida-engine` y usa Three.js + Rapier. Su código tiene licencia MIT; el proyecto original se describe como fan-project no comercial y contiene referencias de GTA. Tikk debe conservar los avisos MIT y eliminar progresivamente nombres, personajes, marcas, mapas y narrativa de terceros. No usar recursos de Rockstar.
- La ciudad actual es de geometría procedural estilizada/low-poly. `BuildingBuilder.ts`, `CarBuilder.ts`, `PedBuilder.ts`, `Materials.ts` y `Textures.ts` confirman que edificios, vehículos y texturas se generan principalmente con primitivas y canvas. Esa es la principal barrera visual.
- Ya existe una integración de modelos MakeHuman/MPFB CC0 en `aventura-demo/tikk-realistic-characters.ts`, conectada mediante `patch-leonida.mjs`. El sistema muestra el jugador y hasta 10 NPC cercanos con rig y animaciones. Es una base inicial, no una solución de población realista completa.
- Los 1.545 modelos Quaternius del catálogo existente son CC0, pero su estilo no sirve como fuente principal para una estética fotorrealista.

## Investigación de proyectos y activos existentes

### 1. Mantener Three.js + Rapier como base de juego por ahora

LEONIDA ya contiene física, tráfico, personajes, IA de peatones, policía, misiones, economía, interiores y UI. Migrar todo a otro motor hoy arriesga perder meses de lógica y pruebas. Mejor reemplazar la capa visual y mantener la simulación/colisiones hasta que una prueba comparativa demuestre que el cambio de motor es imprescindible.

### 2. NASA 3D Tiles Renderer — https://github.com/NASA-AMMOS/3DTilesRendererJS

- Licencia: Apache-2.0.
- Compatibilidad: integración directa con Three.js.
- Uso propuesto: streaming por teselas de edificios, fotogrametría, nubes de puntos y terreno con selección de nivel de detalle.
- Decisión: candidato preferente para probar escenarios extensos. No integrar todavía hasta elegir una fuente de datos 3D Tiles con licencia de uso comercial clara, atribución y permisos de redistribución. No asumir que las capas 3D de proveedores comerciales se pueden reutilizar.

### 3. Poly Haven — https://polyhaven.com/

- Licencia de HDRI, texturas y modelos: CC0, incluido uso comercial.
- Calidad: texturas escaneadas PBR de alta resolución, HDRI sin recorte y modelos de alta calidad.
- Uso propuesto: iluminación ambiental, materiales de pavimento, hormigón, vidrio, madera, vegetación, rocas, mobiliario y props cercanos.
- Decisión: fuente principal de materiales y props. Descargar y alojar versiones optimizadas en Tikk/R2; no depender de hotlinks de terceros para los assets esenciales.

### 4. MakeHuman / MPFB — https://static.makehumancommunity.org/about/license.html

- Los activos base de MakeHuman y MPFB son CC0; el código de las herramientas tiene licencias GPL/AGPL separadas.
- Tikk ya incorpora un modelo humano riggeado y animaciones exportadas.
- Uso propuesto: generar variaciones originales de rostro, cuerpo, piel, cabello y vestuario; retarget de animaciones y niveles de detalle para multitudes.
- Decisión: mantener el uso de los assets exportados CC0, documentar procedencia y ampliar el sistema; no integrar el código GPL/AGPL de las herramientas en el runtime.

### 5. PlayCanvas Engine — https://github.com/playcanvas/engine

- Licencia: MIT; motor web con WebGPU y WebGL2.
- Uso potencial: alternativa si Three.js no alcanza los objetivos de renderizado o herramientas.
- Decisión: no migrar ahora. Su motor es potente, pero portar los sistemas existentes de LEONIDA sería una reescritura considerable. Hacer benchmark aislado antes de tomar esa decisión.

### 6. GaussianSplats3D — https://github.com/mkkellogg/GaussianSplats3D

- Licencia: MIT; renderizado de Gaussian Splats integrado con Three.js.
- Uso potencial: escenarios capturados por fotogrametría/Gaussian Splatting para zonas decorativas o fondos inmersivos.
- Limitación: los splats no sustituyen geometría colisionable ni son adecuados por sí solos para cada edificio interactivo. Se requiere una malla/collider simplificado paralelo.
- Decisión: evaluar en zonas de alta calidad visual, no usar como único sistema del mundo.

## Arquitectura visual objetivo

1. **Mundo/terreno:** terreno y ciudad transmitidos por chunks/3D Tiles, con LOD geométrico, culling por cámara y presupuesto de memoria. Datos abiertos solo con licencia y atribución verificadas.
2. **Geometría de juego:** colisionadores y mallas simplificadas independientes de la representación visual. El jugador, vehículos y NPC no colisionan contra millones de triángulos de fotogrametría.
3. **Edificios:** modelos GLB detallados por distrito, interiores modulares, materiales PBR, ventanas con emisión nocturna y variantes de LOD.
4. **Humanos:** rig humano de alta calidad, ropa y pelo intercambiables, animación locomotora, IK de pies/manos, expresiones faciales, gestos y retarget. LOD humanoide para multitudes lejanas.
5. **Vehículos:** modelos originales con interiores, ruedas articuladas, luces, materiales de pintura/vidrio/goma, daños visuales y colisionadores simplificados.
6. **Vegetación y ambiente:** especies de árboles/arbustos por bioma, instancing, viento, sombras y densidad variable; agua, nubes, lluvia, niebla y ciclo horario.
7. **Renderizado:** HDRI + luz solar física, tone mapping, sombras por cascada, oclusión ambiental, antialiasing, reflejos selectivos, exposición y color grading. Activar efectos caros solo cuando la GPU lo soporte.
8. **Streaming y rendimiento:** GLB con Meshopt/Draco donde convenga, texturas KTX2/Basis, caché, descarga por proximidad, workers, LOD y perfiles Ultra/Alto/Medio/Móvil.

## Orden de ejecución y aceptación

### Fase A — Escena de referencia fotorrealista
- Crear un único distrito pequeño de Tikk con una calle, manzana de edificios, vegetación, un vehículo y humanos.
- Usar assets CC0 verificados y alojados por Tikk.
- Comparar capturas en la misma cámara, iluminación y distancia contra el render actual.
- Aceptación: materiales PBR visibles, sombras coherentes, iluminación día/noche, escala correcta, carga sin errores, colisiones estables y FPS medidos en hardware de referencia.

### Fase B — Sustituir la ciudad procedural
- Mantener el road graph y gameplay; reemplazar fachadas/cubos por edificios GLB y kits modulares.
- LOD y streaming de chunks; interiores accesibles con colisión separada.

### Fase C — Humanos y vehículos
- Eliminar el límite artificial de 10 humanos realistas cuando el presupuesto de GPU lo permita; usar LOD/instancing para multitudes.
- Incorporar modelos de vehículos originales con materiales PBR, cabina y animaciones.

### Fase D — Mundo extenso
- Probar 3D Tiles y/o terreno segmentado con fuentes abiertas verificadas.
- Persistencia y simulación NPC permanecen server-authoritative; el render no decide la verdad del mundo.

## Reglas

- Investigar primero proyectos existentes y verificar actividad, licencia, calidad y compatibilidad antes de integrar.
- No copiar assets con licencias no comerciales, sin licencia o con marcas/personajes protegidos.
- No llamar fotorrealista a un modelo low-poly ni afirmar que una integración está terminada sin captura y prueba real.
- Mantener `tikk.cl` como dominio de entrada y producto visible. Los módulos antiguos permanecen en el historial/repositorio por ahora; no se borran físicamente hasta tener confirmación expresa del alcance de eliminación.

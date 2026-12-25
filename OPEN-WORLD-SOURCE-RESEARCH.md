# Investigación de motores y clones open-source para Tikk Aventura

Fecha de revisión: 25-12-2026.

## Objetivo de arquitectura

Tikk no debe ser un clon de una ciudad ficticia. Debe combinar:
- Geografía real del planeta como capa de referencia (OpenStreetMap y datos de elevación/biomas).
- Un motor 3D de exploración en tercera persona.
- Física de personaje, vehículos, colisiones, suspensión y tráfico.
- Simulación autónoma de habitantes que siga funcionando sin jugadores.
- Carga por regiones y niveles de detalle para no intentar renderizar la Tierra completa de una vez.

## Proyectos revisados

### 1. LEONIDA — referencia principal para sistemas GTA en navegador
- Repositorio: https://github.com/joelvictor/GTA-VI
- Licencia declarada: MIT.
- Stack: Three.js + Rapier WASM + TypeScript/Vite.
- Sistemas interesantes: física, cámara en tercera persona, nueve arquetipos de vehículos, tráfico, peatones, persecuciones, misiones, mapa/GPS, interiores y persistencia.
- Estado: prototipo amplio, con advertencia explícita de que ha tenido poco playtesting manual y algunos problemas conocidos.
- Decisión: usar como referencia de arquitectura y estudiar/portar módulos aislados. No sustituir de golpe el motor de Tikk ni copiar assets sin revisar sus avisos individuales. Su README lo describe como proyecto fan no comercial, por lo que no se debe convertir automáticamente en dependencia de producto comercial sin revisar ese alcance.

### 2. Grand Theg Auto I — referencia ligera compatible con Three.js
- Repositorio: https://github.com/joaonetovhc/grand-theg-auto-i
- Licencia declarada: MIT.
- Stack: Three.js y módulos ES2020 sin bundler.
- Sistemas: cámara TPS, ciudad procedural, vehículos, NPCs, tráfico, colisiones, HUD y minimapa.
- Estado: prototipo pequeño, 14×14 manzanas, 35 vehículos y 40 peatones según su README; actividad visible limitada.
- Decisión: buena referencia para portar módulos JavaScript pequeños, pero no es un mundo planetario ni una base visual AAA.

### 3. OpenLiberty — referencia de mundo abierto en Godot
- Repositorio: https://github.com/openfw-game/OpenLiberty
- Licencia declarada: MIT.
- Stack: Godot; carga y streaming de mapa, colisiones y modelos en formato RenderWare.
- Estado: proyecto activo y con comunidad; requiere que el usuario aporte archivos originales de GTA 3.
- Decisión: estudiar streaming, formatos y gestión de mundo. No trasladar archivos de GTA ni depender de assets propietarios.

### 4. Open Theft Auto / Night Drop — referencia de sistemas y gameplay
- Repositorio: https://github.com/alexbieber/GTA-mini
- Licencia declarada: MIT para el código; el proyecto declara arte CC0 para sus assets.
- Stack: Godot 4 y una pista Unity.
- Sistemas: vehículos, policía, peatones, economía, misiones, ciclo día/noche y controles.
- Decisión: referencia de diseño de sistemas, no integración directa en el cliente web actual.

## Proyectos descartados para copia directa

- https://github.com/gnaidu05/game — interesante vertical slice Three.js + Rapier + OpenStreetMap con tráfico, peatones y vehículos, pero no se encontró una licencia de código explícita en el repositorio revisado.
- https://github.com/imNauman/mini-gta6 — Three.js + Rapier, pero no se encontró una licencia explícita.
- https://github.com/Steinkoloss/liberty3d — prototipo GTA-like en Three.js, pero no se encontró una licencia explícita.
- https://github.com/angelaborowski/grand-theft-astra — buena arquitectura multiplayer/persistencia, pero su README indica que no se ha suministrado una licencia global del proyecto.

La disponibilidad pública de un repositorio no equivale a permiso para copiar o redistribuir su código. Los proyectos sin licencia explícita quedan como referencias de lectura, no como código vendorizado.

## Decisiones aplicadas en Tikk

- La pantalla de inicio del planeta ya no depende de que el CDN de MapLibre termine de cargar: el mapa es progresivo y la navegación principal no queda bloqueada.
- El juego inicia el terreno procedural y deja la geografía OSM cargando en segundo plano.
- Se incorporó cámara en tercera persona y un primer vehículo conducible con aceleración, frenado, dirección, deriva, suspensión simplificada, colisión y daño.
- La física del vehículo está encapsulada en `aventura-demo/vehicle-physics.js` y no hace llamadas externas.

## Próximos pasos técnicos

1. Integrar Rapier WASM en el pipeline de build del juego y servir el bundle desde el propio dominio.
2. Reemplazar la física simplificada del vehículo por cuerpos rígidos, raycast wheels/suspensión, colisiones de edificios y terreno.
3. Portar de forma selectiva sistemas MIT de LEONIDA/Grand Theg Auto tras revisar dependencias y licencias por archivo.
4. Crear tráfico con grafo de calles OSM y reglas por país/ciudad.
5. Vincular biomas, clima, horarios, ocupaciones, densidad y economía local con la región geográfica.
6. Añadir pruebas de carga, rendimiento y playtesting real en escritorio y móvil.

## Principio de integración

No importar un clon entero a ciegas. Cada módulo debe pasar por revisión de licencia, compatibilidad de Three.js, tamaño, rendimiento, pruebas y encaje con la simulación planetaria autónoma de Tikk.

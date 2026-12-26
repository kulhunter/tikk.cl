# Dan · Historias de la Costa

La portada abre la ciudad y permite empezar con **Jugar como Dan**. Su aspecto usa el cuerpo animado MakeHuman CC0 ya incluido y añade materiales, barba y gafas propios; los modelos de los peatones no cambian. Si falla la descarga de los modelos, se usa la versión ligera del personaje. El diseño no incluye la foto de referencia.

- **WASD**: caminar. **Shift**: correr. **F**: entrar o salir de un vehículo.
- **J**: iniciar **Encargo de la Costa**. Sigue los tres puntos del mapa y baja del vehículo para completar cada parada. Si cambiaste el destino, **J** vuelve a mostrar la ruta. El tiempo no corre con los menús abiertos. El récord se guarda con la partida.
- El inicio deja explorar libremente sin activar la primera misión del motor por defecto. Para volver a esa introducción, abre `/aventura-demo/leonida/?campaign=classic`.

## Primer encargo

Al entrar, **Marcar el comedor** fija El Faro como destino sin iniciar el cronómetro. Acércate y elige **Iniciar encargo** o usa **J**. **Ahora no** mantiene la exploración libre; el juego recuerda tu elección y conserva el récord de partidas actuales.

## Paseo por el puerto

El mapa identifica tres lugares para recorrer: **Comedor El Faro**, **Almacén La Dársena** y **Estación Marea**. Acércate a pie para registrar cada uno. El progreso queda en la misma partida que el récord del encargo. Las fachadas usan materiales propios, sin descargas adicionales; los letreros y vitrinas se iluminan al anochecer.

El decorado y el paseo se pueden desactivar para comparar con el original en `/aventura-demo/leonida/?port=classic`. No cambian los edificios físicos, el tráfico, el acceso a los interiores ni el encargo de tres paradas.

## Segunda ronda

- **B** al volante: inicia la Prueba del Puerto. Detente en los tres círculos del recorrido. El reloj empieza tras la primera parada; el mejor tiempo se guarda.
- **Y** a pie, cerca de un residente: conversa. Los habitantes del puerto usan el registro de la simulación; la partida recuerda a quién conoció Dan.
- En pantallas táctiles: joystick izquierdo, deslizar a la derecha para mirar y botones de interacción, conducción y actividades. En escritorio se mantienen las teclas.
- En el puerto puede aparecer neblina y llovizna; `?weather=wet` permite verla y `?weather=off` la desactiva.
- En móviles se ajusta la calidad por defecto. Se puede abrir con `?quality=low`, `?quality=medium` o `?quality=high` desde la portada. El personaje principal conserva su modelo animado. El compilado arma los cinco GLB desde sus partes, reduciendo de 18 a 5 las peticiones de esos modelos sin cambiar sus bytes. El brillo ambiental HDR se reserva para calidad alta.
- El juego incluye localmente sus mapas de materiales y la iluminación CC0, con un manifiesto de procedencia e integridad. La copia del estado de los habitantes también se incluye y aparece como tal si no hay conexión a la simulación. `?world=offline` parte solo de esa copia. No necesita descargar esos archivos desde los proveedores para compilar.

## Más vida en el puerto

- **V** cambia la vista de Dan en tierra. En el celular está en **Acciones → Cambiar vista**. El vehículo conserva la cámara exterior y restaura tu vista al bajar.
- **N**, junto a La Dársena, abre la Mesa de despacho. Lee el pedido y clasifica tres cargas. Usa los números, el mouse o el toque.
- La carga, los contenedores y el mástil son modelos CC0 de Tevy, incluidos localmente y cargados solo cerca del puerto. Los modelos livianos se eligen en pantallas táctiles. Para comparar usa `?cargo=off` en la portada.

Los peatones y autos visibles usan listas de instancias compactas; no se envían al render casillas vacías del motor. Eso no quita tráfico, personajes ni física. En una comparación local de cuadros WebGL con sombras, el contador pasó de cerca de 11,1 millones a 1,05 millones de triángulos enviados por cuadro. No es una medición de FPS en iPhone.

Se conserva el adaptador experimental Rocketbox de la rama principal, pero la compilación normal no depende de descargar su biblioteca. Si instalas el paquete opcional con `node ../download-rocketbox-assets.mjs` desde `aventura-demo/leonida-engine`, vuelve a compilar. Hasta entonces, Dan y los peatones usan los modelos ya incluidos.

El paseo incorpora un mural inspirado en los cerros portuarios y señales pintadas para La Dársena y Estación Marea; son originales y no requieren bajar imágenes. Los comerciantes caminan hacia su trabajo o vuelven a casa según el último estado de la simulación.

## Indicaciones durante el juego

La Dársena ahora tiene una entrada de carga abierta, patio marcado, letrero de acceso e iluminación al atardecer. La cerca y el marco tienen colisión; la calzada queda libre.

- En la **Prueba del Puerto**, el marcador indica distancia y velocidad. Si vas demasiado rápido dentro de la zona, cambia a naranja; al frenar, cambia a verde y muestra cuánto falta para dar por válida la parada.
- En el celular, el joystick y la zona de cámara muestran cuándo reciben un gesto. El mismo gesto gira igual en vertical y horizontal. Al acercarte a una interacción, puedes tocar su botón sin abrir **Acciones**.
- Felipe, Camila y Elena muestran su nombre y su rutina al acercarte y mirarlos sin obstáculos. Si ya hablaron con Dan, pueden recordar si fue hoy, ayer o hace varios días. El encuentro queda guardado en la partida.

## Detalle de calle y móvil

La avenida inicial usa imágenes CC0 de asfalto y hormigón, juntas y pintura desgastada. Conserva el trazado, el tráfico y las colisiones del mapa. Las ventanas responden a la hora y el paso por la entrada del recinto no cambia. Compara los materiales con `?street=classic`.

Dan usa telas oscuras con textura; la piel cubierta por la ropa no se dibuja bajo esas zonas. El modelo de peatón ligero mantiene sus siete lotes de dibujo, con más detalle de silueta y menos triángulos. Los coches conservan física, luces y ruedas animadas, con carrocería y ventanillas rediseñadas. En móvil, el HUD se separa de los botones táctiles.

El juego no activa la pista ambiental sintética al comenzar. Los pasos, avisos y el motor del coche que conduce Dan siguen activos.

## Manejo y veredas

Hay un sedán estacionado en una plaza de la avenida cercana al punto de partida. En escritorio, **W** acelera, **S** frena y, al detenerse, mete reversa. **F** entra o baja del auto. En el teléfono, el joystick gira y los pedales **Acelerar** y **Freno / Reversa** quedan separados; **Bajar** usa la misma comprobación de salida que F.

Al bajar, el juego busca suelo libre junto a una puerta. Si no hay espacio a ningún lado, Dan se queda dentro. Puedes subir bordillos normales despacio en el auto o caminar a la vereda sin saltar. Un muro sigue bloqueando el paso.

## Prueba local

Desde `aventura-demo/leonida-engine`: aplica `node ../patch-leonida.mjs`, instala con `npm ci` y compila con `npm run build -- --base=./ --outDir=../leonida --emptyOutDir`. Sirve después el repositorio desde la raíz y abre la portada para comprobar el recorrido real.

Con el servidor local activo, ejecuta `node aventura-demo/smoke-port.mjs` desde la raíz para verificar mapa, iluminación nocturna, descubrimientos y guardado. Usa `TIKK_TEST_URL` si cambias el puerto.

`node aventura-demo/smoke-first-minute.mjs` verifica desde la portada la vista de Dan, el despacho con mouse, el manejo y el progreso recuperado. Bloquea todo recurso de terceros.

Las pruebas opcionales de jugabilidad son `node aventura-demo/smoke-driving.mjs`, `node aventura-demo/smoke-touch.mjs` y `node aventura-demo/smoke-touch-feedback.mjs`. El test táctil emula un iPhone en Chromium; no sustituye una prueba con Safari en un equipo real.

# Dan · Historias de la Costa

La portada abre la ciudad y permite empezar con **Jugar como Dan**. Su aspecto usa el cuerpo animado MakeHuman CC0 ya incluido y añade materiales, barba y gafas propios; los modelos de los peatones no cambian. Si falla la descarga de los modelos, se usa la versión ligera del personaje. El diseño no incluye la foto de referencia.

- **WASD**: caminar. **Shift**: correr. **F**: entrar o salir de un vehículo.
- **J**: iniciar **Encargo de la Costa**. Sigue los tres puntos del mapa y baja del vehículo para completar cada parada. Si cambiaste el destino, **J** vuelve a mostrar la ruta. El tiempo no corre con los menús abiertos. El récord se guarda con la partida.
- El inicio deja explorar libremente sin activar la primera misión del motor por defecto. Para volver a esa introducción, abre `/aventura-demo/leonida/?campaign=classic`.

## Paseo por el puerto

El mapa identifica tres lugares para recorrer: **Comedor El Faro**, **Almacén La Dársena** y **Estación Marea**. Acércate a pie para registrar cada uno. El progreso queda en la misma partida que el récord del encargo. Las fachadas usan materiales propios, sin descargas adicionales; los letreros y vitrinas se iluminan al anochecer.

El decorado y el paseo se pueden desactivar para comparar con el original en `/aventura-demo/leonida/?port=classic`. No cambian los edificios físicos, el tráfico, el acceso a los interiores ni el encargo de tres paradas.

## Prueba local

Desde `aventura-demo/leonida-engine`: aplica `node ../patch-leonida.mjs`, instala con `npm ci`, descarga los mapas opcionales con `node ../download-pbr-assets.mjs` y compila con `npm run build -- --base=./ --outDir=../leonida --emptyOutDir`. Sirve después el repositorio desde la raíz y abre la portada para comprobar el recorrido real.

Con el servidor local activo, ejecuta `node aventura-demo/smoke-port.mjs` desde la raíz para verificar mapa, iluminación nocturna, descubrimientos y guardado. Usa `TIKK_TEST_URL` si cambias el puerto.

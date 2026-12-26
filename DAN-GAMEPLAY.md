# Dan · Historias de la Costa

La portada abre la ciudad y permite empezar con **Jugar como Dan**. Su aspecto usa el cuerpo animado MakeHuman CC0 ya incluido y añade materiales, barba y gafas propios; los modelos de los peatones no cambian. Si falla la descarga de los modelos, se usa la versión ligera del personaje. El diseño no incluye la foto de referencia.

- **WASD**: caminar. **Shift**: correr. **F**: entrar o salir de un vehículo.
- **J**: iniciar **Encargo de la Costa**. Sigue los tres puntos del mapa y baja del vehículo para completar cada parada. Si cambiaste el destino, **J** vuelve a mostrar la ruta. El tiempo no corre con los menús abiertos. El récord se guarda con la partida.
- El inicio deja explorar libremente sin activar la primera misión del motor por defecto. Para volver a esa introducción, abre `/aventura-demo/leonida/?campaign=classic`.

## Prueba local

Desde `aventura-demo/leonida-engine`: aplica `node ../patch-leonida.mjs`, instala con `npm ci`, descarga los mapas opcionales con `node ../download-pbr-assets.mjs` y compila con `npm run build -- --base=./ --outDir=../leonida --emptyOutDir`. Sirve después el repositorio desde la raíz y abre la portada para comprobar el recorrido real.

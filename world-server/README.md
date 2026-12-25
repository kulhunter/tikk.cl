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
- Solo lectura pública; no hay endpoint para alterar el estado desde el navegador.

## Desarrollo local

```bash
npm install
npm run dev
```

El estado del Durable Object persiste en almacenamiento SQLite administrado por Cloudflare. La alarma mantiene el mundo avanzando sin clientes conectados.

## Próxima integración visual

El cliente 3D debe convertir el estado de habitantes del servidor en posiciones y actividades visibles. El servidor es la fuente de verdad; el navegador solo renderiza cerca del jugador. El terreno procedural actual sigue siendo el renderer hasta que se integre el motor de terreno avanzado en una iteración separada.
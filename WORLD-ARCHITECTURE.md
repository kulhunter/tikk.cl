# Tikk Aventura — arquitectura de mundo abierto

## Referencias open source verificadas

- [ProceduralTerrains](https://github.com/ZyFou/ProceduralTerrains) — MIT. Motor Three.js con terreno infinito por chunks, modo planeta, nubes, agua y exportación GLB. Se mantiene como candidato para la siguiente sustitución del terreno actual; no se copia código en esta entrega.
- [Worldloom](https://github.com/IotA-asce/worldloom) — MIT. Framework experimental de civilizaciones autónomas persistentes. Se estudia como referencia de simulación social, no como dependencia de producción.
- [Roamwright](https://github.com/enestaylan/roamwright) — motor de worldbuilding Three.js con clima, paisajes y rutas de personajes; requiere revisión adicional de licencia y madurez antes de adoptarlo.

## Implementado en esta fase

- Servicio independiente Cloudflare Workers + Durable Objects.
- Estado canónico persistente con 24 habitantes.
- Reloj, rutinas, hambre, energía, ánimo, habilidades, relaciones, recuerdos y registro de eventos.
- Alarmas de un minuto para simular sin jugadores conectados.
- Recuperación temporal al volver después de una interrupción.
- Panel de estado en el juego con distinción explícita entre servidor compartido y simulación local.

## Límite importante

El cliente actual sigue siendo un mundo procedural Three.js con NPCs geométricos. Esta entrega construye la base de persistencia y simulación, pero aún no reemplaza los modelos humanos por personajes hiperrealistas ni el terreno por ProceduralTerrains. El backend requiere desplegarse en una cuenta Cloudflare y conectar su URL al juego para que la simulación sea realmente compartida entre jugadores.
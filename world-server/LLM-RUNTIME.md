# DAN — Runtime de razonamiento local de NPC

## Modelo y runtime

- **Modelo:** Qwen2.5-1.5B-Instruct, cuantización GGUF Q4_K_M.
- **Repositorio del modelo:** https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF
- **Licencia del modelo:** Apache-2.0.
- **Runtime:** llama.cpp, release b13707.
- **Licencia del runtime:** MIT.
- **Inferencia:** CPU local dentro del runner efímero de GitHub Actions. No se llama a una API comercial de inferencia.
- **Pesos:** se descargan una vez y se conservan en GitHub Actions Cache; no se guardan en Git ni en el Worker.

## Cómo funciona

Cada residente recibe una decisión independiente a partir de su propia identidad, personalidad, necesidades, inventario, creencias, objetivos, recuerdos, relaciones y contexto cercano. El modelo compartido propone una acción entre las opciones válidas que genera la simulación y prepara una frase de diálogo personal para cuando un jugador se acerque. El motor valida el identificador y aplica la decisión durante el siguiente tramo simulado; el diálogo se muestra como texto seguro y vence junto con la decisión.

Los pesos son compartidos para los 24 residentes; la individualidad reside en el contexto, la memoria, las relaciones y el estado persistente de cada NPC. No se entrenan 24 modelos separados.

El razonamiento se ejecuta antes del avance programado del mundo. Cada decisión vence después de 15 minutos simulados. Si el modelo no responde, entrega JSON inválido o propone una acción no permitida, ese residente continúa con su política neuronal determinista y sus rutinas existentes.

## Límites actuales

- Modelo compacto de 1.5B parámetros cuantizado; no equivale a un modelo grande ni garantiza decisiones humanas.
- Una pasada de decisión por residente en cada ejecución programada; no hay conversación interna continua.
- La simulación sigue avanzando aunque no haya jugadores conectados.
- Esto es inferencia local en un runner cloud efímero, no inferencia en el navegador del jugador ni un servidor dedicado permanente.
- No implica conciencia, emociones reales ni aprendizaje autónomo de los pesos del LLM. La memoria y el aprendizaje de preferencias se mantienen en los datos individuales de cada residente.

## Operación

El workflow `.github/workflows/dan-world-simulation.yml` descarga el runtime y los pesos, inicia `llama-server` local, ejecuta `world-server/scripts/llm-decisions.mjs` y después avanza y persiste el mundo. La validación de CI comprueba la sintaxis del runner y las pruebas del motor.

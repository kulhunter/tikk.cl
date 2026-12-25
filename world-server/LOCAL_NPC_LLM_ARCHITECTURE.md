# DAN — Offline NPC cognition and local-LLM path

## Smallville review (2026-12-25)

Repository: https://github.com/nmatter1/smallville

- MIT license confirmed in upstream LICENSE; retain the copyright and license notice if substantial code is ever copied.
- Its generative-agent pattern uses a memory stream, observations, retrieval, reflection and planning. This is a strong conceptual fit.
- README describes a Java 17 simulation server and JavaScript client. The default launch requires an OpenAI API key. LocalAI is mentioned as an alternative but is a separately installed inference service.
- GitHub metadata at review: 840 stars, 83 forks, last push 2023-10-11, metadata updated 2026-12-10. It is not a drop-in for DAN's JavaScript Cloudflare Durable Object runtime.
- Decision: adopt the memory-stream/retrieval/reflection/planning pattern, not the API-dependent server. No Smallville source code is copied.

## Current DAN architecture

The authoritative simulation remains in world-server (Cloudflare Worker + Durable Object). Each NPC has persistent needs, personality, beliefs, long-term goals, episodic and consolidated memories, relationship history, a current plan and an online-updated neural action policy.

The new npc-cognition.js adds deterministic memory retrieval and reflection. It runs in the existing simulation without an API key, network request, external model host or per-NPC token cost. The 3D client remains presentation-only.

## One brain per NPC

Each resident has an individual persistent cognitive state and policy. This is not a separate heavyweight LLM process per person. The offline brain autonomously selects and executes validated actions, recalls relevant personal memories, forms simple beliefs, reflects on patterns and updates long-term goals. This is simulated autonomy, not consciousness.

## Local LLM upgrade path (no external inference)

A full LLM cannot realistically be embedded in the current Cloudflare Worker bundle. To add language-level reasoning without sending NPC context to a third party:
1. Keep deterministic cognition as the always-on fallback.
2. Add an optional local inference process (for example llama.cpp with a quantized model stored on the same machine/server). Bind it only to loopback/private networking; never call OpenAI, Anthropic, Gemini or other hosted endpoints.
3. Assemble compact per-NPC context from memories, beliefs, needs, relationships and world affordances.
4. Require strict JSON action proposals. The world server validates every proposal against reachability, inventory, resources, permissions and physics before execution.
5. Invoke language reasoning only on meaningful events, not every simulation minute.
6. If local inference is unavailable, the deterministic brain continues without pausing the world.

A model file still must be installed on the machine running inference. Runtime operation can be offline after installation; a pretrained LLM cannot exist without model weights.

## Boundaries

- Do not describe NPCs as conscious or sentient.
- Do not let a language model directly mutate inventory, balances, position, relationships or world resources.
- Do not add a remote LLM API as a hidden dependency.
- Do not make the Cloudflare Worker wait on a local LLM host.

# Open-source research baseline for Tikk Aventura

Reviewed: 2026-12-25

This file records the first-pass source and license review before implementation work. Recheck upstream activity, license text, asset notices, and compatibility before copying code or assets; a README summary is not a substitute for the full license.

## Architectural references

### MineWorld — https://github.com/yuema137/MineWorld
- Relevant ideas: authoritative simulation server; controllers submit action intents; domain systems validate and resolve actions; immutable event history; independent presentation clients; headless deterministic simulation; installable system/world/controller/presentation/asset packs.
- Stack: Rust kernel, Godot clients, Python agent client, SQLite.
- Fit: very strong architecture reference for separating world truth, NPC cognition, and 3D rendering. Its domain-pack model is a good long-term direction for Tikk.
- License finding: repository uses **MIT + NO CLAUDE License (MITNC-1.0)**, not the standard MIT license. It contains an explicit excluded-party restriction. Treat it as source-available, not OSI-approved open source. Do not copy or vendor its code under the current project's ordinary open-source reuse policy without a separate legal review.
- Decision: architecture study only; no source copied.

### Common Ground — https://github.com/fraferra/agents-world
- Relevant ideas: deterministic agent-based society; needs, skills, memories, family, migration, trade, industry, technology, culture, diplomacy, births/deaths; headless simulation and browser visualization; reproducible seeded worlds.
- Stack: native JavaScript ES modules, worker-based simulation, browser client, IndexedDB.
- Fit: high conceptual and language compatibility with Tikk's JavaScript world server. Useful reference for population lifecycle, family lineage, economy, deterministic simulation, and scalable snapshots.
- License finding: no LICENSE file was present in the repository root listing at review time. Public visibility does not grant reuse rights.
- Decision: inspect behavior and architecture only; do not copy code/assets unless an explicit compatible license is added.

### popsim — https://github.com/morriartie/population_simulator
- Relevant ideas: NPC-driven emergent economy, local price memory, city order books, continuous double auction, trade routes, price discovery, strict conservation of money/goods, ledger replay and reproducible scenarios.
- Stack: Python ECS, SQLite-backed market API, Docker dashboard.
- Fit: excellent economic design reference, but the Python service would be a separate subsystem rather than a direct drop-in to the current Cloudflare JavaScript worker.
- License finding: **PolyForm Noncommercial 1.0.0**. Commercial use requires prior authorization; the project cannot be assumed reusable in a commercial Tikk product.
- Decision: conceptual reference only; no source copied. Revisit only with explicit commercial permission or a license change.

### Bigville — https://github.com/ozmalabs/bigville
- Relevant ideas: embodied cognition, action affordances, validated world actions, physical needs and capabilities, deterministic backends, social/institutional systems, persistence and replay.
- Stack: Python simulation/API and Phaser browser game.
- Fit: strong reference for grounding NPC decisions in what bodies can physically reach and do, rather than letting cognition directly mutate the world.
- License finding: no LICENSE file was present in the repository root listing at review time. Public visibility does not grant reuse rights.
- Decision: architecture study only; no source copied unless an explicit compatible license is added.

## Existing Tikk foundation

Tikk already has a JavaScript/Cloudflare Durable Object simulation, server-owned resource interactions, NPC needs and action scoring, memories, reciprocal relationships, a scheduled world clock, persistent state, and a Three.js presentation client. npc-society.js already documents an independent adaptation from https://github.com/gddickinson/autonomous_world; preserve and verify the notices in THIRD_PARTY_NOTICES.md when modifying that area.

## Current implementation direction

1. Keep the world server authoritative. NPCs may propose actions; only server-side systems validate and apply them.
2. Keep cognition, world rules, persistence, and rendering as separable modules.
3. Add auditable resource and money transfers before introducing dynamic prices. Track creation, consumption, transfer, and loss explicitly; never create trade goods or currency silently.
4. Add deterministic tests for social cooldowns, project completion, resource conservation, and unattended simulation.
5. Prefer MIT, Apache-2.0, BSD, CC0, or similarly permissive licenses for code/assets intended for direct reuse. Record exceptions and asset-level licenses separately.
6. Before any future import, inspect the exact upstream files, dependencies, license, asset notices, and compatibility; use a small isolated adapter or port where possible rather than replacing Tikk's runtime wholesale.

## Reuse decision summary

| Project | Technical fit | License status at review | Direct reuse |
|---|---|---|---|
| MineWorld | Very high architecture fit; different runtime | MITNC-1.0 with excluded-party restriction | No; architecture reference |
| Common Ground | High; native JavaScript simulation | No root LICENSE found | No; architecture reference |
| popsim | Very high economy concepts; Python stack | PolyForm Noncommercial 1.0.0 | No for commercial Tikk without permission |
| Bigville | High embodied-agent concepts; Python/Phaser | No root LICENSE found | No; architecture reference |

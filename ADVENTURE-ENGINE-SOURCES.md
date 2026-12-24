# Adventure engine: research and provenance

Tikk's `adventure-engine.js` is an original, lightweight Canvas runtime written for this repository. It does not bundle or copy source code, sprites, maps, audio, or other assets from the projects below.

The implementation borrows general product and interaction ideas that are common in browser RPGs: top-down movement, collision boundaries, map landmarks, contextual interaction, keyboard/touch controls, and data-driven encounters.

## Projects researched

- [CatCity](https://github.com/w0wqaaa/CatCity) — MIT. Studied for its browser-first top-down exploration, NPC/quest/inventory architecture, and mobile-friendly controls. No code or assets copied.
- [Galgame Web Engine](https://github.com/bettercallcaleb/galgame-web-engine) — MIT. Studied for branching story data, dialogue, save/restore, and narrative route concepts. No code or assets copied.
- [RPG Crafter](https://github.com/paulantoine2/rpgcrafter) — researched as an architectural reference for separating a game editor, runtime, and portable data format. A repository-root LICENSE file was not found during review; no code or assets copied.
- [Pixel Scrolls](https://github.com/SantiagoIP/2D-Pixel-RPG) — researched for biome exploration, quests, and procedural browser rendering. License was not verified; no code or assets copied.
- [Pixel RPG Starter](https://github.com/samcbarth/pixelrpg) — researched for a minimal modular movement/dialogue/quest example. License was not verified; no code or assets copied.

## Tikk-specific additions

The engine currently adds a walkable pixel-art overworld to Tikk Aventura, with collision boundaries, landmarks for the existing six story locations, keyboard movement, touch controls, and contextual interaction. Story content, photos, trivia, and endings continue to come from the creator's Tikk payload.

Before adopting any external source code or artwork in a distributed product, verify the exact license for that repository and the provenance/license of each asset independently.

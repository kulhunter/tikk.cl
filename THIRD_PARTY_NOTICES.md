# Third-party notices

## Rompehielo question prompts

The curated conversation-question data in `data/rompehielo.json` is adapted from the user's repository `kulhunter/Rompehielo`.

Copyright (c) 2026 ROMPEHIELO

Licensed under the MIT License. The original license permits reuse, modification, distribution, sublicensing and sale, provided this copyright and permission notice are included.

The question prompts have been curated for the Regalitos card-deck experience. The original source repository and full license are available at https://github.com/kulhunter/Rompehielo.

## Pixel character sprite

The Ludi pixel sprite drawing routine in `pixel-character.js` is adapted from the user's own repository `kulhunter/ludumbar` (`js/characters.js`). It is reused here with the user's permission as a companion character for Regalitos. The Ludum Bar menus, brand dialogue, game logic and other venue-specific content are not included.

## Chiptune and sound effects

`audio.js` contains a new Regalitos Web Audio implementation and an original short chiptune melody. It does not include the Ludum Bar melody sequence or any external music recording.

## Tikk Aventura 3D assets

- [Tevy CC0 3D library](https://tevy.dev/models): rigged people, animated wildlife, vehicles, trees, plants, buildings and furnished interiors. Models are distributed under CC0 1.0 and loaded as glTF/GLB with device-specific LODs. The game credits Tevy in its start screen.
- [Quaternius](https://quaternius.com): supplemental CC0 1.0 GLB props and legacy fallback assets, catalogued in `aventura-demo/assets/asset-library.json`.
- [Poly Haven](https://polyhaven.com): CC0 PBR ground textures and photogrammetry-derived nature models. Tikk's Worker calls the public API with a project User-Agent, caches the file manifest, and proxies only an allowlist of model IDs. The game displays Poly Haven credit because it uses the live API.
- [ambientCG](https://ambientcg.com): CC0 PBR ground texture maps, loaded lazily on desktop.

The newer Tevy buildings, trees, plants and characters are detailed authored 3D assets, not verified photogrammetry scans. Do not describe them as photogrammetric captures. Assets are fetched on demand from their upstream CDNs; the project does not mirror their binary files.

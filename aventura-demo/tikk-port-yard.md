# Patio La Dársena

A loading apron gathers the existing CC0 cargo stacks and pallets into one visually legible destination. Original geometry, stamped/grooved concrete and Spanish signs were made for this game. The industrial site is fictional; the [official Port of Valparaíso report](https://www.puertovalparaiso.cl/epv/site/docs/20220215/20220215184916/memoria_2019.pdf#page=27) informed the overall relationship of open pavement, yard equipment and stacked containers; no pages, photographs, marks or models were imported.

- No new network requests. Existing CC0 cargo and decoders are unchanged.
- Builds once near La Dársena after road/sidewalk clearance and ground checks. More than nine meters of the steel gate remain open at ground level; the frame and short fence runs have static colliders. The paving is cosmetic and does not alter physical driving.
- One limited-range shadowless spot adds warm light below the gate at dusk. The game’s original day/night cycle controls it. The yard culls outside its range and neither system nor light is added in `?yard=off`, `?port=classic` or `?cargo=off`.
- Register `tikk-port-yard` in the build overlay list; the game adds no new asset files.
- Browser smoke: `node aventura-demo/tikk-port-yard-smoke.mjs` after the built repo is served, with optional `TIKK_TEST_URL`, `TIKK_CHROMIUM`, `TIKK_YARD_SCREENSHOT` and `TIKK_YARD_HOUR`.

# Arte y señalética del paseo portuario

`tikk-port-signage.ts` adds three original, diegetic plates to verified, non-door walls of the current landmarks. Cerro y Puerto is a painterly mural at El Faro; La Dársena gets an enamel plate for its cargo yard, and Marea gets a kilometer marker.

- Visual reference: the [UNESCO description of historic Valparaíso](https://whc.unesco.org/en/list/959/), chiefly the relationship between hillside neighborhoods, commercial streets and maritime public space. This fictional artwork does not reproduce a particular façade, copyrighted mural, logo, map or photo.
- Original code-drawn artwork, no external image or font dependency; Georgia/system fallback faces. The three textures are drawn at most once each, within 155 m, and culled beyond 240 m. The touch resolution is 512×192 rather than 768×288 where applicable. Their materials follow the existing nighttime value without adding real-time lights.
- They sit against the existing side walls outside entrance sightline. No new collider, route change, save state or keyboard binding.
- Copy `tikk-port-signage.ts` to the engine's `src/systems/tikk-port-signage/index.ts`. No other asset staging.
- `?signage=off` and `?port=classic` disable the paper/paint layer. Run `node aventura-demo/tikk-port-signage-smoke.mjs` after serving the built repo root, optionally with `TIKK_TEST_URL` and `TIKK_CHROMIUM`.

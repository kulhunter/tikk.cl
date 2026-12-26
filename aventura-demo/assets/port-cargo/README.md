# Port cargo props

Three authored industrial models from tevy, all **CC0 1.0 Universal** (not a scan of a specific port): a six-container stack, a yard floodlight mast, and a wrapped cargo pallet. [CC0 text](https://creativecommons.org/publicdomain/zero/1.0/). The files are unchanged upstream GLBs. `sources.json` records each source and pin, exact byte size, triangle count, and verified SHA-256.

| Model | Desktop | Touch / lite |
| --- | ---: | ---: |
| Container stack | LOD1, 783,320 B | LOD2, 248,344 B |
| Floodlight mast | LOD0, 147,640 B | LOD2, 60,716 B |
| Cargo pallet | LOD0, 275,072 B | LOD2, 23,576 B |
| Total models | 1,206,032 B | 332,636 B |

The first encounter with the cargo yard additionally loads approximately 585 kB of raw Basis decoder files, emitted from the pinned Three.js installation by Vite. No asset or decoder request goes to tevy or any third-party origin at runtime. Current models require `EXT_meshopt_compression`, `KHR_mesh_quantization`, and `KHR_texture_basisu`.

- Integration: copy `tikk-port-cargo.ts` to the engine's `src/systems/tikk-port-cargo/index.ts`; copy these six GLBs into engine `public/tikk-assets/port-cargo/`.
- The models are lazy-loaded within 125 m of a port venue. Ground, water and road/sidewalk clearance checks precede model placement; solid objects receive simple static collision.
- `?cargo=off` or `?port=classic` disables the system, `?cargo=lite` forces the lighter set. The direct nested game path accepts these options.
- Test: serve repo root after a production build and run `node aventura-demo/tikk-port-cargo-smoke.mjs`. Set optional `TIKK_TEST_URL` or `TIKK_CHROMIUM` as needed.

Decoder notices: [Three.js MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE), [meshoptimizer MIT](https://github.com/zeux/meshoptimizer/blob/v1.1/LICENSE.md), [Basis Universal Apache-2.0](https://github.com/BinomialLLC/basis_universal/blob/master/LICENSE). The decoder files come from the pinned dependency, not directly from downloads of these upstream projects.

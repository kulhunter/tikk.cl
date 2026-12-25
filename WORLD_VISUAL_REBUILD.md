# DAN — Visual rebuild decision

Status: approved technical direction; implementation must be staged behind a feature flag.
Date: 2026-12-25.

## Why the current result fails

The current LEONIDA scene is built primarily from procedural primitive geometry. PBR maps, exposure and shadows cannot turn box-built buildings, primitive vehicles or segmented human figures into a convincing modern open-world game. Do not spend another milestone on shader-only polish while the source geometry remains visibly low-poly.

## Target

Keep the existing Three.js + Rapier gameplay and the persistent world simulation for now, but replace the visual content pipeline in layers. Do not rewrite the whole game engine before a representative district proves the new pipeline.

### Layer A — real-world terrain and city streaming

Evaluate NASA-AMMOS/3DTilesRendererJS (Apache-2.0) as the Three.js streaming layer. It supports 3D Tiles and LOD traversal and can coexist with Three.js scene objects. Use it for terrain, geospatial context and datasets with compatible licenses. It does not magically provide photorealistic buildings: OSM building footprints/heights are geometric context, not scanned façades.

Candidate source: https://github.com/NASA-AMMOS/3DTilesRendererJS

### Layer B — authored high-quality close-range assets

Create a high-quality playable district from licensed GLB assets: hero buildings with real façade geometry, window recesses, balconies, roofs, interiors and collision proxies; vehicles with separate wheels, glass, lights and interiors; dense vegetation and street furniture. Use a small number of high-quality hero assets rather than multiplying low-poly props.

Candidate dataset: https://huggingface.co/datasets/harpreetsahota/grand-theft-gpu-assets
Candidate game reference: https://github.com/harpreetsahota204/GT-GPU

The dataset provides a San Francisco OSM/USGS terrain slice, 2,168 mapped buildings, 105 Microsoft Rocketbox rigged humans and 326 motion clips. Asset folders have different licenses: Rocketbox models/motions MIT; Quaternius animations CC0; Meta MHR Apache-2.0; SF city data ODbL; vehicle assets include both CC0 and CC-BY. Import only after checking the exact file's folder LICENSE and ATTRIBUTION. Preserve all credits and ODbL attribution. The mapped city buildings are not photogrammetric scans and should not be advertised as photorealistic.

The GT-GPU game source is MIT, but its art/data retain their own licenses. Its visual style is cel-shaded, so do not copy its toon renderer or use its stylized look as the target. It can be studied for asset cataloguing, GLB loading, crowd streaming, animation retargeting and performance tests.

### Layer C — human characters

Stop using primitive six-piece humanoids. Use skinned GLB characters with varied body/face/clothing assets, four LOD tiers where available, animation clips, retargeting, and per-NPC identity mapping. Start with Rocketbox (MIT) bodies and compatible motion clips; validate rig compatibility before shipping. Keep simulation identity and world-server NPC IDs authoritative and independent of the render mesh.

### Layer D — vehicles

Replace primitive cars with licensed GLB vehicle models. Validate scale, wheel pivots, glass transparency, material assignments, collision proxies, suspension and damage hooks. Low-poly vehicle packs are temporary placeholders only; do not claim GTA VI-level fidelity from them.

### Layer E — rendering and budgets

Use PBR materials, a physically plausible environment, exposure/colour management, contact shadows and restrained post-processing only after the geometry is upgraded. Build LODs and spatial streaming before adding crowds or dense props. Profile draw calls, triangles, texture memory and frame time on a representative Mac/browser.

## Integration rules

1. Keep the current LEONIDA gameplay and Rapier physics alive until the new district passes a browser smoke test.
2. Build a separate visual district/renderer module and gate it with a query flag or feature flag. Never break the published world while experimenting.
3. Use a real scale/origin conversion layer between geospatial tiles and Rapier coordinates. Keep collision meshes simplified and separate from render meshes.
4. Bind every rendered NPC to the persistent NPC identity/state through stable IDs; visuals are not the authority for AI.
5. Do not load a remote map provider or photogrammetry service that violates its terms, requires an undisclosed API key, or blocks game use. No Google Photorealistic Tiles unless its current terms explicitly permit this non-Google game use.
6. Pin asset dataset revisions and record checksums, source, exact per-folder license and attribution in a generated asset manifest. Do not put multi-gigabyte model packs in Git history; fetch only required assets during a controlled build/deploy step or host them as versioned static assets.
7. Never claim photorealism based only on OSM extrusions, PBR maps, or low-poly packs.

## Acceptance gate before calling the next visual milestone successful

- One playable district visibly replaces the current primitive buildings, road dressing, vehicles and human crowd.
- Close-up screenshot shows façade depth, windows, varied silhouettes, physically plausible materials and non-primitive human anatomy.
- At least one human crowd actor uses a skinned rig and a locomotion clip; at least one vehicle uses a detailed GLB with working wheel pivots.
- LOD/streaming prevents the district from loading all high-detail assets at once.
- Browser smoke test confirms scene loads, player moves, collision works, and no asset/license fetch errors.
- Compare before/after screenshots from the same camera position. No shader-only change qualifies as the rebuild.

## Explicit non-goal

This is not a promise to recreate Rockstar's proprietary GTA VI assets or to reach its fidelity immediately. The goal is to stop producing a low-poly-looking scene and establish a scalable, legally reusable path toward a much more realistic open world.

# Third-party notices

## OpenStreetMap
Tikk Aventura uses geographic data from OpenStreetMap contributors under the Open Database License (ODbL) 1.0. Attribution is displayed by the map controls.
- https://www.openstreetmap.org/
- https://www.openstreetmap.org/copyright
- https://opendatacommons.org/licenses/odbl/1-0/

## OpenFreeMap, OpenMapTiles and MapLibre
The global basemap uses MapLibre GL JS with OpenFreeMap's public vector-tile service. OpenStreetMap-derived data attribution is displayed in the map controls.
- OpenFreeMap: https://openfreemap.org/
- Quick start: https://openfreemap.org/quick_start/
- MapLibre GL JS: https://github.com/maplibre/maplibre-gl-js

## Autonomous World
Tikk's NPC society layer is an independent JavaScript implementation informed by needs, memory compaction, routines and relationship concepts in https://github.com/gddickinson/autonomous_world.
- License: MIT
- Copyright: George D. Dickinson, 2026
- Tikk's world-server/src/npc-society.js is a new implementation; it does not vendor the original Python source files.

## Other projects reviewed
These projects were reviewed as architecture references. Their source code is not claimed as copied into Tikk:
- Latticefolk: https://github.com/ranzevor/Latticefolk (MIT)
- AI Town: https://github.com/a16z-infra/ai-town (MIT)
- Concordia: https://github.com/google-deepmind/concordia (Apache-2.0)

## Building-data limitation
OpenStreetMap building footprints and height attributes are geographic data, not photogrammetric meshes. Tikk extrudes available building polygons into 3D at close zoom; not every building has a measured height or a photorealistic interior.

## Latticefolk
The NPC perception/action boundary in Tikk is an independent JavaScript implementation informed by the architecture described by ranzevor/Latticefolk (MIT): NPCs perceive nearby world state, choose from legal bounded actions, and the deterministic simulation applies resource consequences. No Latticefolk source files or assets are vendored.
- https://github.com/ranzevor/Latticefolk
- License: MIT


## MakeHuman / CharacterCreator generated character assets
Tikk loads generated GLB character data from the pinned CharacterCreator revision `e41b9b4368fe923ea2d83e4e635b898ce233d815`: base animated body, T-shirt, jeans, shoes and short hair. The upstream author identifies these generated files as CC0-1.0 where all source assets are CC0. CharacterCreator's GPL-3.0-or-later generator code is not imported or executed by Tikk.
- Source: https://github.com/kblood/CharacterCreator
- Asset licence notes: https://github.com/kblood/CharacterCreator/blob/e41b9b4368fe923ea2d83e4e635b898ce233d815/LICENSE-NOTES.md
- MakeHuman core asset licence: CC0-1.0 — https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md

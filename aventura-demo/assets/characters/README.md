# Tikk Aventura — realistic character assets

Tikk's LEONIDA character runtime uses the following generated GLB assets from the MakeHuman-based CharacterCreator project:

- `base_body_anim.glb`: MakeHuman body, face parts, 53-bone rig and baked animation clips.
- `clothing_tshirt.glb`, `clothing_jeans.glb`, `clothing_shoes.glb`: CC0-derived garments.
- `hair_short02.glb`: MakeHuman CC0 hair asset.

**Asset licence:** CC0-1.0 for the generated files whose sources are CC0, as documented by the upstream author in `LICENSE-NOTES.md`. The CharacterCreator source code is GPL-3.0-or-later and is not imported, linked or executed by Tikk. Only the generated CC0 GLB data is loaded.

**Pinned upstream revision:** `e41b9b4368fe923ea2d83e4e635b898ce233d815`

**Source:** https://github.com/kblood/CharacterCreator

**Upstream licence notes:** https://github.com/kblood/CharacterCreator/blob/e41b9b4368fe923ea2d83e4e635b898ce233d815/LICENSE-NOTES.md

The CC0 GLB files are vendored in Tikk under `models/` as small binary chunks and reassembled locally by the browser loader. No runtime third-party asset host is required. The character system falls back to LEONIDA's procedural characters if a local model file is missing or invalid.

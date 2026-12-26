# Rocketbox crowd assets and runtime

This adapter reuses the rigged-avatar loading, animation-retargeting, shared texture-atlas and skinned-mesh LOD approach from [Grand Theft GPU](https://github.com/harpreetsahota204/GT-GPU), under the MIT License. The adapter replaces the original toon materials with Three.js physically based materials for DAN.

Runtime assets are downloaded during the build from the pinned [Grand Theft GPU asset dataset](https://huggingface.co/datasets/harpreetsahota/grand-theft-gpu-assets), revision `0710a1166a8f79f432afba62242cf22ea520d346`.

- Microsoft Rocketbox avatar models and Rocketbox motion clips: MIT, as identified in the dataset catalog.
- Quaternius Universal Animation Library: CC0.
- Grand Theft GPU avatar/retarget/atlas/decimation source: MIT.

Only 24 resident body models, the shared locomotion library and eight idle/talk/listen motions are fetched. The full dataset is not copied into this repository.

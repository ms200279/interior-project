# Furniture model credits

Models are distributed locally as GLB files. The viewer fits them to the apartment seating area, adjusts the orientation and selected upholstery materials, and places two instances of the lounge chair.

- [Sheen Wood Leather Sofa](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/SheenWoodLeatherSofa). Original asset by Fran Calvente (2021), [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Improvements by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  - `SheenWoodLeatherSofa.glb` shares identical vertices and uses 16-bit indices. Its triangle order, vertex attributes, materials and embedded textures are unchanged.
  - `sofa-preview.glb` is a clay preview derived from this model. It retains the original triangles, normals and transforms, shares identical vertices and omits textures, colors and UVs.
- [Glam Velvet Sofa](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/GlamVelvetSofa). Eric Chadwick, © 2021 Wayfair, LLC, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [Sheen Chair](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/SheenChair). Eric Chadwick, © 2020 Wayfair, LLC, [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

GLTFLoader and BufferGeometryUtils come from [Three.js r160](https://github.com/mrdoob/three.js/tree/r160/examples/jsm), with imports adapted to the embedded Three.js runtime. See ../three/LICENSE.

Bedroom, dining, kitchen and bathroom meshes are from the [Kenney Furniture Kit](https://kenney.nl/assets/furniture-kit), distributed under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The GLB files in kenney/ were obtained from the [RetroQUEST mirror](https://github.com/RetroDECK/RetroQUEST/tree/dfa19a5602a31f64bd890d15279a61f43b127328). The viewer fits them to the floor plan and adjusts their finishes.

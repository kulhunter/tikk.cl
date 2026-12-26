import { Color, IcosahedronGeometry, InstancedMesh, Mesh, Object3D, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3, type Texture, type TextureLoader } from 'three';
import { Config } from './core/Config';
import type { Game } from './core/Game';
import { GeometryBatch } from './gfx/GeometryBatch';

export async function loadStreetAlbedo(loader: TextureLoader, root: URL, anisotropy: number, kind: 'asphalt' | 'concrete'): Promise<Texture> {
  const map = await loader.loadAsync(new URL(kind + '-albedo.jpg', root).href);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = anisotropy;
  map.colorSpace = SRGBColorSpace;
  return map;
}

// Existing lane-paint UVs and façade atlases stay intact. A second coordinate
// expresses scaled ground relief in meters and is continuous across junctions.
export function applyStreetDetail(material: MeshStandardMaterial, kind: 'road' | 'concrete' | 'facade' | 'glass', albedo?: Texture): void {
  material.customProgramCacheKey = () => 'tikk-street-v1-' + kind;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 tikkStreetPosition;\nvarying vec3 tikkSurfaceNormal;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
      tikkStreetPosition = (modelMatrix * vec4(position, 1.0)).xyz;
      tikkSurfaceNormal = normal;
      ${albedo ? `#ifdef USE_NORMALMAP
      vNormalMapUv = tikkStreetPosition.xz * ${kind === 'road' ? '0.34' : '0.5'};
      #endif
      #ifdef USE_ROUGHNESSMAP
      vRoughnessMapUv = tikkStreetPosition.xz * ${kind === 'road' ? '0.34' : '0.5'};
      #endif` : ''}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 tikkStreetPosition;
      varying vec3 tikkSurfaceNormal;
      ${albedo ? 'uniform sampler2D tikkSurfaceAlbedo;' : ''}
      float tikkStreetHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * .1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x+p3.y)*p3.z);
      }`);
    if (albedo) shader.uniforms.tikkSurfaceAlbedo = { value: albedo };
    const detail = kind === 'road' ? `
      vec2 d = tikkStreetPosition.xz;
      vec3 stone = texture2D(tikkSurfaceAlbedo, d * .34).rgb;
      float aggregate = dot(stone, vec3(.2126,.7152,.0722));
      float grit = texture2D(tikkSurfaceAlbedo, d * 1.77 + .31).r;
      float gritFade = 1. - smoothstep(.08, .33, max(fwidth(d.x), fwidth(d.y)));
      aggregate = aggregate + (grit - aggregate) * gritFade * .54;
      vec2 wave = vec2(sin(d.x * .26 + sin(d.y * .35)), cos(d.y * .34 - d.x * .19));
      float repairMask = smoothstep(1.10, 1.55, wave.x + wave.y);
      vec3 originalPaint = diffuseColor.rgb;
      // Keep high-value paint and crossroad contrast; pit and age the lines.
      float paint = smoothstep(.125, .34, max(max(originalPaint.r, originalPaint.g), originalPaint.b));
      // Wider pavement repairs survive the foreshortened mobile camera.
      float wavering = d.x + sin(d.y * .42) * .05;
      float seal = (1. - smoothstep(.015, .038 + fwidth(wavering), abs(fract(wavering / 4.5 + .19) - .5) * 4.5))
                 * (1. - smoothstep(.10, .38, fwidth(wavering))) * smoothstep(.32, .72, wave.y);
      vec3 screed = clamp(aggregate * .23 + vec3(.034,.041,.050), 0., .36);
      diffuseColor.rgb = mix(screed * (1. - .19 * repairMask - .30 * seal),
        originalPaint * clamp(.60 + stone.r * 2.2 - .11 * repairMask, .52, .97), paint);
    ` : kind === 'concrete' ? `
      vec2 d = tikkStreetPosition.xz;
      vec3 stone = texture2D(tikkSurfaceAlbedo, d * .5).rgb;
      vec2 joints = abs(fract(d * .5) - .5);
      float width = max(max(fwidth(d.x), fwidth(d.y)) * .35, .005);
      float seam = (1. - smoothstep(.008, .008 + width, min(joints.x, joints.y)))
                   * (1. - smoothstep(.10, .45, width)) * smoothstep(.8, .97, tikkSurfaceNormal.y);
      diffuseColor.rgb *= (.55 + stone * .95) * (1. - seam * .29);
    ` : `
      float wall = 1. - smoothstep(.1, .75, abs(tikkSurfaceNormal.y));
      float x = abs(tikkSurfaceNormal.x) > .5 ? tikkStreetPosition.z : tikkStreetPosition.x;
      // Use absolute façade position in the hash to break the fixed 4x4 repeat.
      vec2 block = floor(vec2(x, tikkStreetPosition.y) / 3.2 - fract(vMapUv * 4.0) + .4);
      float bay = tikkStreetHash(block + abs(tikkSurfaceNormal.xz) * 301.);
      vec2 pane = fract(vMapUv * 4.0);
      float windowFade = 1. - smoothstep(.08, .27, max(fwidth(vMapUv.x), fwidth(vMapUv.y)));
      ${kind === 'glass' ? `
      float frame = smoothstep(.015, .045, abs(pane.x - .5));
      vec3 glass = mix(vec3(.57,.68,.74), vec3(1.28,1.15,.92), bay);
      float floors = mix(.65, 1.14, smoothstep(.08, .92, pane.y));
      diffuseColor.rgb *= mix(vec3(1.), glass * mix(.63, floors, frame), wall * windowFade);
      ` : `
      float paneMask = (1. - smoothstep(.16, .24, abs(pane.x - .5))) * (1. - smoothstep(.19, .29, abs(pane.y - .52)));
      float patina = sin(x * .46 + sin(x * .11)) * .09;
      float base = smoothstep(.0, 2.8, tikkStreetPosition.y);
      diffuseColor.rgb *= mix(1., (.79 + .21 * base) + patina + (bay - .5) * .52 * paneMask * windowFade, wall);
      `}
    `;
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + detail);
  };
  material.needsUpdate = true;
}

/** Tiny street hardware: same batch, one draw; flush to ground and non-blocking. */
export function addGateStreetHardware(game: Game): void {
  if (!game.systems.has('world')) return;
  const batch = new GeometryBatch();
  const surface = Config.world.roadSurfaceY + .003;
  for (const [x, z] of [[-201.5, -819], [-198, -772], [-202, -745]]) {
    const points = (r: number, i: number) => {
      const a = i * Math.PI / 8;
      return new Vector3(x + r * Math.cos(a), surface, z + r * Math.sin(a));
    };
    for (let i = 0; i < 16; i++) {
      batch.addQuadCorners([points(.42, i), points(.34, i), points(.34, i + 1), points(.42, i + 1)], 0x282827);
      batch.addQuadCorners([points(.34, i), points(.001, i), points(.001, i + 1), points(.34, i + 1)], 0x525356);
    }
    for (let i = -3; i <= 3; i++) {
      const dz = i * .068;
      const half = Math.sqrt(.28 ** 2 - dz ** 2);
      batch.addQuad(x - half, z + dz, x + half, z + dz + .027, surface + .001, 0x303138);
    }
  }
  for (const sign of [-1, 1]) {
    for (const [lo, hi] of [[-829, -814], [-784, -667]]) {
      const x = -200 + sign * 5.81;
      batch.addQuad(x - .12, lo, x + .12, hi, surface, 0x424950);
      for (let z = lo + 2; z < hi - 1; z += 15) {
        batch.addQuad(x - .13, z - .39, x + .13, z + .39, surface + .001, 0x262932);
        for (let i = -3; i <= 3; i++) {
          batch.addQuad(x - .10, z + i * .101, x + .10, z + i * .101 + .035, surface + .003, 0x56575a);
        }
      }
    }
  }
  // Three low-contrast approach strips lead into the existing zebra crossing.
  // Use inbound lanes only. This is paint; it does not add a stop rule or a bump.
  const graph = game.world.roadGraph;
  const start = Config.player.spawn;
  for (const crossing of graph.crosswalks) {
    const node = graph.nodes[crossing.nodeId];
    const edge = graph.edges[crossing.edgeId];
    if (!node.hasLight || edge.kind !== 'street' ||
        Math.hypot(node.position.x - start.x, node.position.z - start.z) > 38 ||
        Math.abs(crossing.a.y - graph.nodes[edge.a === node.id ? edge.b : edge.a].position.y) > .02) continue;
    const outward = edge.a === node.id ? 1 : -1;
    const dx = edge.direction.x * outward, dz = edge.direction.z * outward;
    const acrossX = edge.right.x * -outward, acrossZ = edge.right.z * -outward;
    const laneFar = edge.lanesPerDirection * Config.world.laneWidth - .38;
    const x = (crossing.a.x + crossing.b.x) / 2;
    const z = (crossing.a.z + crossing.b.z) / 2;
    for (const [distance, color] of [[3.5, 0xb1a894], [4.75, 0xa19987], [6, 0x908b7d]] as const) {
      const xa = x + dx * (distance - .10) + acrossX * .38;
      const za = z + dz * (distance - .10) + acrossZ * .38;
      const xb = x + dx * (distance + .10) + acrossX * laneFar;
      const zb = z + dz * (distance + .10) + acrossZ * laneFar;
      batch.addQuad(Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb),
        crossing.a.y + surface + .005, color);
    }
  }
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .86, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 });
  const hardware = new Mesh(batch.build(), material);
  hardware.name = 'tikk-gate-street-hardware';
  game.worldRoot.add(hardware);

  // A short avenue of salt-tolerant, wind-shaped trees on grass beyond the
  // existing four-meter footpaths. Seeded, three low-poly canopy lobes each.
  const sites = [
    [-212.8, -783], [-213.1, -762], [-211.8, -739], [-214.4, -712],
    [-187.2, -775], [-187.4, -748], [-186.8, -723], [-186.0, -696],
  ];
  const leafMaterial = new MeshStandardMaterial({ roughness: 1, color: 0xffffff });
  const canopy = new InstancedMesh(new IcosahedronGeometry(1, 1), leafMaterial, sites.length * 3);
  const trunks = new GeometryBatch();
  const twig = new Object3D();
  let instance = 0;
  for (const [index, [x, z]] of sites.entries()) {
    const ground = game.physics.groundHeightAt(x, z);
    if (ground === null || Math.abs(ground) > .3) continue;
    const y = ground;
    const h = 3.0 + (index % 3) * .56;
    trunks.addBox(x, y + h * .48, z, .24, h * .96, .24, 0x594c40, { rotationY: index * .59 });
    trunks.addBox(x + .31, y + h * .77, z - .1, .7, .16, .13, 0x625347, { rotationY: -.72 });
    game.physics.addStaticCuboid({ x, y: y + h * .48, z }, { x: .12, y: h * .48, z: .12 });
    for (let j = 0; j < 3; j++) {
      twig.position.set(x + (j - 1) * .76 + .29, y + h + (j === 1 ? .55 : -.13), z + (j === 0 ? -.46 : .49));
      twig.scale.set(1.38 + (j % 2) * .28, 1.27 + .14 * (index % 2), 1.2 + .17 * j);
      twig.rotation.set(.11 * index, .49 * index + .8 * j, -.31 + .16 * j);
      twig.updateMatrix();
      canopy.setMatrixAt(instance, twig.matrix);
      canopy.setColorAt(instance, new Color([0x405739, 0x62784a, 0x4c6744][(index + j) % 3]));
      instance++;
    }
  }
  if (instance) {
    canopy.name = 'tikk-gate-street-canopy';
    canopy.count = instance;
    canopy.instanceMatrix.needsUpdate = true;
    canopy.computeBoundingSphere();
    const trunkMesh = new Mesh(trunks.build(), material);
    trunkMesh.name = 'tikk-gate-street-trunks';
    game.worldRoot.add(canopy, trunkMesh);
  } else {
    canopy.geometry.dispose();
    leafMaterial.dispose();
  }
}

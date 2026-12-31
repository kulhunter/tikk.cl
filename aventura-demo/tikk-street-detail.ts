import { AdditiveBlending, CanvasTexture, Color, Matrix4, MeshBasicMaterial, PlaneGeometry, IcosahedronGeometry, InstancedMesh, Mesh, Object3D, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3, type Texture, type TextureLoader } from 'three';
import { Config } from './core/Config';
import type { Game } from './core/Game';
import type { TrafficLights, SignalState } from './systems/traffic/TrafficLights';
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
export function applyStreetDetail(material: MeshStandardMaterial, kind: 'road' | 'concrete' | 'facade' | 'glass', albedo?: Texture, wetness?: { value: number }): void {
  material.customProgramCacheKey = () => 'tikk-street-' + (kind === 'concrete' || wetness ? 'v2-' : 'v1-') + kind;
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
      ${wetness ? 'uniform float tikkWetness;' : ''}
      float tikkStreetHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * .1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x+p3.y)*p3.z);
      }`);
    if (albedo) shader.uniforms.tikkSurfaceAlbedo = { value: albedo };
    if (wetness) {
      shader.uniforms.tikkWetness = wetness;
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, min(.36, roughnessFactor), tikkRoadMoisture * .72);`);
    }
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
      ${wetness ? `
      // Fine darkening joins the existing puddles. Keep lane paint legible.
      float tikkRoadMoisture = 0.;
      if (tikkWetness > .001) {
        float nearView = 1. - smoothstep(34., 130., length(vViewPosition));
        tikkRoadMoisture = tikkWetness * nearView * (.61 + .39 * repairMask);
        diffuseColor.rgb *= mix(vec3(1.), vec3(.65,.72,.79), tikkRoadMoisture * (1. - .68 * paint));
      }` : ''}
    ` : kind === 'concrete' ? `
      vec2 d = tikkStreetPosition.xz;
      vec3 stone = texture2D(tikkSurfaceAlbedo, d * .5).rgb;
      vec2 joints = abs(fract(d * .5) - .5);
      float width = max(max(fwidth(d.x), fwidth(d.y)) * .35, .005);
      float seam = (1. - smoothstep(.008, .008 + width, min(joints.x, joints.y)))
                   * (1. - smoothstep(.10, .45, width)) * smoothstep(.8, .97, tikkSurfaceNormal.y);
      diffuseColor.rgb *= (.55 + stone * .95) * (1. - seam * .29);
      // TIKK_SLAB_WEATHER_BEGIN
      // Slightly different pours, with damp dirt retained just inside the joints.
      // Fade the entire treatment before individual slabs become subpixel.
      vec2 slab = floor(d * .5 + .5);
      float pixelSize = max(fwidth(d.x), fwidth(d.y));
      float visibleSlab = (1. - smoothstep(.10, .52, pixelSize))
                         * smoothstep(.80, .96, tikkSurfaceNormal.y);
      float tint = tikkStreetHash(slab);
      float face = sin(dot(d, vec2(3.17, -1.92))) * sin(dot(d, vec2(1.31, 4.61)));
      float jointDist = min(joints.x, joints.y) * 2.;
      float dirt = (1. - smoothstep(.021, .15 + pixelSize * .25, jointDist))
                 * (.42 + tint * .58) * (.81 + face * .19);
      vec3 pour = mix(vec3(.84,.85,.83), vec3(1.08,1.065,1.035), tint);
      diffuseColor.rgb *= mix(vec3(1.), pour * (1. - .23 * dirt), visibleSlab);
      // TIKK_SLAB_WEATHER_END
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

/** Small baked pools under the actual starter-street fixtures, not engine lights. */
function addGateLampPools(game: Game): void {
  const heads = game.worldRoot.getObjectByName('props:lampGlow') as InstancedMesh | undefined;
  if (!heads?.isInstancedMesh) return;
  heads.updateWorldMatrix(true, false);
  const matrix = new Matrix4(), position = new Vector3(), facing = new Vector3();
  const sites: { x: number; y: number; z: number; yaw: number; distance: number }[] = [];
  for (let i = 0; i < heads.count; i++) {
    heads.getMatrixAt(i, matrix);
    matrix.premultiply(heads.matrixWorld);
    position.setFromMatrixPosition(matrix);
    const distance = Math.hypot(position.x + 200, position.z + 822);
    if (distance > 118 || position.y < 6.6 || position.y > 7.4) continue;
    // The head’s local +X is the direction of the arm, toward the road.
    facing.setFromMatrixColumn(matrix, 0).normalize();
    const x = position.x + facing.x * 1.1, z = position.z + facing.z * 1.1;
    const y = game.physics.groundHeightAt(x, z, 1, 2);
    if (y === null || y < -.1 || y > .24) continue;
    const lane = game.world.roadGraph.nearestLanePoint({ x, y, z });
    if (!lane || Math.hypot(lane.point.x - x, lane.point.z - z) > 5.3) continue;
    sites.push({ x, y: Math.max(y, Config.world.roadSurfaceY) + .008, z, yaw: Math.atan2(-facing.z, facing.x), distance });
  }
  sites.sort((a, b) => a.distance - b.distance);
  if (!sites.length) return;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const halo = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
  halo.addColorStop(0, 'rgba(255,255,255,0.90)');
  halo.addColorStop(.24, 'rgba(255,255,255,0.69)');
  halo.addColorStop(.55, 'rgba(255,255,255,0.29)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 64, 64);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;

  const count = Math.min(6, sites.length);
  const material = new MeshBasicMaterial({
    color: 0xffca88, map, transparent: true, depthWrite: false,
    blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, opacity: 0,
  });
  const ground = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const pools = new InstancedMesh(ground, material, count);
  pools.name = 'tikk-gate-lamp-pools';
  const transform = new Object3D();
  transform.scale.set(9.4, 1, 8.2);
  for (let i = 0; i < count; i++) {
    const { x, y, z, yaw } = sites[i];
    transform.position.set(x, y, z);
    transform.rotation.y = yaw;
    transform.updateMatrix();
    pools.setMatrixAt(i, transform.matrix);
  }
  pools.instanceMatrix.needsUpdate = true;
  pools.computeBoundingSphere();
  pools.onBeforeRender = () => {
    const dusk = Math.max(0, Math.min(1, (game.world.night01 - .12) / .74));
    material.opacity = .26 * dusk * dusk * (3 - 2 * dusk);
  };
  game.worldRoot.add(pools);
}

/** Tiny street hardware: same batch, one draw; flush to ground and non-blocking. */
function addGatePedestrianSignals(game: Game): void {
  const graph = game.world.roadGraph;
  const node = graph.nodes.find(n => n.hasLight && n.position.x === -200 && n.position.z === -800);
  if (!node) return;
  const crossing = graph.crosswalks.find(c => c.nodeId === node.id && (() => {
    const edge = graph.edges[c.edgeId];
    return edge.kind === 'street' && graph.nodes[edge.a === node.id ? edge.b : edge.a].position.z > node.position.z;
  })());
  if (!crossing) return;

  const plate = (walk: boolean): CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const color = walk ? '#a7f6ba' : '#ffd18a';
    ctx.fillStyle = '#19252d'; ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#0b1518'; ctx.fillRect(4, 4, 120, 56);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.strokeRect(8, 8, 112, 48);
    ctx.fillStyle = color; ctx.font = 'bold 25px system-ui'; ctx.textAlign = 'center';
    ctx.textBaseline = 'middle'; ctx.fillText(walk ? 'CRUCE' : 'ESPERA', 64, 33);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  };
  const wait = plate(false), walk = plate(true);
  const mat = new MeshBasicMaterial({ map: wait, toneMapped: false });
  const heads = new InstancedMesh(new PlaneGeometry(.88, .44), mat, 2);
  heads.name = 'tikk-gate-pedestrian-signals';
  const posts = new GeometryBatch(), dummy = new Object3D();
  const midX = (crossing.a.x + crossing.b.x) / 2;
  const midZ = (crossing.a.z + crossing.b.z) / 2;
  for (const [i, end] of [crossing.a, crossing.b].entries()) {
    const footX = end.x + Math.sign(end.x - midX) * .65;
    const footZ = end.z + 1.35; // offset from the markings, not in the way of pedestrians
    const y = crossing.a.y + .16, yaw = Math.atan2(midX - footX, midZ - footZ);
    posts.addBox(footX, y + .82, footZ, .105, 1.64, .105, 0x414a4d);
    const faceOffset = .065;
    dummy.position.set(footX + Math.sin(yaw) * faceOffset, y + 1.66, footZ + Math.cos(yaw) * faceOffset);
    dummy.rotation.y = yaw;
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);
  }
  heads.instanceMatrix.needsUpdate = true;
  heads.computeBoundingSphere();
  const phase: SignalState = { green: null, yellow: false, timeToRed: Infinity };
  heads.onBeforeRender = () => {
    const system = game.traffic as { lights?: TrafficLights } | undefined;
    system?.lights?.stateFor(node.id, crossing.edgeId, phase);
    // WAIT through both clearance gaps and the yellow transition.
    // This display does not alter turns, routing or collision.
    const crossingOpen = phase.green === 'ew' && !phase.yellow;
    mat.map = crossingOpen ? walk : wait;
    heads.userData.crossingOpen = crossingOpen;
  };
  const poles = new Mesh(posts.build(), new MeshStandardMaterial({ vertexColors: true, roughness: .83 }));
  poles.name = 'tikk-gate-pedestrian-signal-posts';
  game.worldRoot.add(heads, poles);
}

export function addGateStreetHardware(game: Game): void {
  if (!game.systems.has('world')) return;
  const batch = new GeometryBatch();
  const surface = Config.world.roadSurfaceY + .003;
  // Service fixtures sit beyond the four-meter sidewalks, not in circulation.
  // Plinth, door seam, louvers and labels read as layered street hardware up close.
  for (const [x, z, street] of [[-211.65, -769, 1], [-188.35, -754, -1]]) {
    const y = game.physics.groundHeightAt(x, z);
    if (y === null || Math.abs(y) > .3) continue;
    batch.addBox(x, y + .055, z, .90, .11, 1.35, 0x77736c);
    batch.addBox(x, y + .68, z, .58, 1.18, 1.02, 0x7d8c88, { topColor: 0x9da8a0 });
    batch.addBox(x + street * .292, y + .66, z, .022, 1.00, .86, 0x435451);
    batch.addBox(x + street * .306, y + .66, z, .018, .95, .80, 0x81918c);
    batch.addBox(x + street * .318, y + .91, z - .19, .012, .13, .22, 0xd1b276);
    for (let i = 0; i < 4; i++) {
      batch.addBox(x + street * .317, y + .40 + i * .045, z + .17, .011, .019, .25, 0x3d4a48);
    }
    const binZ = z + 1.64;
    batch.addBox(x, y + .41, binZ, .54, .81, .56, 0x355b57);
    batch.addBox(x, y + .83, binZ, .62, .09, .64, 0x26393a);
    batch.addBox(x + street * .272, y + .67, binZ, .013, .12, .24, 0x142829);
    batch.addBox(x + street * .280, y + .46, binZ, .012, .10, .20, 0xb0baa5);
  }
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
  // Low-profile road-edge delineators stop well before the zebra crossing.
  // No collider: they help trace the drivable edge without affecting steering.
  for (const side of [-1, 1]) {
    const x = -200 + side * 5.38;
    for (const z of [-782, -773, -764, -755, -746, -737]) {
      batch.addBox(x, surface + .018, z, .22, .036, .30, 0x3f484b, { topColor: 0x7b8582 });
      batch.addBox(x, surface + .039, z, .13, .010, .22, 0xc4b88d, { topColor: 0xe9d8a9 });
    }
  }
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .86, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 });
  const hardware = new Mesh(batch.build(), material);
  hardware.name = 'tikk-gate-street-hardware';
  game.worldRoot.add(hardware);
  addGateLampPools(game);
  addGatePedestrianSignals(game);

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
    // Share one wind clock across the existing instanced crowns, keeping the
    // lower leaves still so branches stay visually connected to their trunks.
    if (canopy.boundingSphere) canopy.boundingSphere.radius += .35;
    const wind = { value: 0 };
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    leafMaterial.customProgramCacheKey = () => 'tikk-gate-canopy-wind-v1';
    leafMaterial.onBeforeCompile = shader => {
      shader.uniforms.tikkCanopyTime = wind;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float tikkCanopyTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float crown = smoothstep(-.65, .95, position.y);
            float phase = .12 * instanceMatrix[3].x + .19 * instanceMatrix[3].z;
            float breeze = .085 * (sin(tikkCanopyTime * 1.8 + phase) - sin(phase));
            transformed.x += breeze * crown;
            transformed.z += breeze * crown * .38;
          #endif`);
    };
    canopy.onBeforeRender = () => {
      wind.value = reducedMotion.matches || game.ui?.isModal ? 0 : game.time.elapsed;
    };
    const trunkMesh = new Mesh(trunks.build(), material);
    trunkMesh.name = 'tikk-gate-street-trunks';
    game.worldRoot.add(canopy, trunkMesh);
  } else {
    canopy.geometry.dispose();
    leafMaterial.dispose();
  }
}

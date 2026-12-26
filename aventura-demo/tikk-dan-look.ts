import {
  CatmullRomCurve3, Color, Float32BufferAttribute, Group, SphereGeometry,
  CanvasTexture, SRGBColorSpace, ClampToEdgeWrapping, RepeatWrapping,
  MathUtils, Mesh, MeshStandardMaterial, Shape, ShapeGeometry, TubeGeometry, Vector3,
} from 'three';
import { setPedPalette, type PedRig } from './gfx/PedBuilder';

export const DAN_PALETTE = {
  skin: 0xb98261, hair: 0x171319, shirt: 0x242931, pants: 0x191c22, shoes: 0x101116,
};

/** The same silhouette stays recognizable if the optional rig files fail. */
export function dressDanFallback(rig: PedRig): void {
  setPedPalette(rig, DAN_PALETTE);
  const glasses = makeGlasses();
  glasses.scale.setScalar(1.56);
  glasses.position.set(0, -2.39, -.074);
  rig.head.add(glasses);
  const beard = new Mesh(new SphereGeometry(1, 14, 10),
    new MeshStandardMaterial({ color: '#332825', roughness: .94 }));
  beard.scale.set(.099, .057, .059);
  beard.position.set(0, -.067, .069);
  rig.head.add(beard);
}

const fade = MathUtils.smoothstep;

type Garment = 'shirt' | 'trousers' | 'boots';

// Conservative inner mask in the pinned MakeHuman bind pose. Leave room at
// the neck, sleeves and waist so the outer garment remains the silhouette.
function coveredGarment(x: number, y: number, worn: Set<Garment>): Garment | null {
  const side = Math.abs(x);
  const torso = y > .921 && y < 1.345 && side < .103 + Math.max(0, y - 1.12) * .52;
  const shoulders = y >= 1.345 && y < 1.382 && side > .075 && side < .15;
  if (worn.has('shirt') && (torso || shoulders)) return 'shirt';
  if (worn.has('trousers') && y > .113 && y < .921 && side < .202) return 'trousers';
  if (worn.has('boots') && y <= .113 && side < .234) return 'boots';
  return null;
}

function garmentOf(name: string): Garment | null {
  if (name === 'cloth_tshirt') return 'shirt';
  if (name === 'cloth_jeans') return 'trousers';
  if (name === 'cloth_shoes') return 'boots';
  return null;
}

function fabricTexture(source: MeshStandardMaterial['map']): CanvasTexture | null {
  if (!source?.image) return null;
  const surface = document.createElement('canvas');
  surface.width = surface.height = 256;
  const ink = surface.getContext('2d', { willReadFrequently: true });
  if (!ink) return null;
  try {
    ink.drawImage(source.image as CanvasImageSource, 0, 0, 256, 256);
    const layer = ink.getImageData(0, 0, 256, 256);
    for (let i = 0; i < layer.data.length; i += 4) {
      const luma = layer.data[i] * .2126 + layer.data[i + 1] * .7152 + layer.data[i + 2] * .0722;
      const shade = Math.min(255, 160 + luma * .52);
      layer.data[i] = layer.data[i + 1] = layer.data[i + 2] = shade;
    }
    ink.putImageData(layer, 0, 0);
  } catch {
    return null;
  }
  const texture = new CanvasTexture(surface);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = source.flipY;
  texture.wrapS = source.wrapS === RepeatWrapping ? RepeatWrapping : ClampToEdgeWrapping;
  texture.wrapT = source.wrapT === RepeatWrapping ? RepeatWrapping : ClampToEdgeWrapping;
  texture.repeat.copy(source.repeat);
  texture.offset.copy(source.offset);
  texture.center.copy(source.center);
  texture.rotation = source.rotation;
  texture.anisotropy = 2;
  return texture;
}

/** Rest-pose design for Tikk's original lead, on the vendored MakeHuman rig. */
export function dressDan(root: Group): void {
  root.name = 'Dan';
  root.userData.characterId = 'dan';
  const worn = new Set<Garment>();
  root.traverse(object => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const garment = garmentOf(object.material.name.toLowerCase());
    if (garment) worn.add(garment);
  });
  root.traverse((object) => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const original = object.material;
    const name = original.name.toLowerCase();
    if (name === 'skin') {
      // Use the body surface itself for believable stubble: no shell or decal to clip.
      const geometry = object.geometry.clone();
      const vertices = geometry.getAttribute('position');
      const colors = new Float32Array(vertices.count * 3);
      const tint = new Color();
      const stubble = new Color('#62493f');
      const covered: (Garment | null)[] = [];
      const seam = new Color('#4b4641');
      for (let i = 0; i < vertices.count; i++) {
        const x = Math.abs(vertices.getX(i)), y = vertices.getY(i), z = vertices.getZ(i);
        const jaw = fade(y, 1.445, 1.465)
          * (1 - fade(y, 1.493 + x * 0.70, 1.503 + x * 0.70))
          * fade(z, 0.051, 0.091) * (1 - fade(x, 0.069, 0.083));
        const bareLips = (1 - fade(x, 0.019, 0.035)) * fade(y, 1.477, 1.481)
          * (1 - fade(y, 1.491, 1.495));
        const moustache = (1 - fade(x, 0.022, 0.031)) * fade(y, 1.492, 1.500)
          * (1 - fade(y, 1.510, 1.516)) * fade(z, 0.113, 0.135);
        tint.setRGB(1, 1, 1).lerp(stubble, Math.min(0.86, Math.max(jaw * (1 - bareLips), moustache)));
        const layer = coveredGarment(x, y, worn);
        covered[i] = layer;
        // Any triangles crossing an edge retain skin geometry, but blend into
        // the shadow inside the seam rather than exposing a bright patch.
        if (layer) tint.lerp(seam, .82);
        tint.toArray(colors, i * 3);
      }
      if (geometry.index && worn.size) {
        const index = geometry.index;
        const kept: number[] = [];
        for (let i = 0; i < index.count; i += 3) {
          const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
          if (covered[a] && covered[b] && covered[c]) continue;
          kept.push(a, b, c);
        }
        geometry.setIndex(kept);
        object.userData.tikkCoveredTriangles = (index.count - kept.length) / 3;
      }
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      object.geometry = geometry;
      object.material = original.clone();
      object.material.vertexColors = true;
    } else if (/^(cloth_|hair_)/.test(name)) {
      const material = original.clone();
      // Preserve fabric normals/roughness, but replace the blue/brown colourways.
      material.map = garmentOf(name) ? fabricTexture(original.map) : original.map;
      material.color.set(name.includes('hair') ? '#171319' : name.includes('shoes') ? '#1b1c20' : name.includes('jeans') ? '#34363d' : '#3b4149');
      if (name.includes('tshirt') || name.includes('jeans')) {
        const shirt = name.includes('tshirt');
        const geometry = object.geometry.clone();
        const points = geometry.getAttribute('position');
        const normals = geometry.getAttribute('normal');
        const margin = shirt ? .0035 : .003;
        const colors = new Float32Array(points.count * 3);
        for (let i = 0; i < points.count; i++) {
          const x = Math.abs(points.getX(i)), y = points.getY(i), z = points.getZ(i);
          const grain = 0.92 + 0.07 * Math.sin(y * 115 + z * 92);
          const opening = shirt ? (1 - fade(x, 0.020, 0.034)) * fade(z, 0.060, 0.095) : 0;
          const hem = shirt ? 1 - fade(y, 0.944, 0.969) : 0;
          const panel = shirt ? fade(y, 1.175, 1.190) * (1 - fade(y, 1.207, 1.230))
            * fade(x, 0.049, 0.067) * (1 - fade(x, 0.139, 0.17)) * fade(z, 0.070, 0.090) : 0;
          const value = grain * (1 - 0.45 * Math.max(opening, hem)) + panel * 0.17;
          colors.fill(value, i * 3, i * 3 + 3);
          if (normals) points.setXYZ(i, points.getX(i) + normals.getX(i) * margin,
            y + normals.getY(i) * margin, z + normals.getZ(i) * margin);
        }
        geometry.computeBoundingSphere();
        geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
        object.geometry = geometry;
        material.vertexColors = true;
      }
      object.material = material;
    }
  });

  const head = root.getObjectByName('head');
  if (!head) return;
  const eyewear = makeGlasses();
  eyewear.position.z = .014;
  root.add(eyewear);
  // Preserve the eyewear's bind-pose placement when moving it under the head.
  head.attach(eyewear);
}

function makeGlasses(): Group {
  const eyewear = new Group();
  eyewear.name = 'Dan — gafas';
  const silver = new MeshStandardMaterial({ color: '#c8b8b0', metalness: 0.63, roughness: 0.28 });
  const glass = new MeshStandardMaterial({ color: '#342d42', metalness: 0.34, roughness: 0.24 });
  const line = (points: number[][], radius: number, closed = false) => {
    const path = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), closed);
    eyewear.add(new Mesh(new TubeGeometry(path, closed ? 24 : 7, radius, 5, closed), silver));
  };
  for (const side of [-1, 1]) {
    const corners = [[.008, 1.568], [.052, 1.570], [.061, 1.565], [.057, 1.544],
      [.050, 1.538], [.020, 1.538], [.012, 1.543]].map(([x, y]) => [side * x, y]);
    const outline = new Shape();
    outline.moveTo(corners[0][0], corners[0][1]);
    for (const [x, y] of corners.slice(1)) outline.lineTo(x, y);
    outline.closePath();
    const lens = new Mesh(new ShapeGeometry(outline), glass);
    lens.position.z = .141;
    eyewear.add(lens);
    line(corners.map(([x, y]) => [x, y, .142]), .0015, true);
    line([[side * .061, 1.564, .142], [side * .067, 1.561, .110], [side * .070, 1.556, .047]], .00165);
  }
  line([[-.011, 1.559, .143], [0, 1.563, .150], [.011, 1.559, .143]], .0016);
  return eyewear;
}

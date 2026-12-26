import {
  CatmullRomCurve3, Color, Float32BufferAttribute, Group, SphereGeometry,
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

/** Rest-pose design for Tikk's original lead, on the vendored MakeHuman rig. */
export function dressDan(root: Group): void {
  root.name = 'Dan';
  root.userData.characterId = 'dan';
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
        tint.toArray(colors, i * 3);
      }
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      object.geometry = geometry;
      object.material = original.clone();
      object.material.vertexColors = true;
    } else if (/^(cloth_|hair_)/.test(name)) {
      const material = original.clone();
      // Preserve fabric normals/roughness, but replace the blue/brown colourways.
      material.map = null;
      material.color.set(name.includes('hair') ? '#171319' : name.includes('shoes') ? '#16171b' : '#28303a');
      if (name.includes('tshirt') || name.includes('jeans')) {
        const shirt = name.includes('tshirt');
        const geometry = object.geometry.clone();
        const points = geometry.getAttribute('position');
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
        }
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

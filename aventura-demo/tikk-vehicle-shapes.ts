import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

type Point = readonly [number, number, number];

function geometry(name: string, points: readonly Point[], indices: number[], colours?: number[]): BufferGeometry {
  const mesh = new BufferGeometry();
  mesh.name = name;
  mesh.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
  if (colours) mesh.setAttribute('color', new Float32BufferAttribute(colours, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  mesh.computeBoundingSphere();
  return mesh;
}

/** Indexed cross-section loft around the local Z axis. All parts stay within the original unit dimensions. */
function loft(name: string, sections: readonly (readonly Point[])[]): BufferGeometry {
  const n = sections[0].length;
  const points = sections.flat();
  const indices: number[] = [];
  for (let j = 0; j + 1 < sections.length; j++) {
    const a = j * n;
    for (let k = 0; k < n; k++) {
      const next = (k + 1) % n;
      indices.push(a + k, a + next, a + n + next, a + k, a + n + next, a + n + k);
    }
  }
  for (const end of [0, sections.length - 1]) {
    const ring = sections[end];
    const centre = points.length;
    const y = ring.reduce((sum, p) => sum + p[1], 0) / n;
    points.push([0, y, ring[0][2]]);
    for (let k = 0; k < n; k++) {
      const a = end * n + k;
      const b = end * n + (k + 1) % n;
      indices.push(centre, end === 0 ? b : a, end === 0 ? a : b);
    }
  }
  return geometry(name, points, indices);
}

/** Shoulder, sills, rear quarters and cut-back ends of an original unbranded traffic shell. */
export function vehicleShell(): BufferGeometry {
  const stations = [-.50, -.47, -.425, -.385, -.35, -.31, -.265, -.225, -.19, 0, .19, .225, .265, .31, .35, .385, .425, .47, .50];
  return loft('tikk:sculpted-shell', stations.map((z) => {
    const q = Math.abs(z);
    const width = q > .38 ? 1 - .20 * (q - .38) / .12 : 1;
    const end = q > .39 ? (q - .39) / .11 : 0;
    const arch = (q - .31) / .103;
    const cut = Math.abs(arch) < 1 ? .64 * Math.sqrt(1 - arch * arch) : 0;
    const rocker = -.5 + .14 * end;
    const p = (x: number, y: number): Point => [x * width, y, z];
    return [
      p(-.33, rocker), p(.33, rocker), p(.485, rocker + cut),
      p(.50, .22 - .08 * end), p(.458, .37 - .085 * end), p(.365, .50 - .18 * end),
      p(-.365, .50 - .18 * end), p(-.458, .37 - .085 * end), p(-.50, .22 - .08 * end),
      p(-.485, rocker + cut),
    ];
  }));
}

/** Tapered glass under a retained roof, with distinct front and rear windscreen rake. */
export function vehicleGlass(): BufferGeometry {
  const glass = loft('tikk:raked-glass', ([
    [-.50, .79, -.36], [-.435, .98, -.15], [-.218, 1, .48],
    [-.061, 1, .482], [-.043, 1, .484], [-.014, 1, .486], [.006, 1, .488],
    [.195, 1, .49], [.410, .96, -.06], [.50, .81, -.36],
  ] as const).map(([z,width,top]) => [
    [-.47 * width, -.5,z], [.47 * width,-.5,z], [.5 * width,-.37,z],
    [.383 * width,top - .055,z], [.31 * width,top,z], [-.31 * width,top,z],
    [-.383 * width,top - .055,z], [-.5 * width,-.37,z],
  ]));
  const pos = glass.attributes.position;
  const tint = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const pillar = z > -.047 && z < -.010;
    const seal = pos.getY(i) < -.43 && Math.abs(pos.getX(i)) > .30;
    const shade = pillar ? .14 : seal ? .58 : 1;
    tint.fill(shade, i * 3, i * 3 + 3);
  }
  // B-pillar and lower seal are baked in the shared cabin batch, not extra objects.
  glass.setAttribute('color', new Float32BufferAttribute(tint, 3));
  return glass;
}

/** Subtle crown above the glass instead of a long horizontal slab. */
export function vehicleRoof(): BufferGeometry {
  return loft('tikk:crowned-roof', ([
    [-.5,.83,.17], [-.36,.97,.40], [.20,1,.5], [.43,.92,.35], [.50,.79,.11],
  ] as const).map(([z,w,top]) => [
    [-.42*w,-.5,z], [.42*w,-.5,z], [.49*w,-.21,z], [.43*w,top-.11,z],
    [.32*w,top,z], [-.32*w,top,z], [-.43*w,top-.11,z], [-.49*w,-.21,z],
  ]));
}

/** One indexed tire/rim surface; its vertex palette preserves the single wheel draw batch. */
export function vehicleWheel(): BufferGeometry {
  const profile = [
    [-.448, .035, 0x414957], [-.478, .112, 0x9299a2], [-.404, .20, 0x3b424b],
    [-.477, .304, 0xb8bbc0], [-.479, .349, 0x212124], [-.405, .463, 0x252529],
    [-.295, .50, 0x15161a], [.295, .50, 0x15161a], [.405, .463, 0x252529],
    [.479, .349, 0x212124], [.477, .304, 0xb8bbc0], [.404, .20, 0x3b424b],
    [.478, .112, 0x9299a2], [.448, .035, 0x414957],
  ] as const;
  const steps = 16;
  const points: Point[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const col = new Color();
  for (const [j, [x, r, paint]] of profile.entries()) {
    for (let i = 0; i < steps; i++) {
      const t = i * Math.PI * 2 / steps;
      points.push([x, r*Math.cos(t), r*Math.sin(t)]);
      const shade = (j === 2 || j === 11) && i % 4 <= 1 ? 0x9aa0a9 : paint;
      col.setHex(shade);
      colors.push(col.r,col.g,col.b);
      if (j < profile.length - 1) {
        const a = j * steps + i;
        const b = j * steps + (i + 1) % steps;
        indices.push(a,b,b+steps,a,b+steps,a+steps);
      }
    }
  }
  for (const [i, [x]] of [profile[0], profile[profile.length - 1]].entries()) {
    const c = points.length;
    const first = i === 0 ? 0 : (profile.length - 1) * steps;
    points.push([x,0,0]);
    col.setHex(0x515b67);
    colors.push(col.r, col.g, col.b);
    for (let j = 0; j < steps; j++) {
      const a = first + j, b = first + (j + 1) % steps;
      indices.push(c,i === 0 ? b : a,i === 0 ? a : b);
    }
  }
  return geometry('tikk:profiled-rim', points, indices, colors);
}

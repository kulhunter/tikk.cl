import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), 'leonida-engine');
const edits = [
  {
    path: 'src/gfx/PedBuilder.ts',
    replacements: [
      [
        "import { BoxGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry } from 'three';",
        "import { Color, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry } from 'three';\nimport { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';",
      ],
      [
        `  const arm = new BoxGeometry(d.arm.w, d.arm.h, d.arm.d);
  arm.translate(0, -d.arm.h / 2, 0);
  const leg = new BoxGeometry(d.leg.w, d.leg.h, d.leg.d);
  leg.translate(0, -d.leg.h / 2, 0);
  sharedGeometries = {
    head: new BoxGeometry(d.head.w, d.head.h, d.head.d),
    torso: new BoxGeometry(d.torso.w, d.torso.h, d.torso.d),
    arm,
    leg,
  };`,
        `  const arm = new RoundedBoxGeometry(d.arm.w, d.arm.h, d.arm.d, 5, 0.045);
  arm.translate(0, -d.arm.h / 2, 0);
  const leg = new RoundedBoxGeometry(d.leg.w, d.leg.h, d.leg.d, 5, 0.06);
  leg.translate(0, -d.leg.h / 2, 0);
  const head = new SphereGeometry(1, 20, 16);
  head.scale(d.head.w / 2, d.head.h / 2, d.head.d / 2);
  sharedGeometries = {
    head,
    torso: new RoundedBoxGeometry(d.torso.w, d.torso.h, d.torso.d, 6, 0.085),
    arm,
    leg,
  };`,
      ],
      [
        "new BoxGeometry(d.head.w + 0.02, 0.08, d.head.d + 0.02)",
        "new RoundedBoxGeometry(d.head.w + 0.02, 0.08, d.head.d + 0.02, 4, 0.025)",
      ],
      [
        "new BoxGeometry(d.arm.w + 0.02, d.arm.h * 0.45, d.arm.d + 0.02)",
        "new RoundedBoxGeometry(d.arm.w + 0.02, d.arm.h * 0.45, d.arm.d + 0.02, 4, 0.035)",
      ],
      [
        "new BoxGeometry(d.arm.w, d.arm.h * 0.55, d.arm.d)",
        "new RoundedBoxGeometry(d.arm.w, d.arm.h * 0.55, d.arm.d, 4, 0.03)",
      ],
      [
        "new BoxGeometry(d.leg.w + 0.02, 0.1, d.leg.d + 0.1)",
        "new RoundedBoxGeometry(d.leg.w + 0.02, 0.1, d.leg.d + 0.1, 4, 0.035)",
      ],
    ],
  },
  {
    path: 'src/systems/peds/PedRenderer.ts',
    replacements: [
      [
        "import { BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, type BufferGeometry, type Group } from 'three';",
        "import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, type BufferGeometry, type Group } from 'three';\nimport { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';",
      ],
      [
        "new BoxGeometry(PED_HAIR.w, PED_HAIR.h, PED_HAIR.d)",
        "new RoundedBoxGeometry(PED_HAIR.w, PED_HAIR.h, PED_HAIR.d, 4, 0.025)",
      ],
      [
        "    computePedPartMatrices(ped.pose, ped.heading, ped.position, this.matrices, ped.ragdolled ? ped.bodyQuat : undefined);",
        "    if ((ped as Ped & { tikkSkinned?: boolean }).tikkSkinned) {\n      for (let i = 0; i < PED_PART_COUNT; i++) this.meshes[i].setMatrixAt(slot, ZERO_MATRIX);\n      return;\n    }\n    computePedPartMatrices(ped.pose, ped.heading, ped.position, this.matrices, ped.ragdolled ? ped.bodyQuat : undefined);",
      ],
    ],
  },
  {
    path: 'src/gfx/CarBuilder.ts',
    replacements: [
      [
        "  BoxGeometry,\n  CylinderGeometry,",
        "  CylinderGeometry,",
      ],
      [
        "} from 'three';",
        "} from 'three';\nimport { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';",
      ],
      [
        "const box = new BoxGeometry(1, 1, 1);",
        "const box = new RoundedBoxGeometry(1, 1, 1, 5, 0.09);",
      ],
    ],
  },
];

copyFileSync(join(dirname(fileURLToPath(import.meta.url)), 'tikk-realistic-characters.ts'), join(root, 'src/tikk-realistic-characters.ts'));\nconsole.log('[tikk-visual] copied realistic character runtime');\n\nfor (const edit of edits) {
  const path = join(root, edit.path);
  let content = readFileSync(path, 'utf8');
  for (const [before, after] of edit.replacements) {
    if (!content.includes(before)) {
      if (content.includes(after)) continue;
      throw new Error(`LEONIDA patch drift in ${edit.path}: expected source fragment not found.`);
    }
    content = content.replace(before, after);
  }
  writeFileSync(path, content);
  console.log(`[tikk-visual] patched ${edit.path}`);
}

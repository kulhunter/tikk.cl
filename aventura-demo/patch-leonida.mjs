import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'leonida-engine');
const edits = [
  {
    path: 'src/ui/TitleScreen.ts',
    replacements: [
      ["this.el.append(el('div', 'title-logo', 'Leonida'), el('div', 'title-sub', 'Vice City, Leonida'));",
       "this.el.append(el('div', 'title-logo', 'DAN'), el('div', 'title-sub', 'VERSIÓN GTA VI · MUNDO ABIERTO'));"],
      ["'Non-commercial fan project'", "'Proyecto independiente · No afiliado a Rockstar Games'"],
    ],
  },
  {
    path: 'src/ui/PauseMenu.ts',
    replacements: [
      ["left.append(el('h1', 'menu-heading', 'Leonida'), el('div', 'menu-subheading', 'Paused'));",
       "left.append(el('h1', 'menu-heading', 'DAN'), el('div', 'menu-subheading', 'VERSIÓN GTA VI'));"],
    ],
  },
  {
    path: 'src/gfx/PedBuilder.ts',
    replacements: [
      [
        "import { BoxGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry } from 'three';",
        "import { Color, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry } from 'three';\nimport { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';",
      ],
      [
        "  const arm = new BoxGeometry(d.arm.w, d.arm.h, d.arm.d);\n  arm.translate(0, -d.arm.h / 2, 0);\n  const leg = new BoxGeometry(d.leg.w, d.leg.h, d.leg.d);\n  leg.translate(0, -d.leg.h / 2, 0);\n  sharedGeometries = {\n    head: new BoxGeometry(d.head.w, d.head.h, d.head.d),\n    torso: new BoxGeometry(d.torso.w, d.torso.h, d.torso.d),\n    arm,\n    leg,\n  };",
        "  const arm = new RoundedBoxGeometry(d.arm.w, d.arm.h, d.arm.d, 5, 0.045);\n  arm.translate(0, -d.arm.h / 2, 0);\n  const leg = new RoundedBoxGeometry(d.leg.w, d.leg.h, d.leg.d, 5, 0.06);\n  leg.translate(0, -d.leg.h / 2, 0);\n  const head = new SphereGeometry(1, 20, 16);\n  head.scale(d.head.w / 2, d.head.h / 2, d.head.d / 2);\n  sharedGeometries = {\n    head,\n    torso: new RoundedBoxGeometry(d.torso.w, d.torso.h, d.torso.d, 6, 0.085),\n    arm,\n    leg,\n  };",
      ],
      ["new BoxGeometry(d.head.w + 0.02, 0.08, d.head.d + 0.02)", "new RoundedBoxGeometry(d.head.w + 0.02, 0.08, d.head.d + 0.02, 4, 0.025)"],
      ["new BoxGeometry(d.arm.w + 0.02, d.arm.h * 0.45, d.arm.d + 0.02)", "new RoundedBoxGeometry(d.arm.w + 0.02, d.arm.h * 0.45, d.arm.d + 0.02, 4, 0.035)"],
      ["new BoxGeometry(d.arm.w, d.arm.h * 0.55, d.arm.d)", "new RoundedBoxGeometry(d.arm.w, d.arm.h * 0.55, d.arm.d, 4, 0.03)"],
      ["new BoxGeometry(d.leg.w + 0.02, 0.1, d.leg.d + 0.1)", "new RoundedBoxGeometry(d.leg.w + 0.02, 0.1, d.leg.d + 0.1, 4, 0.035)"],
    ],
  },
  {
    path: 'src/systems/peds/PedRenderer.ts',
    replacements: [
      [
        "import { BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, type BufferGeometry, type Group } from 'three';",
        "import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, type BufferGeometry, type Group } from 'three';\nimport { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';",
      ],
      ["new BoxGeometry(PED_HAIR.w, PED_HAIR.h, PED_HAIR.d)", "new RoundedBoxGeometry(PED_HAIR.w, PED_HAIR.h, PED_HAIR.d, 4, 0.025)"],
      [
        "    computePedPartMatrices(ped.pose, ped.heading, ped.position, this.matrices, ped.ragdolled ? ped.bodyQuat : undefined);",
        "    if ((ped as Ped & { tikkSkinned?: boolean }).tikkSkinned) {\n      for (let i = 0; i < PED_PART_COUNT; i++) this.meshes[i].setMatrixAt(slot, ZERO_MATRIX);\n      return;\n    }\n    computePedPartMatrices(ped.pose, ped.heading, ped.position, this.matrices, ped.ragdolled ? ped.bodyQuat : undefined);",
      ],
    ],
  },
  {
    path: 'src/systems/vehicles/config.ts',
    replacements: [
      ["    cap: 250,", "    cap: 120,"],
    ],
  },
  {
    path: 'src/gfx/CarBuilder.ts',
    replacements: [
      ["  BoxGeometry,\n  CylinderGeometry,", "  CylinderGeometry,"],
      ["} from 'three';", "} from 'three';\nimport { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';"],
      ["const box = new BoxGeometry(1, 1, 1);", "const box = new RoundedBoxGeometry(1, 1, 1, 5, 0.09);"],
    ],
  },
  {
    path: 'scripts/smoke.mjs',
    replacements: [
      [
        "    await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 90000 });",
        "    await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 90000 });\n    if (args.realistic) {\n      await page.waitForFunction(() => window.__TIKK_REALISTIC_CHARACTERS_READY__ !== 'loading', null, { timeout: 120000 });\n      const ready = await page.evaluate(() => window.__TIKK_REALISTIC_CHARACTERS_READY__ === true);\n      if (!ready) throw new Error('MakeHuman CC0 character assets did not load');\n      line('[smoke] MakeHuman CC0 character assets ready');\n      await page.waitForFunction(() => window.__TIKK_ROCKETBOX_READY__ !== 'loading', null, { timeout: 180000 });\n      const rocketboxReady = await page.evaluate(() => window.__TIKK_ROCKETBOX_READY__ === true);\n      if (!rocketboxReady) throw new Error('Rocketbox crowd avatars and animation rigs did not initialize');\n      line('[smoke] Rocketbox rigged crowd avatars and LOD ready');\n      await page.waitForFunction(() => window.__TIKK_PBR_READY__ !== 'loading', null, { timeout: 60000 });\n      const pbrReady = await page.evaluate(() => window.__TIKK_PBR_READY__ === true);\n      if (!pbrReady) throw new Error('Bundled CC0 PBR textures/HDRI did not load');\n      line('[smoke] Bundled CC0 PBR textures and HDRI ready');\n    }",
      ],
    ],
  },
];

const modelSource = join(here, 'assets/characters/models');
const modelTarget = join(root, 'public/tikk-assets');
mkdirSync(modelTarget, { recursive: true });
for (const file of readdirSync(modelSource)) {
  if (file.endsWith('.part00') || /\.part\d+$/.test(file)) {
    copyFileSync(join(modelSource, file), join(modelTarget, file));
  }
}
console.log('[tikk-visual] copied self-hosted MakeHuman CC0 model chunks');

copyFileSync(join(here, 'tikk-realistic-characters.ts'), join(root, 'src/tikk-realistic-characters.ts'));
console.log('[tikk-visual] copied realistic character runtime');
copyFileSync(join(here, 'tikk-world-state.ts'), join(root, 'src/tikk-world-state.ts'));
console.log('[tikk-world] copied autonomous world state bridge');
copyFileSync(join(here, 'tikk-rocketbox-characters.ts'), join(root, 'src/tikk-rocketbox-characters.ts'));
mkdirSync(join(root, 'src/rocketbox'), { recursive: true });
cpSync(join(here, 'rocketbox'), join(root, 'src/rocketbox'), { recursive: true });
console.log('[tikk-visual] copied MIT Rocketbox rigged crowd runtime');
copyFileSync(join(here, 'tikk-cinematic-visuals.ts'), join(root, 'src/tikk-cinematic-visuals.ts'));
console.log('[tikk-visual] copied CC0 cinematic PBR runtime');

const mainPath = join(root, 'src/main.ts');
let mainSource = readFileSync(mainPath, 'utf8');
if (!mainSource.includes('void installTikkCinematicVisuals(game)')) {
  const patched = mainSource.replace('  await game.start();', '  await game.start();\n  void installTikkCinematicVisuals(game);');
  if (patched === mainSource) throw new Error('LEONIDA main.ts cinematic hook not found');
  mainSource = patched;
}
if (!mainSource.includes("import { installTikkRealisticCharacters }")) {
  mainSource = mainSource.replace(
    "import { Game } from './core/Game';",
    "import { Game } from './core/Game';\nimport { installTikkRealisticCharacters } from './tikk-realistic-characters';\nimport { installTikkWorldState } from './tikk-world-state';\nimport { installTikkRocketboxCharacters } from './tikk-rocketbox-characters';",
  );
}
if (!mainSource.includes("import { installTikkCinematicVisuals }")) {
  mainSource = mainSource.replace(
    "import { Game } from './core/Game';",
    "import { Game } from './core/Game';\nimport { installTikkCinematicVisuals } from './tikk-cinematic-visuals';",
  );
}
if (!mainSource.includes('void installTikkRealisticCharacters(game)')) {
  const patched = mainSource.replace('  await game.start();', '  await game.start();\n  void installTikkRealisticCharacters(game);');
  if (patched === mainSource) throw new Error('LEONIDA main.ts start hook not found');
  mainSource = patched;
}

if (!mainSource.includes('void installTikkWorldState(game)')) {
  const patched = mainSource.replace('  await game.start();', '  await game.start();\n  void installTikkWorldState(game);');
  if (patched === mainSource) throw new Error('LEONIDA main.ts world-state hook not found');
  mainSource = patched;
}
if (!mainSource.includes('void installTikkRocketboxCharacters(game)')) {
  const patched = mainSource.replace('  await game.start();', '  await game.start();\n  void installTikkRocketboxCharacters(game);');
  if (patched === mainSource) throw new Error('LEONIDA main.ts Rocketbox hook not found');
  mainSource = patched;
}
if (!mainSource.includes("import { installTikkRealisticCharacters }") || !mainSource.includes('void installTikkRealisticCharacters(game)')) {
  throw new Error('Tikk realistic character runtime was not connected to LEONIDA boot');
}
if (!mainSource.includes("import { installTikkWorldState }") || !mainSource.includes('void installTikkWorldState(game)')) {
  throw new Error('Tikk autonomous world state was not connected to LEONIDA boot');
}
if (!mainSource.includes("import { installTikkRocketboxCharacters }") || !mainSource.includes('void installTikkRocketboxCharacters(game)')) {
  throw new Error('Tikk Rocketbox crowd runtime was not connected to LEONIDA boot');
}
writeFileSync(mainPath, mainSource);
console.log('[tikk-visual] patched src/main.ts');

for (const edit of edits) {
  const path = join(root, edit.path);
  let content = readFileSync(path, 'utf8');
  for (const [before, after] of edit.replacements) {
    if (!content.includes(before)) {
      if (content.includes(after)) continue;
      throw new Error('LEONIDA patch drift in ' + edit.path + ': expected source fragment not found.');
    }
    content = content.replace(before, after);
  }
  writeFileSync(path, content);
  console.log('[tikk-visual] patched ' + edit.path);
}

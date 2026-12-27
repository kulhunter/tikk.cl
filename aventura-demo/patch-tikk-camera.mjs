import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = join(dirname(fileURLToPath(import.meta.url)), 'leonida-engine');
const files = {
  'src/systems/camera/index.ts': [
    ['  private shakeStrength = 0;',
      "  private readonly reduceMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');\n  private shakeStrength = 0;"],
    ['  shake(strength: number, seconds: number): void {', '  shake(strength: number, seconds: number): void {\n    if (this.reduceMotion?.matches) return;'],
    ['    this.fovKickAmount += delta;', '    if (this.reduceMotion?.matches) return;\n    this.fovKickAmount += delta;'],
    ['    // Decay kicks and shake.', `    // Respect live system changes without altering steering, view modes or normal FOV.
    if (this.reduceMotion?.matches) {
      this.shakeDuration = 0;
      this.shakeStrength = 0;
      this.shakeOffset.set(0, 0, 0);
      this.fovKickAmount = 0;
    }
    // Decay kicks and shake.`],
    ["export type CameraMode = 'thirdPerson' | 'aim' | 'vehicle' | 'cinematic' | 'map';",
      "export type CameraMode = 'thirdPerson' | 'firstPerson' | 'aim' | 'vehicle' | 'cinematic' | 'map';"],
    ["  private prevMode: CameraMode = 'thirdPerson';",
      "  private prevMode: CameraMode = 'thirdPerson';\n  onFootView: 'thirdPerson' | 'firstPerson' = 'thirdPerson';"],
    ["    if (target.kind === 'vehicle' && this.mode !== 'cinematic' && this.mode !== 'map') this.mode = 'vehicle';",
      "    if (target.kind === 'vehicle' && this.mode !== 'cinematic' && this.mode !== 'map') this.setMode('vehicle');"],
    ["    if (target.kind === 'onFoot' && this.mode === 'vehicle') this.mode = 'thirdPerson';",
      "    if (target.kind === 'onFoot' && this.mode === 'vehicle') {\n      this.setMode(this.onFootView);\n      this.snap();\n    }"],
    ['    this.mode = mode;\n  }',
      "    this.mode = mode;\n    if (mode === 'thirdPerson' || mode === 'vehicle') this.pitch = MathUtils.clamp(this.pitch, C.pitchMin, C.pitchMax);\n  }"],
    ['        this.pitch = MathUtils.clamp(this.pitch + dy * C.mouseSensitivity, C.pitchMin, C.pitchMax);',
      "        const eye = this.mode === 'firstPerson';\n        this.pitch = MathUtils.clamp(this.pitch + dy * C.mouseSensitivity, eye ? -1.46 : C.pitchMin, eye ? 1.46 : C.pitchMax);"],
    ['  /** Returns to the mode that was active before the last cinematic/map switch. */',
      `  togglePerspective(): boolean {
    if (this.game.input.isBlocked || this.game.ui?.isModal || this.target?.kind !== 'onFoot' ||
      this.mode === 'cinematic' || this.mode === 'map' || this.mode === 'vehicle') return false;
    this.onFootView = this.mode === 'firstPerson' ? 'thirdPerson' : 'firstPerson';
    if (this.onFootView === 'thirdPerson') this.currentDistance = C.thirdPerson.distance;
    this.setMode(this.onFootView);
    this.snap();
    this.game.ui?.notify(this.onFootView === 'firstPerson' ? 'Vista en primera persona' : 'Vista en tercera persona');
    return true;
  }

  /** Returns to the mode that was active before the last cinematic/map switch. */`],
    ['    const input = this.game.input;\n    if (this.mode',
      "    const input = this.game.input;\n    if (input.wasPressed('KeyV')) this.togglePerspective();\n    if (this.mode"],
    ["      case 'aim': {",
      `      case 'firstPerson':
        this.computeFirstPerson();
        targetFov = input.aim && !input.isBlocked ? 55 : 69;
        stiffness = 1e6;
        break;
      case 'aim': {`],
    ['      const kLook = 1 - Math.exp(-C.thirdPerson.lookStiffness * dt);',
      "      const kLook = this.mode === 'firstPerson' ? 1 : 1 - Math.exp(-C.thirdPerson.lookStiffness * dt);"],
    ['      const targetYaw = Math.atan2(-this.velDir.x, -this.velDir.z);',
      `      const driven = this.game.vehicles?.playerVehicle;
      // When backing up, do not orbit 180° to follow the travel vector.
      // Keep the usual manual-look timeout and the chassis-facing chase view.
      const targetYaw = driven && driven.state.forwardSpeed < -.35
        ? driven.heading + Math.PI
        : Math.atan2(-this.velDir.x, -this.velDir.z);`],
    ['  private computeThirdPerson(distance:',
      `  private computeFirstPerson(): void {
    const t = this.target;
    if (!t) return;
    const cos = Math.cos(this.pitch);
    this.dir.set(-Math.sin(this.yaw) * cos, -Math.sin(this.pitch), -Math.cos(this.yaw) * cos);
    // Match Dan's eye height without moving the collision capsule or aim origin.
    this.desiredPos.set(t.position.x, t.position.y + 1.62, t.position.z);
    this.desiredLook.copy(this.desiredPos).addScaledVector(this.dir, 14);
  }

  private computeThirdPerson(distance:`],
  ],
  'src/systems/ui/index.ts': [
    ["      cam.setMode(mounted ? 'vehicle' : 'thirdPerson');", "      cam.setMode(mounted ? 'vehicle' : cam.onFootView);"],
  ],
  'src/ui/TitleScreen.ts': [
    ["key('M'), 'Map  ', key('Esc')", "key('M'), 'Map  ', key('V'), 'View  ', key('Esc')"],
  ],
  'src/core/Game.ts': [
    ['    this.renderer.render(this.scene, this.viewCamera);',
      `    // Render-only visibility: never mutate the simulated player's state or an NPC.
    const eyes = this.systems.has('camera') && this.camera.mode === 'firstPerson' && this.systems.has('player');
    if (eyes) {
      const fallback = this.player.entity.object3d;
      const dan = this.actorsRoot.children.find((actor) => actor.userData.characterId === 'dan');
      const fallbackVisible = fallback.visible;
      const danVisible = dan?.visible;
      fallback.visible = false;
      if (dan) dan.visible = false;
      try {
        this.renderer.render(this.scene, this.viewCamera);
      } finally {
        fallback.visible = fallbackVisible;
        if (dan && danVisible !== undefined) dan.visible = danVisible;
      }
    } else this.renderer.render(this.scene, this.viewCamera);`],
  ],
  'src/systems/tikk-touch/index.ts': [
    ["    this.button(this.actions, 'Interactuar', () => this.action('KeyE'));",
      `    if (this.game.systems.has('camera')) this.button(this.actions, 'Cambiar vista', () => {
      this.setActions(false);
      this.game.camera.togglePerspective();
    });
    this.button(this.actions, 'Interactuar', () => this.action('KeyE'));`],
  ],
};

for (const [path, replacements] of Object.entries(files)) {
  const abs = join(engine, path);
  let contents = readFileSync(abs, 'utf8');
  for (const [anchor, replacement] of replacements) {
    if (contents.includes(replacement)) continue;
    if (!contents.includes(anchor)) throw new Error(`Camera integration anchor missing in ${path}: ${anchor}`);
    contents = contents.replace(anchor, replacement);
  }
  writeFileSync(abs, contents);
}

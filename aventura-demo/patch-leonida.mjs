import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, 'leonida-engine');
const edits = [
  {
    path: 'src/main.ts',
    replacements: [
      ["  console.error('[boot]', err);", "  (window as unknown as { __TIKK_BOOT_FAILED__?: boolean }).__TIKK_BOOT_FAILED__ = true;\n  console.error('[boot]', err);"],
    ],
  },
  {
    path: 'src/core/Game.ts',
    replacements: [
      ["    const modules: SystemModule[] = [];\n    for (const [path, load] of Object.entries(loaders)) {\n      const id = path.split('/').slice(-2, -1)[0];\n      if (wanted && !wanted.has(id)) continue;\n      try {\n        const mod = await load();\n        if (!mod.default || mod.default.id !== id) {\n          console.error(`[system:${id}] index.ts must default-export a SystemModule with id '${id}'`);\n          continue;\n        }\n        modules.push(mod.default);\n      } catch (err) {\n        console.error(`[system:${id}] failed to load module`, err);\n      }\n    }",
       "    const discovered = await Promise.all(Object.entries(loaders).map(async ([path, load]): Promise<SystemModule | undefined> => {\n      const id = path.split('/').slice(-2, -1)[0];\n      if (wanted && !wanted.has(id)) return;\n      try {\n        const mod = await load();\n        if (!mod.default || mod.default.id !== id) {\n          console.error(`[system:${id}] index.ts must default-export a SystemModule with id '${id}'`);\n          return;\n        }\n        return mod.default;\n      } catch (err) {\n        console.error(`[system:${id}] failed to load module`, err);\n        return;\n      }\n    }));\n    const modules = discovered.filter((module): module is SystemModule => module !== undefined);"],
      ["import { Debug } from '../debug/Debug';", "import { Debug } from '../debug/Debug';\nimport { getTikkQuality, type TikkQuality } from '../tikk-performance';"],
      ["  readonly perf = new Perf();", "  readonly perf = new Perf();\n  readonly quality: TikkQuality;"],
      ["    this.params = new URLSearchParams(window.location.search);", "    this.params = new URLSearchParams(window.location.search);\n    this.quality = getTikkQuality(this.params);"],
      ["antialias: true, powerPreference:", "antialias: this.quality.antialias, powerPreference:"],
      ["Math.min(window.devicePixelRatio, Config.render.maxPixelRatio)", "Math.min(window.devicePixelRatio || 1, Config.render.maxPixelRatio, this.quality.maxDpr)"],
      ["this.renderer.shadowMap.enabled = Config.render.shadows;", "this.renderer.shadowMap.enabled = Config.render.shadows && this.quality.shadows;"],
      ["  private running = false;", "  private tikkRenderEconomy = false;\n  private running = false;"],
      ["  private onResize(): void {", `  setTikkRenderEconomy(enabled: boolean): void {
    if (this.tikkRenderEconomy === enabled) return;
    this.tikkRenderEconomy = enabled;
    this.onResize();
  }

  private onResize(): void {`],
      ["    const w = window.innerWidth;\n    const h = window.innerHeight;\n    this.renderer.setSize(w, h, false);", `    const w = window.innerWidth;
    const h = window.innerHeight;
    const natural = Math.min(window.devicePixelRatio || 1, Config.render.maxPixelRatio, this.quality.maxDpr);
    const ratio = this.tikkRenderEconomy ? Math.round(natural * 720) / 1000 : natural;
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);`],
    ],
  },
  {
    path: 'src/systems/traffic/index.ts',
    replacements: [
      ["  playerOnFoot(): V3 | null {", "  gateZebraOccupied(nodeId: number, edgeId: number): boolean { return gatePedestrianRoadOccupied(this.game, nodeId, edgeId); }\n\n  playerOnFoot(): V3 | null {"],
      ["import type { Game } from '../../core/Game';", "import type { Game } from '../../core/Game';\nimport { gatePedestrianRoadOccupied } from '../../tikk-gate-crossing';"],
    ],
  },
  {
    path: 'src/systems/traffic/TrafficDriver.ts',
    replacements: [
      ["import { Vector3 } from 'three';", "import { Vector3 } from 'three';\nimport { Config } from '../../core/Config';"],
      ["  playerOnFoot(): V3 | null;", "  playerOnFoot(): V3 | null;\n  gateZebraOccupied?(nodeId: number, edgeId: number): boolean;"],
      ["    if (node.hasLight && !this.committed && t < 1) {", `    const gateCrossing = node.hasLight && this.edge.kind === 'street' && this.edge.sidewalks.length > 0 &&
      Math.abs(node.position.x - Config.player.spawn.x) < 1 &&
      Math.abs(node.position.z - Config.player.spawn.z) < 38;
    // Lane endpoints are at the junction; the zebra is on the approach.
    // Stop the front of the car before the outer edge of the painted stripes.
    const stopOffset = gateCrossing
      ? Config.world.sidewalkWidth / 2 + 1.3 + v.length / 2 + .65
      : D.stopLineOffset;
    const signalDistance = gateCrossing ? distToEnd - stopOffset : distToEnd;
    const occupiedZebra = gateCrossing && !this.committed && t < 1 &&
      signalDistance > -.35 && signalDistance < 42 && this.ctx.gateZebraOccupied?.(node.id, this.edge.id);
    if (node.hasLight && !this.committed && t < 1) {`],
      ["const yellowStop = signal.yellow && distToEnd >", "const yellowStop = signal.yellow && signalDistance >"],
      ["if (red || yellowStop) {", "if (red || yellowStop || occupiedZebra) {"],
      ["if (distToEnd < D.commitDistance && speed > D.commitSpeed)", "if (!occupiedZebra && signalDistance < (gateCrossing ? -.35 : D.commitDistance) && speed > D.commitSpeed)"],
      ["const gap = distToEnd - D.stopLineOffset;", "const gap = distToEnd - stopOffset;"],
      ["    c.handbrake = false;", `    // The legacy NPC pedal can engage reverse around zero speed. Hold still
    // here without reversing or changing the player's brake/reverse controls.
    c.handbrake = gateCrossing && this.stoppedForLight && speed < .65;
    if (c.handbrake) c.brake = 0;`],
    ],
  },
  {
    path: 'src/systems/audio/index.ts',
    replacements: [
      ["const V = AudioConfig.voices;", "const V = AudioConfig.voices;\nconst PAUSE_BUSES: readonly AudioBus[] = ['engine', 'ambient'];"],
      ["  private graphFailed = false;", "  private graphFailed = false;\n  private gameplayPaused = false;\n  private onCachedPage = false;\n  private readonly refreshVisibility = (): void => this.syncMasterVisibility();\n  private readonly onPageHide = (): void => { this.onCachedPage = true; this.syncMasterVisibility(); };\n  private readonly onPageShow = (): void => { this.onCachedPage = false; this.syncMasterVisibility(); };"],
      ["    this.cues.attach();", "    this.offs.push(\n      this.game.events.on('ui:paused', () => this.setGameplayPaused(true)),\n      this.game.events.on('ui:resumed', () => this.setGameplayPaused(false)),\n    );\n    document.addEventListener('visibilitychange', this.refreshVisibility);\n    window.addEventListener('pagehide', this.onPageHide);\n    window.addEventListener('pageshow', this.onPageShow);\n    this.cues.attach();"],
      ["    for (const off of this.offs) off();", "    document.removeEventListener('visibilitychange', this.refreshVisibility);\n    window.removeEventListener('pagehide', this.onPageHide);\n    window.removeEventListener('pageshow', this.onPageShow);\n    for (const off of this.offs) off();"],
      ["    this.graph?.setBusVolume(bus, v);", "    this.graph?.setBusVolume(bus, this.effectiveVolume(bus));"],
      ["  private ensureGraph(): AudioGraph | null {", "  private get audioHidden(): boolean { return document.hidden || this.onCachedPage; }\n\n  private syncMasterVisibility(): void {\n    if (!this.graph) return;\n    const gain = this.graph.master.gain, now = this.graph.now;\n    gain.cancelScheduledValues(now);\n    if (this.audioHidden) gain.setValueAtTime(0, now);\n    else this.graph.setBusVolume('master', this.busVolumes.master);\n  }\n\n  private effectiveVolume(bus: AudioBus): number {\n    if (bus === 'master' && this.audioHidden) return 0;\n    return this.gameplayPaused && PAUSE_BUSES.includes(bus) ? 0 : this.busVolumes[bus];\n  }\n\n  private setGameplayPaused(paused: boolean): void {\n    if (this.gameplayPaused === paused) return;\n    this.gameplayPaused = paused;\n    for (const bus of PAUSE_BUSES) this.graph?.setBusVolume(bus, this.effectiveVolume(bus));\n  }\n\n  private ensureGraph(): AudioGraph | null {"],
      ["    this.graph = AudioGraph.tryCreate(this.busVolumes);", "    const volumes = { ...this.busVolumes, master: this.effectiveVolume('master'), engine: this.effectiveVolume('engine'), ambient: this.effectiveVolume('ambient') };\n    this.graph = AudioGraph.tryCreate(volumes);"],
      ["    this.ambient.update(dt);", "    // DAN starts without a continuous synthetic sound bed.\n    if (this.game.params.get('ambient') === 'on') this.ambient.update(dt);"],
    ],
  },
  {
    path: 'src/systems/vehicles/handling.ts',
    replacements: [
      ["  yawRate: number;", "  yawRate: number;\n  reverseDwell?: number;"],
      ["  let vf = s.vf;", "  let vf = s.vf;\n  // A continuing pedal from forward braking needs a short neutral dwell.\n  // A fresh reverse request from rest remains immediate.\n  if (!playerDriven || c.brake <= 0 || c.throttle > 0) s.reverseDwell = 0;\n  else if (grounded && vf > 0) s.reverseDwell = .20;\n  else if (grounded) s.reverseDwell = Math.max(0, (s.reverseDwell ?? 0) - dt);"],
      ["    if (c.throttle > 0 && vf > -H.brakeToReverseSpeed) {", "    if (playerDriven && c.throttle > 0 && c.brake > 0) {\n      vf = approachZero(vf, Math.max(c.throttle, c.brake) * a.brake * dt);\n    } else if (playerDriven && c.throttle > 0 && vf < 0) {\n      // W while rolling backward brakes immediately; the next step can drive forward.\n      vf = approachZero(vf, c.throttle * a.brake * dt);\n    } else if (c.throttle > 0 && (playerDriven || vf > -H.brakeToReverseSpeed)) {"],
      ["    if (c.brake > 0) {\n      if (vf > H.brakeToReverseSpeed) {", "    if (c.brake > 0 && (!playerDriven || c.throttle <= 0)) {\n      if (vf > (playerDriven ? 0 : H.brakeToReverseSpeed)) {"],
      ["grounded: boolean): void {", "grounded: boolean, playerDriven = false): void {"],
      ["        const ratio = Math.min(1, speed / a.reverseSpeed);", "        if (playerDriven && (s.reverseDwell ?? 0) > 0) {\n          vf = approachZero(vf, c.brake * a.brake * dt);\n        } else {\n          const ratio = Math.min(1, speed / a.reverseSpeed);"],

      ["        vf = Math.max(-a.reverseSpeed, vf - c.brake * a.engineAccel * 0.6 * (1 - ratio) * dt);", "          const reverseDrive = playerDriven ? 1.35 : 0.6;\n          vf = Math.max(-a.reverseSpeed, vf - c.brake * a.engineAccel * reverseDrive * (1 - ratio) * dt);\n          // Overcome rigid-body static friction on takeoff, without making reverse faster at speed.\n          if (playerDriven && speed < 0.2) vf = Math.min(vf, -0.3 * c.brake);\n        }"],
    ],
  },
  {
    path: 'src/entities/Vehicle.ts',
    replacements: [
      ["stepHandling(this.hs, this.archetype, c, dt, this.state.grounded);", "stepHandling(this.hs, this.archetype, c, dt, this.state.grounded, this.playerDriven);"],
    ],
  },
  {
    path: 'src/core/peers.ts',
    replacements: [
      ["  exitCurrent(): void;", "  exitCurrent(): void;\n  requestExit(): void;"],
      ["  readonly playerVehicle: IVehicle | null;", "  readonly playerVehicle: IVehicle | null;\n  readonly entryPending: boolean;\n  togglePlayerLights(): void;\n  honkPlayerVehicle(): void;"],
      ["    show(lines: DialogueLine[]): Promise<void>;", "    readonly atOwnPace?: boolean;\n    show(lines: DialogueLine[]): Promise<void>;"],
      ["  readonly isPaused: boolean;", "  setTouchMapOpen?(open: boolean): void;\n  cancelTouchMapDrag?(): void;\n  pinchTouchMap?(x: number, y: number, factor: number): void;\n  recenterMap?(): void;\n  centerMapAt?(position: { x: number; z: number }): void;\n  readonly isPaused: boolean;"],
    ],
  },
  {
    path: 'src/systems/vehicles/PlayerControl.ts',
    replacements: [
      ["import { VehicleConfig } from './config';", "import { VehicleConfig } from './config';\nimport { safeVehicleExit, VEHICLE_EXIT_OBSTRUCTED } from './SafeVehicleExit';\nimport { hasVehicleEntryAccess, hasVehicleEntryFooting } from './VehicleEntryAccess';"],
      ["    return g.player.isAlive && g.state.interior === null && !g.input.isBlocked;", "    return g.player.isAlive && g.state.interior === null && !g.input.isBlocked && hasVehicleEntryFooting(g.player.velocity.y);"],
      ["    if (!v.isAlive || !player.isAlive || far || !v.canEnter(player.entity)) {", "    if (!v.isAlive || !player.isAlive || far || !v.canEnter(player.entity) || !hasVehicleEntryFooting(player.velocity.y)) {"],
      ["    if (p.timer > 0) return;\n    this.pending = null;\n    this.completeEnter(v, p.carjack);", "    if (p.timer > 0) return;\n    this.pending = null;\n    if (hasVehicleEntryAccess(this.game.physics, player.position, v)) this.completeEnter(v, p.carjack);"],
      ["      if (!blocked && input.wasPressed('KeyF')) this.exitCurrent();", "      if (c.throttle || c.brake) this.setPrompt(null);\n      if (!blocked && input.wasPressed('KeyF')) this.exitCurrent(true);"],
      ["    this.setPrompt(`${carjack ? 'Steal' : 'Enter'} ${target.archetype.name}`);", "    this.setPrompt(`${carjack ? 'Tomar' : 'Subir a'} ${target.archetype.name}`);"],
      ["      if (!blocked && input.wasPressed('KeyL')) v.lightsOverride = !v.state.lightsOn;", "      if (!blocked && input.wasPressed('KeyL')) this.toggleLights();"],
      ["    if (this.vehicle) return this.vehicle;\n    if (!this.canInteract || this.game.player.isMounted) return null;", "    if (this.vehicle) return this.vehicle;\n    if (!this.canInteract || this.game.player.isMounted) return null;\n    // A second tap must not reset the door timer, replay audio or pick a new target.\n    if (this.pending) return this.pending.vehicle;"],
      ["  enterNearest(): Vehicle | null {", "  get entryPending(): boolean { return this.pending !== null; }\n\n  enterNearest(): Vehicle | null {"],
      ["      c.steer = blocked ? 0 : (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0);", "      c.steer = blocked ? 0 : input.touchVehicleSteer ?? ((input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0));"],
      ["  exitCurrent(): void {", "  exitCurrent(requireClear = false): void {"],
      ["  private honk(v: Vehicle): void {", "  toggleLights(): void {\n    const v = this.vehicle;\n    const g = this.game;\n    if (!v || !v.isAlive || v.state.wrecked || !v.playerDriven || g.input.isBlocked ||\n        !g.systems.has('player') || !g.player.isAlive || !g.player.isMounted) return;\n    v.lightsOverride = !v.state.lightsOn;\n  }\n\n  honkPlayerVehicle(): void {\n    const v = this.vehicle;\n    const g = this.game;\n    if (v?.isAlive && !v.state.wrecked && v.playerDriven && !g.input.isBlocked &&\n        g.systems.has('player') && g.player.isAlive && g.player.isMounted) this.honk(v);\n  }\n\n  private honk(v: Vehicle): void {"],
      ["    const door = v.seatDoorPosition(0, this.door);\n    v.exit(g.player.entity);", "    const door = v.seatDoorPosition(0, this.door);\n    const clearExit = requireClear ? safeVehicleExit(g, v, door) : null;\n    if (requireClear && !clearExit) {\n      this.setPrompt(VEHICLE_EXIT_OBSTRUCTED);\n      return;\n    }\n    this.setPrompt(null);\n    v.exit(g.player.entity);\n    // On a validated slow exit, park instead of letting the last car creep away.\n    v.controls.brake = requireClear && speed <= 1.05 ? 1 : 0;"],
      ["    g.player.dismount(door);", "    g.player.dismount(clearExit?.position ?? door);\n    if (clearExit?.oppositeSide) g.ui?.notify('Bajaste por la puerta del otro lado.');"],
    ],
  },
  {
    path: 'src/systems/vehicles/VehicleAudio.ts',
    replacements: [
      ["    const audio = this.game.audio;", "    const audio = this.game.audio;\n    const player = this.game.systems.has('player') ? this.game.player.entity : null;"],
      ["      const engine = this.sync('engine', v, running && d2 < RANGE2.engine);", "      // Keep the car Dan drives, not a stack of synthesized traffic engines.\n      const playerDriving = player !== null && v.driverEntity === player;\n      const engine = this.sync('engine', v, running && playerDriving && d2 < RANGE2.engine);"],
    ],
  },
  {
    path: 'src/systems/vehicles/ParkedSpawner.ts',
    replacements: [
      ["  rng.shuffle(order);\n\n  const placedX", "  rng.shuffle(order);\n\n  // Reserve one of the existing, legal curb spots near the starting street.\n  // Keeps the global cap and avoids forcing a car into a live lane.\n  const start = game.systems.has('player') ? game.player.position : null;\n  let firstSpot = -1;\n  let firstDistance2 = 64 * 64;\n  if (start && game.params.get('campaign') !== 'classic') {\n    for (let i = 0; i < spots.length; i++) {\n      const spot = spots[i];\n      if (spot.kind !== 'curb' || world.isInWater(spot.position)) continue;\n      const dx = spot.position.x - start.x, dz = spot.position.z - start.z;\n      const distance2 = dx * dx + dz * dz;\n      if (distance2 >= 14 * 14 && distance2 < firstDistance2) {\n        firstDistance2 = distance2;\n        firstSpot = i;\n      }\n    }\n    if (firstSpot >= 0) {\n      order.splice(order.indexOf(firstSpot), 1);\n      order.unshift(firstSpot);\n    }\n  }\n\n  const placedX"],
      ["    if (!rng.chance(spot.kind === 'curb' ? P.curbChance : P.lotChance)) continue;", "    const allowed = rng.chance(spot.kind === 'curb' ? P.curbChance : P.lotChance);\n    if (order[k] !== firstSpot && !allowed) continue;"],
      ["    const id = pickArchetypeFor(game, p, rng, false);\n    vehicles.spawn(id, { x: p.x, y: p.y + 0.02, z: p.z }, spot.heading, { color: pickColor(id, rng), parked: true });",
       "    const starter = order[k] === firstSpot;\n    const id = starter ? 'sedan' : pickArchetypeFor(game, p, rng, false);\n    vehicles.spawn(id, { x: p.x, y: p.y + 0.02, z: p.z }, spot.heading, { color: starter ? 0x3b7270 : pickColor(id, rng), parked: true });"],
    ],
  },
  {
    path: 'src/core/Input.ts',
    replacements: [
      ["  private readonly scripted = new Map<string, number>();", "  touchVehicleSteer: number | null = null;\n  private readonly scripted = new Map<string, number>();"],
      ["    if (this.pointerLocked) return;", "    if (this.pointerLocked || typeof this.canvas.requestPointerLock !== 'function' || document.documentElement.classList.contains('tikk-touch-mode')) return;"],
    ],
  },
  {
    path: 'src/systems/ui/index.ts',
    replacements: [
      ["    if (this.dialogueBox.active && input.wasPressed('Space')) this.dialogueBox.advance();", "    // Before the usual Space advance, let players leave untimed conversations.\n    if (!input.isBlocked && this.dialogueBox.atOwnPace && input.wasPressed('KeyX')) {\n      this.dialogueBox.hide();\n      return;\n    }\n    if (this.dialogueBox.active && input.wasPressed('Space')) this.dialogueBox.advance();"],
      ["      get active(): boolean {\n        return self.dialogueBox?.active ?? false;", "      get atOwnPace(): boolean { return self.dialogueBox?.atOwnPace ?? false; },\n      get active(): boolean {\n        return self.dialogueBox?.active ?? false;"],
      ["  pause(): void {", "  setTouchMapOpen(open: boolean): void {\n    if (!open) { this.fullMap?.close(); return; }\n    if (!this.isModal && !this.game.input.isBlocked && !this.dialogue.active) this.openMap();\n  }\n\n  cancelTouchMapDrag(): void { this.fullMap?.cancelTouchDrag(); }\n  pinchTouchMap(x: number, y: number, factor: number): void { this.fullMap?.pinchTouch(x, y, factor); }\n\n  recenterMap(): void { this.fullMap?.centerOnPlayer(); }\n  centerMapAt(position: { x: number; z: number }): void { this.fullMap?.centerAt(position); }\n\n  pause(): void {"],
      ["    if (this.game.input.pointerLocked || this.isModal) return;", "    if (this.game.input.pointerLocked || this.isModal || document.documentElement.classList.contains('tikk-touch-mode')) return;"],
    ],
  },
  {
    path: 'src/systems/navigation/index.ts',
    replacements: [
      ["    if (dx * dx + dz * dz < N.arriveDistance * N.arriveDistance) {", `    if (dx * dx + dz * dz < N.arriveDistance * N.arriveDistance && this.reachedWaypointLevel(p.y)) {`],
      ["  // --- Internals ---", `  private reachedWaypointLevel(playerY: number): boolean {
    const point = this.waypointPos;
    if (Math.abs(playerY - point.y) <= 2.5) return true;
    // Physical targets know their floor, unlike freehand map pins (whose Y is a
    // placeholder). Match only exact known coordinates without expanding save data.
    for (const blip of this.blipMap.values()) {
      if (blip === this.waypointBlip) continue;
      const target = blip.position;
      if (point.x === target.x && point.y === target.y && point.z === target.z) return false;
    }
    return true;
  }

  // --- Internals ---`],
      ["  private distanceAlong = 0;", "  private distanceAlong = 0;\n  private tikkPlanX = 0;\n  private tikkPlanZ = 0;"],
      ["    const from = this.game.player.position;\n    const target = this.waypointPos;", `    const from = this.game.player.position;
    this.tikkPlanX = from.x;
    this.tikkPlanZ = from.z;
    const target = this.waypointPos;`],
      ["    this.measureRoute(from);", "    this.measureRoute(from, false);"],
      ["  private measureRoute(p: V3): void {\n    const route = this.game.state.route;\n    if (route.length === 0) {\n      this.replan();", `  private measureRoute(p: V3, allowReplan = true): void {
    const route = this.game.state.route;
    // A fresh route can still begin far from someone standing in a field or on a beach.
    // Never immediately plan the same route again, or every half-second while stationary.
    const movedX = p.x - this.tikkPlanX, movedZ = p.z - this.tikkPlanZ;
    const mayReplan = allowReplan && movedX * movedX + movedZ * movedZ >= 10 * 10;
    if (route.length === 0) {
      if (mayReplan) this.replan();
      else this.distanceAlong = Math.hypot(this.waypointPos.x - p.x, this.waypointPos.z - p.z);`],
      ["    if (bestD > N.strayDistance * N.strayDistance) {", "    if (mayReplan && bestD > N.strayDistance * N.strayDistance) {"],
    ],
  },
  {
    path: 'src/systems/peds/brains/CivilianBrain.ts',
    replacements: [
      ["import { SidewalkNav } from './SidewalkNav';", "import { SidewalkNav } from './SidewalkNav';\nimport { waitForGatePedestrianSignal } from '../../../tikk-gate-crossing';"],
      ["    if (this.nav.reached(ped.position)) this.nav.advance(graph, ctx.rng, null);\n    ped.moveToward(this.nav.target, this.type.walkSpeed);",
       "    if (this.nav.reached(ped.position)) this.nav.advance(graph, ctx.rng, null);\n    if (waitForGatePedestrianSignal(ctx.game, ped.position, this.nav.target)) {\n      ped.stop();\n      return;\n    }\n    ped.moveToward(this.nav.target, this.type.walkSpeed);"],
    ],
  },
  {
    path: 'src/world/Water.ts',
    replacements: [
      ["UniformsUtils, Vector3 }", "UniformsUtils, Vector3, Vector4 }"],
      ["  private readonly materials: ShaderMaterial[];", `  private readonly materials: ShaderMaterial[];
  private readonly tikkReduceWaterMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  private tikkPreviousWaterTime: number | null = null;
  private tikkWaterPhase = 0;`],
      ["  uniform float uOpacity;", `  uniform float uOpacity;
  #ifdef TIKK_SHORE
  uniform vec4 uMainShore;
  uniform vec4 uIslandShore;
  uniform float uShoreStrength;
  uniform float uNight;
  float tikkShoreDistance2(vec2 p, vec4 bounds) {
    vec2 d = max(vec2(0.0), max(bounds.xy - p, p - bounds.zw));
    return dot(d, d);
  }
  #endif`],
      ["    gl_FragColor = vec4(color, uOpacity);", `    #ifdef TIKK_SHORE
    float shore2 = min(tikkShoreDistance2(p, uMainShore), tikkShoreDistance2(p, uIslandShore));
    if (shore2 < 484.0 && uShoreStrength > 0.0) {
      float shore = sqrt(shore2);
      float shallows = (1.0 - smoothstep(2.0, 22.0, shore)) * uShoreStrength;
      vec3 tint = mix(uShallow * vec3(0.64, 0.98, 0.66), color, 0.38);
      color = mix(color, tint, shallows * mix(0.77, 0.19, uNight));
      float edge = wave(p, vec2(0.62, 0.78), 0.49, 1.0);
      float foam = 1.0 - smoothstep(0.16, 0.92, abs(shore - (1.25 + 0.46 * edge)));
      foam *= smoothstep(-0.66, 0.50, h + 0.27 * edge);
      color = mix(color, uSky * 0.94 + uSunColor * 0.13, foam * shallows * mix(0.68, 0.17, uNight));
    }
    #endif
    gl_FragColor = vec4(color, uOpacity);`],
      ["    this.materials = [this.ocean, this.swamp];", `    this.materials = [this.ocean, this.swamp];
    // Use the existing ocean plane and the real land rectangles, never the inland pools.
    this.ocean.defines = { TIKK_SHORE: 1 };
    const shore = this.ocean.uniforms;
    shore.uMainShore = { value: new Vector4(W.swamp.x0, W.mainland.z0, W.mainland.x1, W.mainland.z1) };
    shore.uIslandShore = { value: new Vector4(W.island.x0, W.island.z0, W.island.x1, W.island.z1) };
    shore.uShoreStrength = { value: 1 };
    shore.uNight = { value: 0 };`],
      ["    for (const m of this.materials) {\n      const u = m.uniforms;", `    this.ocean.uniforms.uNight.value = night01;
    // Freeze the decorative surface phase, not weather, lighting, water level or the game clock.
    const previousWaterTime = this.tikkPreviousWaterTime ?? 0;
    if (!this.tikkReduceWaterMotion?.matches) this.tikkWaterPhase += time - previousWaterTime;
    this.tikkPreviousWaterTime = time;
    for (const m of this.materials) {
      const u = m.uniforms;`],
      ["      u.uTime.value = time;", "      u.uTime.value = this.tikkWaterPhase;"],
    ],
  },
  {
    path: 'src/core/GameState.ts',
    replacements: [["  | 'vehicle'\n", "  | 'vehicle'\n  | 'lastRide'\n"]],
  },
  {
    path: 'src/ui/blipStyles.ts',
    replacements: [
      ["  cop: { color: '#3a7bff'", "  lastRide: { color: '#82dfea', glyph: 'A', glyphColor: DARK, shape: 'square', pinToRim: true, legend: 'Último auto' },\n  cop: { color: '#3a7bff'"],
      ["  'waypoint',\n", "  'waypoint',\n  'lastRide',\n"],
    ],
  },
  {
    path: 'src/ui/Minimap.ts',
    replacements: [
      ["  private dpr = 1;", "  private readonly tikkLayoutObserver: ResizeObserver | null;\n  private dpr = 1;"],
      ["    window.addEventListener('resize', this.resize);", `    window.addEventListener('resize', this.resize);
    this.tikkLayoutObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(this.resize) : null;
    this.tikkLayoutObserver?.observe(this.el);`],
      ["    this.dpr = Math.min(2, window.devicePixelRatio || 1);\n    this.canvas.width = Math.round(M.width * this.dpr);\n    this.canvas.height = Math.round(M.height * this.dpr);", `    // Touch CSS shrinks this panel to 29vw. Keep world coverage constant
    // but only paint the backing pixels that are actually displayed.
    const measuredWidth = this.el.getBoundingClientRect().width;
    if (!measuredWidth && this.el.isConnected) return;
    const panelWidth = measuredWidth || M.width;
    const nativeDpr = Math.min(2, window.devicePixelRatio || 1);
    const factor = Math.min(1, panelWidth / M.width) * nativeDpr;
    const w = Math.max(1, Math.round(M.width * factor));
    const h = Math.max(1, Math.round(M.height * factor));
    this.dpr = w / M.width;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;`],
      ["    window.removeEventListener('resize', this.resize);", "    window.removeEventListener('resize', this.resize);\n    this.tikkLayoutObserver?.disconnect();"],
    ],
  },
  {
    path: 'src/ui/Prompts.ts',
    replacements: [["      const row = el('span', 'prompt');", "      const row = el('span', 'prompt');\n      row.dataset.inputCode = p.key;"]],
  },
  {
    path: 'src/ui/FullMap.ts',
    replacements: [
      ["  private legendCount = -1;","  private legendCount = -1;\n  private legendHasLastRide = false;"],
      ["    this.legendCount = -1;\n    this.game.audio.play('ui.map.open');","    // Direct touch opening must not expose the previous map session's legend.\n    this.rebuildLegend(this.game.state);\n    this.game.audio.play('ui.map.open');"],
      ["    if (state.blips.length !== this.legendCount) this.rebuildLegend(state);","    if (state.blips.length !== this.legendCount ||\n        state.blips.some(b => b.kind === 'lastRide') !== this.legendHasLastRide) this.rebuildLegend(state);"],
      ["    const present = new Set(state.blips.map((b) => b.kind));","    const present = new Set(state.blips.map((b) => b.kind));\n    this.legendHasLastRide = present.has('lastRide');"],
      ["    const p = this.game.state.playerPos;\n    this.view.wx = p.x;\n    this.view.wz = p.z;\n    this.view.zoom = F.startZoom * this.dpr;",
       "    this.centerOnPlayer();\n    this.view.zoom = F.startZoom * this.dpr;"],
      ["    for (const kind of LEGEND_KINDS) {", "    for (const kind of LEGEND_KINDS) {\n      if (kind === 'lastRide' && !present.has(kind)) continue;"],
      ["  private zoomAt(clientX: number, clientY: number, factor: number): void {",
       "  centerOnPlayer(): void { this.centerAt(this.game.state.playerPos); }\n\n  centerAt(p: { x: number; z: number }): void {\n    if (!this.visible) return;\n    this.view.wx = p.x;\n    this.view.wz = p.z;\n    this.showCoords(p);\n  }\n\n  cancelTouchDrag(): void {\n    this.dragging = false;\n    this.dragMoved = 0;\n    toggleClass(this.el, \'dragging\', false);\n  }\n\n  pinchTouch(x: number, y: number, factor: number): void {\n    if (this.visible && Number.isFinite(factor) && factor > 0) this.zoomAt(x, y, factor);\n  }\n\n  private zoomAt(clientX: number, clientY: number, factor: number): void {"],
      ["    const district = this.game.systems.has('world') ? this.game.world.districtAt({ x: w.x, y: 0, z: w.z }) : null;",
       "    this.showCoords(w);\n  }\n\n  private showCoords(w: { x: number; z: number }): void {\n    const district = this.game.systems.has('world') ? this.game.world.districtAt({ x: w.x, y: 0, z: w.z }) : null;"],
    ],
  },
  {
    path: 'index.html',
    replacements: [
      ['content="width=device-width, initial-scale=1.0"', 'content="width=device-width, initial-scale=1.0, viewport-fit=cover"'],
    ],
  },
  {
    path: 'src/systems/ui/settings.ts',
    replacements: [
      ["  shadows: boolean;", "  shadows: boolean;\n  lowRenderResolution: boolean;"],
      ["  shadows: Config.render.shadows,", "  shadows: Config.render.shadows,\n  lowRenderResolution: false,"],
      ["      shadows: typeof parsed.shadows", "      lowRenderResolution: parsed.lowRenderResolution === true,\n      shadows: typeof parsed.shadows"],
      ["  const { sensitivityMin, sensitivityMax } = UiConfig.settings;", "  game.setTikkRenderEconomy(s.lowRenderResolution);\n  const { sensitivityMin, sensitivityMax } = UiConfig.settings;"],
      ["  if (game.renderer.shadowMap.enabled !== s.shadows) {\n    game.renderer.shadowMap.enabled = s.shadows;",
       "  const shadows = s.shadows && game.quality.shadows;\n  if (game.renderer.shadowMap.enabled !== shadows) {\n    game.renderer.shadowMap.enabled = shadows;"],
    ],
  },
  {
    path: 'src/ui/Settings.ts',
    replacements: [
      ["type BoolKey = 'aimAssist' | 'shadows';", "type BoolKey = 'aimAssist' | 'shadows' | 'lowRenderResolution';"],
      ["      this.slider('Mouse sensitivity'", `      this.toggle('Resolución 3D reducida', 'lowRenderResolution'),
      el('div', 'settings-note', 'Reduce el trabajo gráfico y la nitidez 3D. Los controles y el mapa no cambian.'),
      this.slider('Mouse sensitivity'`],
      ["    const button = el('button', 'settings-toggle');", "    const button = el('button', 'settings-toggle');\n    button.setAttribute('aria-label', label);"],
      ["      button.classList.toggle('on', this.data[key]);", "      button.classList.toggle('on', this.data[key]);\n      button.setAttribute('aria-pressed', String(this.data[key]));"],
    ],
  },
  {
    path: 'src/ui/TitleScreen.ts',
    replacements: [
      ["this.el.append(el('div', 'title-logo', 'Leonida'), el('div', 'title-sub', 'Vice City, Leonida'));",
       "this.el.append(el('div', 'title-logo', 'DAN'), el('div', 'title-sub', 'HISTORIAS DE LA COSTA · MUNDO ABIERTO'));"],
      ["'New Game'", "'Jugar como Dan'"],
      ["'Continue'", "'Continuar'"],
      ["'Non-commercial fan project'", "'Proyecto independiente · No afiliado a Rockstar Games'"],
    ],
  },
  {
    path: "src/physics/Physics.ts",
    replacements: [
      ["  addStaticTrimesh(vertices: Float32Array, indices: Uint32Array, opts?: StaticColliderOptions & { position?: V3 }): Collider {",
       "  /** Static convex hull of local-space points; no rigid body. */\n  addStaticConvexHull(center: V3, vertices: Float32Array, opts?: StaticColliderOptions): Collider {\n    const desc = RAPIER.ColliderDesc.convexHull(vertices);\n    if (!desc) throw new Error('Invalid static convex hull');\n    desc.setTranslation(center.x, center.y, center.z);\n    this.applyColliderOptions(desc, opts);\n    const collider = this.world.createCollider(desc);\n    if (opts?.entity) this.register(collider, opts.entity);\n    return collider;\n  }\n\n  addStaticTrimesh(vertices: Float32Array, indices: Uint32Array, opts?: StaticColliderOptions & { position?: V3 }): Collider {"],
    ],
  },
  {
    path: "src/world/city/RoadMeshes.ts",
    replacements: [
      ["        physics.addStaticCuboid({ x: center.x, y: CURB_H / 2, z: center.z }, { x: len / 2, y: CURB_H / 2, z: SW / 2 }, { entity: entities.sidewalk, rotationY: rotY });",
       "        if (isBridge) {\n          physics.addStaticCuboid({ x: center.x, y: CURB_H / 2, z: center.z }, { x: len / 2, y: CURB_H / 2, z: SW / 2 }, { entity: entities.sidewalk, rotationY: rotY });\n        } else {\n          // The invisible approach is slightly beveled inside the curb. A stock\n          // yaw-locked car hull cannot roll up a vertical 15 cm collision face.\n          // Keep the original bounds/height away from the road-facing edge.\n          const lx = len / 2;\n          const edgeZ = -side * SW / 2;\n          const bevel = Math.min(.65, SW / 3);\n          const bevelZ = edgeZ + side * bevel;\n          // Bury the toe to avoid a sharp, horizontal contact normal at grade.\n          const toeZ = edgeZ - side * bevel * .3;\n          const toeY = -CURB_H * .3;\n          const backZ = -edgeZ;\n          const points = new Float32Array([\n            -lx, toeY, toeZ, -lx, toeY, backZ, -lx, CURB_H, backZ, -lx, CURB_H, bevelZ,\n             lx, toeY, toeZ,  lx, toeY, backZ,  lx, CURB_H, backZ,  lx, CURB_H, bevelZ,\n          ]);\n          physics.addStaticConvexHull({ x: center.x, y: 0, z: center.z }, points, { entity: entities.sidewalk, rotationY: rotY, friction: .12 });\n        }"],
    ],
  },
  {
    path: 'src/world/CityGenerator.ts',
    replacements: [
      ["parent: root, props, rng: rng.fork('landmarks') });",
       "parent: root, props, rng: rng.fork('landmarks'),\n    portFronts: game.params.get('port') !== 'classic' && (!game.params.has('systems') || Boolean(game.params.get('systems')?.split(',').map((id) => id.trim()).includes('tikk-port'))),\n  });"],
    ],
  },
  {
    path: 'src/world/city/LandmarkBuilder.ts',
    replacements: [
      ["  landmarks: Landmarks;\n", "  landmarks: Landmarks;\n  portFronts?: boolean;\n"],
      ["      [u1, v0],\n      [u0, v0],\n      [u0, v1],\n      [u1, v1],", "      [u0, v0],\n      [u1, v0],\n      [u1, v1],\n      [u0, v1],"],
      ["    signBatchAdd(l, new Vector3(x, LOT_Y + 8.4, z + d / 2 + 0.5), 'S', 14, 3.5);", "    // Paved entry instead of a grassy gap between the public road and the gate.\n    const gateZ = z + d / 2;\n    batches.layer(x, gateZ, 'concrete').addQuad(x - 4.8, gateZ - 3, x + 4.8, gateZ + 10.05, LOT_Y + 0.007, 0x908c83, 6);\n    for (const side of [-1, 1]) {\n      const offset = side * 4.15;\n      batches.layer(x, gateZ, 'flat').addBox(x + offset, .06, gateZ + 5, .18, .08, 9.8, 0xb49455);\n      for (let i = 0; i < 3; i++) {\n        const yy = LOT_Y + 1.1 + i * 1.38;\n        batches.layer(x, gateZ, 'flat').addBox(x + side * 7.5, yy, gateZ + .43, 5.3, .10, .14, 0x747776);\n      }\n    }\n    signBatchAdd(l, new Vector3(x, LOT_Y + 8.15, gateZ + .6), 'S', 11.2, 2.8);"],
      ["  const signBatch = new GeometryBatch();", "  const signBatch = new GeometryBatch();\n  const hasPortFront = (l: LandmarkDef) => opts.portFronts && ['waffle_hut', 'store_gellhorn', 'gas_station'].includes(l.id);"],
      ["    if (l.style !== 'prison') addSign(l, facing);", "    if (l.style !== 'prison' && !hasPortFront(l)) addSign(l, facing);"],
      ["    const faceLen = facing === 'N' || facing === 'S' ? w : d;\n    faceBox(ctx, 'flat', l.position.x, l.position.z, w / 2, d / 2, facing, LOT_Y + FLOOR + 0.2,",
       "    if (hasPortFront(l)) return;\n    const faceLen = facing === 'N' || facing === 'S' ? w : d;\n    faceBox(ctx, 'flat', l.position.x, l.position.z, w / 2, d / 2, facing, LOT_Y + FLOOR + 0.2,"],
    ],
  },
  {
    path: 'src/systems/missions/Markers.ts',
    replacements: [
      ["import { CylinderGeometry, DoubleSide, Mesh, MeshBasicMaterial, type Group }", "import { CylinderGeometry, DoubleSide, Mesh, MeshBasicMaterial, RingGeometry, type Group }"],
      ["  private readonly geometry = new CylinderGeometry(M.radius, M.radius, M.height, 24, 1, true);", "  private readonly geometry = new CylinderGeometry(M.radius, M.radius, M.height, 24, 1, true);\n  private readonly releaseRing = new RingGeometry(M.radius - .12, M.radius, 32).rotateX(-Math.PI / 2);"],
      ["    const mesh = new Mesh(this.geometry, this.material);\n    mesh.position.set(position.x, groundY + M.height / 2, position.z);", "    const isRelease = id === 'm1';\n    const mesh = new Mesh(isRelease ? this.releaseRing : this.geometry, this.material);\n    mesh.position.set(position.x, groundY + (isRelease ? .09 : M.height / 2), position.z);"],
      ["    this.geometry.dispose();", "    this.geometry.dispose();\n    this.releaseRing.dispose();"],
    ],
  },
  {
    path: 'src/ui/title-screen.css',
    replacements: [
      [".title[hidden] {\n  display: none;\n}", ".title[hidden] {\n  display: none;\n}\n\n@media (max-height: 550px), (max-width: 680px) {\n  .title .title-logo { font-size: clamp(58px, 18vh, 108px); }\n  .title .title-sub { font-size: clamp(11px, 3.2vw, 17px); letter-spacing: .14em; }\n  .title .title-buttons { margin-top: clamp(12px, 6vh, 32px); width: min(300px, 83vw); }\n  .title .title-buttons .menu-button { font-size: clamp(18px, 4.2vw, 24px); }\n  .title .title-footer { display: none; }\n}"],
    ],
  },
  {
    path: 'src/ui/Dialogue.ts',
    replacements: [
      ["  get active(): boolean {", "  get atOwnPace(): boolean {\n    const run = this.run;\n    return run?.lines[run.index]?.seconds === Infinity;\n  }\n\n  get active(): boolean {"],
      ["  private readonly text: HTMLElement;", "  private readonly text: HTMLElement;\n  private readonly hint: HTMLElement;\n  private readonly step: HTMLElement;"],
      ["    this.el.append(this.speaker, this.text, el('span', 'dialogue-hint', 'Space'));", `    this.hint = el('span', 'dialogue-hint', 'Espacio');
    this.step = el('span', 'dialogue-step');
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-atomic', 'true');
    this.el.append(this.speaker, this.text, this.hint, this.step);`],
      ["    this.el.classList.remove('show');", "    this.el.classList.remove('show', 'tikk-resident-dialogue');"],
      ["    setText(this.speaker, line.speaker);", `    const atOwnPace = line.seconds === Infinity;
    this.el.classList.toggle('tikk-resident-dialogue', atOwnPace);
    setText(this.step, atOwnPace ? \`\${run.index + 1} de \${run.lines.length}\` : '');
    setText(this.hint, atOwnPace
      ? \`\${run.index + 1}/\${run.lines.length} · Espacio: \${run.index === run.lines.length - 1 ? 'cerrar' : 'seguir'} · X: terminar\`
      : 'Espacio');
    setText(this.speaker, line.speaker);`],
    ],
  },
  {
    path: 'src/ui/Notifications.ts',
    replacements: [
      ["    while (this.entries.length > N.max) this.retire(this.entries[0]);",
       "    while (this.entries.length > N.max) this.entries.shift()?.el.remove();"],
    ],
  },
  {
    path: 'src/systems/ui/index.ts',
    replacements: [
      ["    game.events.emit(event, {});\n    this.lockPointer();",
       "    game.events.emit(event, {});\n    const coast = game.systems.get<import('../../core/System').GameSystem & { hasNewPlayerGuide?: boolean }>('tikk-coast');\n    if (!coast?.hasNewPlayerGuide) this.lockPointer();"],
    ],
  },
  {
    path: 'src/ui/styles.css',
    replacements: [
      ["#ui > * {\n  pointer-events: auto;\n}",
       "#ui > * {\n  pointer-events: auto;\n}\n\n/* Decorative layers must not intercept game and menu clicks. */\n#ui > .ability-fx,\n#ui > .cards {\n  pointer-events: none;\n}\n#ui.menu-open ~ #tikk-autonomous-world { display: none; }"],
    ],
  },
  {
    path: 'src/ui/PauseMenu.ts',
    replacements: [
      ["left.append(el('h1', 'menu-heading', 'Leonida'), el('div', 'menu-subheading', 'Paused'));",
       "left.append(el('h1', 'menu-heading', 'DAN'), el('div', 'menu-subheading', 'HISTORIAS DE LA COSTA'));"],
      ["this.button(buttons, 'Settings', () => this.showPanel('settings'))", "this.button(buttons, 'Ajustes', () => this.showPanel('settings'))"],
      ["settings: this.panelShell('Settings', this.settings.el)", "settings: this.panelShell('Ajustes', this.settings.el)"],
      ["    right.append(this.panels.stats, this.panels.settings, this.panels.controls);", `    const back = this.button(right, 'Volver a la pausa', () => {
      this.showPanel(null);
      items[0].focus();
    });
    back.classList.add('tikk-pause-back');
    right.append(this.panels.stats, this.panels.settings, this.panels.controls);`],
      ["    this.panel = panel;", "    this.panel = panel;\n    this.el.dataset.detail = String(panel !== null);"],
      ["    this.showPanel('stats');\n    this.nav.select(0, false);", `    const compactTouch = document.documentElement.classList.contains('tikk-touch-mode')
      && window.matchMedia('(max-width: 900px)').matches;
    this.showPanel(compactTouch ? null : 'stats');
    this.nav.select(0, false);`],
    ],
  },
  {
    path: 'src/entities/Player.ts',
    replacements: [
      ["    const move = this.controller.computedMovement();\n    this.grounded = this.controller.computedGrounded();\n    const t = this.body.translation();",
       "    const first = this.controller.computedMovement();\n    let move = first;\n    this.grounded = this.controller.computedGrounded();\n    const t = this.body.translation();\n    const planar = Math.hypot(this.desired.x, this.desired.z);\n    // A diagonal capsule can jam against the seam between street and corner pad.\n    // Retry only towards the actual sidewalk collider; walls/cars keep the full\n    // sweep filter and the regular autostep settings are unchanged.\n    if (planar > 0.006 && this.velocity.y <= 0 && this.game.systems.has('world')\n       && (first.x * this.desired.x + first.z * this.desired.z) < planar * planar * 0.62) {\n      const x = this.desired.x / planar;\n      const z = this.desired.z / planar;\n      const feet = t.y - CAPSULE_CENTER_Y;\n      const probe = { x: t.x + x * (P.capsuleRadius + 0.27), y: feet + 0.43, z: t.z + z * (P.capsuleRadius + 0.27) };\n      const top = this.game.physics.raycast(probe, { x: 0, y: -1, z: 0 }, 0.47, { groups: Groups.STATIC });\n      const rise = top ? top.point.y - feet : 0;\n      if (top?.entity === this.game.world.city.entities.sidewalk && rise > 0.035 && rise <= 0.34 && top.normal.y > 0.83) {\n        this.tmp.set(this.desired.x, rise + Config.physics.characterOffset + 0.018, this.desired.z);\n        this.controller.computeColliderMovement(this.collider, this.tmp, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,\n          interactionGroups(Groups.PLAYER, Groups.STATIC | Groups.VEHICLE | Groups.PED));\n        const retry = this.controller.computedMovement();\n        const gain = ((retry.x - first.x) * this.desired.x + (retry.z - first.z) * this.desired.z) / planar;\n        if (gain > planar * 0.14 && retry.y >= 0 && retry.y <= this.tmp.y + 0.002) {\n          move = retry;\n          this.grounded = this.controller.computedGrounded();\n        }\n      }\n    }"],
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
    path: 'src/systems/vehicles/index.ts',
    replacements: [
      ["  get playerVehicle(): Vehicle | null {", "  get entryPending(): boolean { return this.control.entryPending; }\n\n  togglePlayerLights(): void { this.control.toggleLights(); }\n  honkPlayerVehicle(): void { this.control.honkPlayerVehicle(); }\n\n  get playerVehicle(): Vehicle | null {"],
      ["import { PlayerControl } from './PlayerControl';", "import { PlayerControl } from './PlayerControl';\nimport { hasVehicleEntryAccess } from './VehicleEntryAccess';"],
      ["      if (d <= radius && d < bestD) {", "      if (d <= radius && d < bestD && hasVehicleEntryAccess(this.game.physics, pos, v)) {"],
      ["  exitCurrent(): void {", "  requestExit(): void { this.control.exitCurrent(true); }\n\n  exitCurrent(): void {"],

      ["      else this.renderer.hide(v.slot);\n",""],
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
      ["  BoxGeometry,\n  CylinderGeometry,",
       ""],
      ["} from 'three';",
       "} from 'three';\nimport { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';\nimport { vehicleGlass, vehicleRoof, vehicleShell, vehicleWheel } from './tikk-vehicle-shapes';"],
      ["const box = new BoxGeometry(1, 1, 1);",
       "const box = new RoundedBoxGeometry(1, 1, 1, 1, 0.115);"],
      ["  // Wheel: unit cylinder whose axis is X (the axle) so scale = (width, diameter, diameter).\n  const wheel = new CylinderGeometry(0.5, 0.5, 1, 14);\n  wheel.rotateZ(Math.PI / 2);",
       "  const wheel = vehicleWheel();"],
      ["    body: box,\n    roof: box,\n    glass: box,",
       "    body: vehicleShell(),\n    roof: vehicleRoof(),\n    glass: vehicleGlass(),"],
      ["d.cabinOffset, d.width - glassInset * 2 + 0.04, 0.08, d.cabinLength * 0.96",
       "d.cabinOffset - d.cabinLength * 0.015, (d.width - glassInset * 2) * 0.81, 0.08, d.cabinLength * 0.43"],
      ["const hoodRot = isSports ? -0.14 : -0.06;", "const hoodRot = isSports ? 0.10 : 0.068;"],
      ["d.bodyTop + 0.03 - (Math.sin(-hoodRot) * hoodLen) / 2, cabinFront + hoodLen / 2, d.width * 0.94, 0.08, hoodLen, hoodRot", "d.bodyTop - 0.026 - (Math.sin(hoodRot) * hoodLen) / 2, cabinFront + hoodLen / 2, d.width * 0.91, 0.040, hoodLen, hoodRot"],
      ["d.bodyTop + 0.03, cabinRear - trunkLen / 2, d.width * 0.94, 0.08, trunkLen, 0.03", "d.bodyTop - 0.071, cabinRear - trunkLen / 2, d.width * 0.91, 0.040, trunkLen, -0.055"],
      ["d.width * 0.98, 0.24, 0.26", "d.width * 0.92, 0.16, 0.25"],
      ["glass: new MeshStandardMaterial({ roughness: 0.12, metalness: 0.7 })", "glass: new MeshStandardMaterial({ roughness: 0.21, metalness: 0.24, vertexColors: true })"],
      ["rubber: new MeshStandardMaterial({ roughness: 0.95, metalness: 0.0 })",
       "rubber: new MeshStandardMaterial({ roughness: 0.72, metalness: 0.13, vertexColors: true })"],
      ["0.34, 0.14, 0.1",
       "0.37, 0.10, 0.13"],
      ["0.32, 0.12, 0.1",
       "0.39, 0.085, 0.13"],
    ],
  },
  {
    path: 'src/systems/characters/index.ts',
    replacements: [
      ["import { PED_PALETTES, setPedPalette } from '../../gfx/PedBuilder';",
       "import { setPedPalette } from '../../gfx/PedBuilder';\nimport { DAN_PALETTE } from '../../tikk-dan-look';"],
      ["const palette = PED_PALETTES[id];", "const palette = DAN_PALETTE;"],
    ],
  },
  {
    path: 'src/systems/missions/index.ts',
    replacements: [
      ["if (this.newGameTimer < 0 && this.done.size === 0 && !this.active) this.start('m1');",
       "if (this.game.params.get('campaign') === 'classic' && this.newGameTimer < 0 && this.done.size === 0 && !this.active) this.start('m1');"],
    ],
  },
  {
    path: 'scripts/smoke.mjs',
    replacements: [
      ["return chromium.launch({ headless: true, channel: 'chromium', args });", "return chromium.launch({ headless: true, ...(process.env.TIKK_CHROMIUM ? { executablePath: process.env.TIKK_CHROMIUM } : { channel: 'chromium' }), args });"],
      [
        "  const page = await context.newPage();",
        `  const page = await context.newPage();
  if (args['ci-render']) await page.addInitScript(() => {
    // On software WebGL, verify real frames without continuously drawing the dense city.
    // Leave internal renderer calls (including HDRI PMREM generation) untouched.
    let after = 0;
    Object.defineProperty(window, '__game', {
      configurable: true,
      set(game) {
        Object.defineProperty(window, '__game', { value: game, configurable: true });
        game.renderer.setPixelRatio(.5);
        game.renderer.setSize(innerWidth, innerHeight, false);
        const draw = game.renderer.render.bind(game.renderer);
        game.renderer.render = (scene, camera) => {
          if (scene !== game.scene || camera !== game.viewCamera) return draw(scene, camera);
          const materialsReady = window.__TIKK_PBR_READY__ === true;
          if (!materialsReady || after >= 3) return;
          game.renderer.shadowMap.enabled = false;
          draw(scene, camera);
          window.__TIKK_CI_RENDERED__ = ++after;
        };
      },
    });
  });`,
      ],
      ["  if (args.perf) params.set('perf', '1');", "  if (args.perf) params.set('perf', '1');\n  if (args.realistic) params.set('world', 'offline');"],
      [
        "    await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 90000 });",
        "    await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 90000 });\n    if (args.realistic) {\n      await page.waitForFunction(() => typeof window.__TIKK_REALISTIC_CHARACTERS_READY__ === 'boolean', null, { timeout: 120000 });\n      const ready = await page.evaluate(() => window.__TIKK_REALISTIC_CHARACTERS_READY__ === true);\n      if (!ready) throw new Error('MakeHuman CC0 character assets did not load');\n      line('[smoke] MakeHuman CC0 character assets ready');\n      await page.waitForFunction(() => window.__TIKK_WORLD_STATE__?.npcs?.length > 0, null, { timeout: 30000 });\n      line('[smoke] Local residents snapshot ready');\n      await page.waitForFunction(() => typeof window.__TIKK_PBR_READY__ === 'boolean', null, { timeout: 60000 });\n      const pbrReady = await page.evaluate(() => window.__TIKK_PBR_READY__ === true);\n      if (!pbrReady) throw new Error('Bundled CC0 PBR textures/HDRI did not load');\n      line('[smoke] Bundled CC0 PBR textures and HDRI ready');\n      if (args['ci-render']) await page.waitForFunction(() => window.__TIKK_CI_RENDERED__ >= 2, null, { timeout: 65000 });\n    }",
      ],
    ],
  },
  {
    path: 'src/world/DayNight.ts',
    replacements: [
      ["    this.sky = new Sky();", `    this.sky = new Sky();
    // The directional light follows the moon at night, but the sky must not
    // treat that above-horizon light as the sun. Grade only the existing dome.
    const skyMaterial = this.sky.material;
    const output = 'gl_FragColor = vec4( texColor, 1.0 );';
    if (!skyMaterial.fragmentShader.includes(output)) throw new Error('Unexpected Three.js Sky fragment output');
    skyMaterial.uniforms.tikkSkyNight = { value: 0 };
    skyMaterial.uniforms.tikkSkyHorizon = { value: this.horizonColor };
    skyMaterial.fragmentShader = 'uniform float tikkSkyNight;\\n' +
      'uniform vec3 tikkSkyHorizon;\\n' + skyMaterial.fragmentShader.replace(output, \`
        if (tikkSkyNight > 0.0) {
          float highSky = smoothstep(0.0, 0.65, direction.y);
          vec3 nightSky = mix(tikkSkyHorizon, vec3(0.004, 0.009, 0.026), highSky);
          texColor = mix(texColor, nightSky, tikkSkyNight);
        }
        gl_FragColor = vec4( texColor, 1.0 );\`);`],
      ["    sampleKeys(HORIZON_KEYS, e, this.horizonColor);", "    sampleKeys(HORIZON_KEYS, e, this.horizonColor);\n    u.tikkSkyNight.value = 1 - MathUtils.smoothstep(e, -0.30, -0.025);"],
    ],
  },
];

copyFileSync(join(here, 'tikk-dan-look.ts'), join(root, 'src/tikk-dan-look.ts'));

const coastSystem = join(root, 'src/systems/tikk-coast');
mkdirSync(coastSystem, { recursive: true });
copyFileSync(join(here, 'tikk-coast.ts'), join(coastSystem, 'index.ts'));

for (const id of ['tikk-port', 'tikk-port-atmosphere', 'tikk-touch', 'tikk-driving', 'tikk-last-ride', 'tikk-dispatch', 'tikk-port-cargo', 'tikk-port-signage', 'tikk-port-yard', 'tikk-yard-inspection']) {
  const system = join(root, 'src/systems', id);
  mkdirSync(system, { recursive: true });
  copyFileSync(join(here, id + '.ts'), join(system, 'index.ts'));
}
copyFileSync(join(here, 'tikk-touch.css'), join(root, 'src/systems/tikk-touch/touch.css'));
const headlightsSystem = join(root, 'src/systems/tikk-player-headlights');
mkdirSync(headlightsSystem, { recursive: true });
copyFileSync(join(here, 'tikk-player-headlights.ts'), join(headlightsSystem, 'index.ts'));
const residents = join(root, 'src/systems/tikk-residents');
mkdirSync(residents, { recursive: true });
writeFileSync(join(residents, 'index.ts'), "export { residentInteractionModule as default } from '../../tikk-world-state';\n");

copyFileSync(join(here, 'tikk-performance.ts'), join(root, 'src/tikk-performance.ts'));

copyFileSync(join(here, 'tikk-vehicle-shapes.ts'), join(root, 'src/gfx/tikk-vehicle-shapes.ts'));

const modelSource = join(here, 'assets/characters/models');
const modelTarget = join(root, 'public/tikk-assets');
mkdirSync(modelTarget, { recursive: true });
const modelFiles = readdirSync(modelSource);
const expectedModels = ['base_body_anim', 'clothing_tshirt', 'clothing_jeans', 'clothing_shoes', 'hair_short02'];
for (const model of expectedModels) {
  const file = model + '.glb';
  const prefix = file + '.part';
  const parts = modelFiles.filter((name) => name.startsWith(prefix)).sort();
  if (!parts.length || parts.some((name, i) => name !== prefix + String(i).padStart(2, '0'))) {
    throw new Error('Missing or misordered GLB chunks: ' + file);
  }
  const bytes = Buffer.concat(parts.map((name) => readFileSync(join(modelSource, name))));
  if (bytes.length < 12 || bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(8) !== bytes.length) {
    throw new Error('Invalid assembled GLB: ' + file);
  }
  writeFileSync(join(modelTarget, file), bytes);
}
console.log('[tikk-visual] assembled five self-hosted MakeHuman CC0 GLBs');
copyFileSync(join(here, '../world-server/state/world.json'), join(modelTarget, 'world-snapshot.json'));
const rocketboxPublic = join(modelTarget, 'rocketbox');
const rocketboxMarker = join(rocketboxPublic, 'ready.json');
mkdirSync(rocketboxPublic, { recursive: true });
if (!existsSync(rocketboxMarker)) writeFileSync(rocketboxMarker, '{"available":false}\n');
copyFileSync(join(here, 'rocketbox/LICENSE'), join(rocketboxPublic, 'LICENSE.txt'));
copyFileSync(join(here, 'rocketbox/ASSET-NOTICES.md'), join(rocketboxPublic, 'ASSET-NOTICES.md'));
copyFileSync(join(here, 'tikk-rocketbox-characters.ts'), join(root, 'src/tikk-rocketbox-characters.ts'));
cpSync(join(here, 'rocketbox'), join(root, 'src/rocketbox'), { recursive: true });

const pbrSource = join(here, 'assets/pbr');
const pbrTarget = join(modelTarget, 'pbr');
const manifest = JSON.parse(readFileSync(join(pbrSource, 'manifest.json'), 'utf8'));
const expectedMaps = new Set(['facade', 'asphalt', 'concrete', 'ground'].flatMap((id) =>
  [id + '-normal.jpg', id + '-roughness.jpg']).concat('urban_street_01_1k.hdr', 'asphalt-albedo.jpg', 'concrete-albedo.jpg'));
mkdirSync(pbrTarget, { recursive: true });
for (const asset of manifest.assets) {
  for (const file of asset.maps) {
    if (!expectedMaps.delete(file)) throw new Error('Unexpected PBR manifest path: ' + file);
    const bytes = readFileSync(join(pbrSource, file));
    if (bytes.length !== asset.sizes[file] || createHash('sha256').update(bytes).digest('hex') !== asset.sha256[file]) {
      throw new Error('Vendored PBR asset failed integrity check: ' + file);
    }
    writeFileSync(join(pbrTarget, file), bytes);
  }
}
if (expectedMaps.size) throw new Error('Vendored PBR assets missing: ' + [...expectedMaps].join(', '));
copyFileSync(join(pbrSource, 'manifest.json'), join(pbrTarget, 'manifest.json'));
console.log('[tikk-visual] verified and copied eleven CC0 PBR assets without network');
const cargoSource = join(here, 'assets/port-cargo');
const cargoTarget = join(modelTarget, 'port-cargo');
mkdirSync(cargoTarget, { recursive: true });
const cargoCatalog = JSON.parse(readFileSync(join(cargoSource, 'sources.json'), 'utf8'));
const cargoExpected = new Set(['container-stack-20-ft-three-high-lod1.glb','container-stack-20-ft-three-high-lod2.glb',
  'container-yard-floodlight-mast-lod0.glb','container-yard-floodlight-mast-lod2.glb','wrapped-pallet-load-lod0.glb','wrapped-pallet-load-lod2.glb']);
for (const asset of cargoCatalog) {
  if (!cargoExpected.delete(asset.file) || asset.license !== 'CC0-1.0') throw new Error('Unexpected cargo asset: ' + asset.file);
  const bytes = readFileSync(join(cargoSource, asset.file));
  if (bytes.length !== asset.bytes || createHash('sha256').update(bytes).digest('hex') !== asset.sha256) {
    throw new Error('Invalid cargo asset: ' + asset.file);
  }
  writeFileSync(join(cargoTarget, asset.file), bytes);
}
if (cargoExpected.size) throw new Error('Missing cargo assets: ' + [...cargoExpected].join(', '));
for (const file of ['sources.json','README.md','basis-universal-LICENSE.txt','meshoptimizer-LICENSE.txt','three-LICENSE.txt']) {
  copyFileSync(join(cargoSource, file), join(cargoTarget, file));
}


copyFileSync(join(here, 'tikk-realistic-characters.ts'), join(root, 'src/tikk-realistic-characters.ts'));
console.log('[tikk-visual] copied realistic character runtime');
copyFileSync(join(here, 'tikk-world-state.ts'), join(root, 'src/tikk-world-state.ts'));
console.log('[tikk-world] copied autonomous world state bridge');
copyFileSync(join(here, 'tikk-cinematic-visuals.ts'), join(root, 'src/tikk-cinematic-visuals.ts'));
copyFileSync(join(here, 'tikk-street-detail.ts'), join(root, 'src/tikk-street-detail.ts'));
copyFileSync(join(here, 'tikk-gate-crossing.ts'), join(root, 'src/tikk-gate-crossing.ts'));
copyFileSync(join(here, 'tikk-weather-state.ts'), join(root, 'src/tikk-weather-state.ts'));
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
    "import { Game } from './core/Game';\nimport { installTikkRealisticCharacters } from './tikk-realistic-characters';\nimport { installTikkWorldState } from './tikk-world-state';",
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
if (!mainSource.includes("import { installTikkRealisticCharacters }") || !mainSource.includes('void installTikkRealisticCharacters(game)')) {
  throw new Error('Tikk realistic character runtime was not connected to LEONIDA boot');
}
if (!mainSource.includes("import { installTikkWorldState }") || !mainSource.includes('void installTikkWorldState(game)')) {
  throw new Error('Tikk autonomous world state was not connected to LEONIDA boot');
}
if (!mainSource.includes("import { installTikkRocketboxCharacters }")) {
  mainSource = mainSource.replace(
    "import { Game } from './core/Game';",
    "import { Game } from './core/Game';\nimport { installTikkRocketboxCharacters } from './tikk-rocketbox-characters';",
  );
}
if (!mainSource.includes('void installTikkRocketboxCharacters(game)')) {
  const patched = mainSource.replace('  await game.start();', '  await game.start();\n  void installTikkRocketboxCharacters(game);');
  if (patched === mainSource) throw new Error('LEONIDA main.ts Rocketbox adapter hook not found');
  mainSource = patched;
}
writeFileSync(mainPath, mainSource);
console.log('[tikk-visual] patched src/main.ts');

for (const edit of edits) {
  const path = join(root, edit.path);
  let content = readFileSync(path, 'utf8');
  for (const [before, after] of edit.replacements) {
    if (!before.includes(after) && content.includes(after)) continue;
    if (!content.includes(before)) {
      if (!after || content.includes(after)) continue;
      throw new Error('LEONIDA patch drift in ' + edit.path + ': expected source fragment not found.');
    }
    content = content.replace(before, after);
  }
  writeFileSync(path, content);
  console.log('[tikk-visual] patched ' + edit.path);
}

copyFileSync(join(here, 'engine-overlay/PedRenderer.ts'), join(root, 'src/systems/peds/PedRenderer.ts'));
copyFileSync(join(here, 'engine-overlay/VehicleRenderer.ts'), join(root, 'src/systems/vehicles/VehicleRenderer.ts'));
copyFileSync(join(here, 'engine-overlay/SafeVehicleExit.ts'), join(root, 'src/systems/vehicles/SafeVehicleExit.ts'));
copyFileSync(join(here, 'engine-overlay/VehicleEntryAccess.ts'), join(root, 'src/systems/vehicles/VehicleEntryAccess.ts'));
await import('./patch-tikk-camera.mjs');

import { DoubleSide, Group, Mesh, MeshBasicMaterial, OctahedronGeometry, RingGeometry } from 'three';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';

const ID = 'tikk-driving-run';
const COURIER = 'tikk-coast-run';
const TIME_LIMIT = 160;
const STOP_RADIUS = 7.5;
const HOLD = 1.4;
const HOLD_SEGMENTS = 48;
const PRECISION_RADIUS = 3.2;
const PRECISION_SPEED = 2;
const PRECISION_SETTLE = .8; // The driver can finish braking during the ordinary hold.
const PRECISION_BONUS = 75;
const HOLD_SPEED = 5;
const MARKER_COLORS = { ahead: 0xffbd66, brake: 0xff8555, holding: 0x75f7c5 } as const;
type DrivePhase = keyof typeof MARKER_COLORS;
const PLACES = [
  ['gas_station', 'Estación Marea'],
  ['waffle_hut', 'Comedor El Faro'],
  ['store_gellhorn', 'Almacén La Dársena'],
] as const;

type Stop = { position: V3; label: string };
const distance = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.z - b.z);
// Manual pins can share a map coordinate with a checkpoint on another level.
const sameWaypoint = (a: V3, b: V3): boolean => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .001;
function timer(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

class PortDrive implements GameSystem {
  private readonly stops: Stop[] = [];
  private readonly panel = document.createElement('aside');
  private readonly briefing = document.createElement('strong');
  private readonly telemetry = document.createElement('div');
  private readonly holdProgress = document.createElement('progress');
  private readonly marker = new Group();
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly geometry = new RingGeometry(6.6, 7, 48);
  private readonly holdRing = new RingGeometry(5.73, 6.18, HOLD_SEGMENTS, 1, Math.PI / 2);
  private readonly holdPaint = new MeshBasicMaterial({ color: 0xa3f9cf, side: DoubleSide, transparent: true, opacity: .92 });
  private readonly holdArc = new Mesh(this.holdRing, this.holdPaint);
  private readonly precisionRing = new RingGeometry(PRECISION_RADIUS - .12, PRECISION_RADIUS, 36);
  private readonly readyRing = new RingGeometry(PRECISION_RADIUS - .38, PRECISION_RADIUS, 36);
  private readonly precisionPaint = new MeshBasicMaterial({ color: 0x79ddff, side: DoubleSide, transparent: true, opacity: .8 });
  private readonly precisionMarker = new Mesh(this.precisionRing, this.precisionPaint);
  private readonly gemGeometry = new OctahedronGeometry(.54);
  private readonly paint = new MeshBasicMaterial({ color: MARKER_COLORS.ahead, side: DoubleSide, transparent: true, opacity: .84 });
  private readonly gem = new Mesh(this.gemGeometry, this.paint);
  private next = -1;
  private elapsed = 0;
  private stopped = 0;
  private best: number | null = null;
  private bestSplit: number | null = null;
  private split: number | null = null;
  private precision = 0;
  private precisionHold = 0;
  private precisionClaimed = false;
  private previousWaypoint: V3 | null = null;
  private message = '';
  private lastResult: { time: number; centered: number } | null = null;
  private enabled = false;

  constructor(private readonly game: Game) {}

  init(): void {
    const g = this.game;
    if (!g.ui || !g.navigation || !g.vehicles || !g.systems.has('world') || !g.systems.has('player')) return;
    const graph = g.world.roadGraph;
    for (const [id, label] of PLACES) {
      const landmark = g.world.landmarks.byId(id);
      if (!landmark) return;
      const lane = graph.nearestLanePoint(landmark.door);
      if (!lane) return;
      this.stops.push({ position: { x: lane.point.x, y: lane.point.y, z: lane.point.z }, label });
    }
    for (let i = 1; i < this.stops.length; i++) {
      if (!graph.routeBetween(this.stops[i - 1].position, this.stops[i].position).length) return;
    }
    const ring = new Mesh(this.geometry, this.paint);
    ring.rotation.x = -Math.PI / 2;
    this.gem.position.y = 2.7;
    this.precisionMarker.rotation.x = -Math.PI / 2;
    this.precisionMarker.position.y = .015;
    this.precisionMarker.name = 'tikk-driving-precision-ring';
    this.holdArc.rotation.x = -Math.PI / 2;
    this.holdArc.position.y = .02;
    this.holdArc.name = 'tikk-driving-hold-arc';
    this.holdArc.visible = false;
    this.holdRing.setDrawRange(0, 0);
    this.marker.add(ring, this.gem, this.precisionMarker, this.holdArc);
    this.marker.name = ID;
    this.marker.visible = false;
    g.worldRoot.add(this.marker);
    this.panel.id = ID;
    this.panel.hidden = true;
    this.panel.setAttribute('aria-label', 'Prueba del Puerto');
    this.panel.style.cssText = 'position:absolute;left:14px;top:98px;z-index:4;max-width:min(46vw,310px);padding:8px 12px;background:#191d26ed;border-left:3px solid #ffbd66;border-radius:5px;color:#fff4dd;font:600 12px/1.4 system-ui;pointer-events:none';
    this.briefing.style.cssText = 'display:block;font-size:12px';
    this.telemetry.style.cssText = 'margin-top:3px;color:#f9d9a9;font-variant-numeric:tabular-nums';
    this.holdProgress.max = HOLD;
    this.holdProgress.value = 0;
    this.holdProgress.hidden = true;
    this.holdProgress.setAttribute('aria-label', 'Tiempo detenido en el círculo');
    this.holdProgress.style.cssText = 'width:100%;height:8px;margin-top:5px;accent-color:#75f7c5';
    this.panel.append(this.briefing, this.telemetry, this.holdProgress);
    document.getElementById('ui')?.append(this.panel);
    this.enabled = true;
  }

  update(): void {
    if (!this.enabled) return;
    const g = this.game;
    const player = g.player;
    const inVehicle = player.isMounted && Boolean(g.state.vehicle);
    const busy = Boolean(g.missions?.active || g.state.blips.some((b) => b.id === COURIER));
    if (this.next >= 0 && (busy || !player.isAlive || !inVehicle)) {
      this.finish(false, busy ? 'Prueba interrumpida' : 'Prueba cancelada al salir del vehículo');
    }
    this.panel.hidden = Boolean(g.ui?.isModal || g.state.interior || busy || !inVehicle);
    if (this.panel.hidden || g.input.isBlocked) return;
    if (this.next >= 0 && g.input.wasPressed('KeyX')) {
      this.clear();
      this.message = 'Prueba del Puerto';
      g.ui?.notify('Saliste de la prueba de conducción');
      return;
    }
    if (g.input.wasPressed('KeyB')) {
      if (this.next < 0) {
        this.begin();
      } else if (g.input.isDown('ShiftLeft') || g.input.isDown('ShiftRight')) {
        this.restart();
      } else {
        const stop = this.stops[this.next].position;
        const current = g.navigation?.waypoint;
        if (current && !sameWaypoint(current, stop)) this.previousWaypoint = { ...current };
        g.navigation?.setWaypoint(stop);
      }
    }
    const touch = document.documentElement.classList.contains('tikk-touch-mode');
    if (this.next >= 0) {
      const stop = this.stops[this.next];
      // The first ring arms the clock so the player can get there from anywhere.
      if (this.next > 0) this.elapsed += g.time.realDt;
      const metres = distance(player.position, stop.position);
      const kmh = Math.abs(g.state.vehicle?.speedKmh ?? Infinity);
      const levelDelta = player.position.y - stop.position.y;
      const onLevel = Math.abs(levelDelta) < 3.5;
      const near = metres < STOP_RADIUS && onLevel;
      const wrongLevel = metres < STOP_RADIUS && !onLevel;
      // The engine already checks support below the car every physics step.
      // In particular, zero speed at the top of a bounce is not a parked car.
      const grounded = g.vehicles?.playerVehicle?.state.grounded === true;
      const phase: DrivePhase = !near || !grounded ? 'ahead' : kmh > HOLD_SPEED ? 'brake' : 'holding';
      this.stopped = phase === 'holding' ? this.stopped + g.time.realDt : 0;
      const centered = phase === 'holding' && metres < PRECISION_RADIUS && kmh <= PRECISION_SPEED;
      this.precisionHold = centered ? this.precisionHold + g.time.realDt : 0;
      if (!this.reduceMotion.matches) this.gem.rotation.y = g.time.realElapsed;
      if (this.elapsed > TIME_LIMIT) { this.finish(false, 'Se acabó el tiempo'); return; }
      if (this.stopped >= HOLD) {
        if (this.precisionHold >= PRECISION_SETTLE) this.precision++;
        if (this.next === this.stops.length - 1) { this.finish(true, '¡Prueba del Puerto completada!'); return; }
        if (this.next === 1) this.split = this.elapsed;
        this.go(this.next + 1);
      }
      const clock = this.next === 0 ? 'Inicio sin tiempo' : timer(TIME_LIMIT - this.elapsed);
      const current = this.stops[this.next];
      // A completed non-final stop resets the HUD rather than displaying the previous stop's speed/colour.
      const advanced = current !== stop;
      const cue = !advanced && wrongLevel ? 'El círculo está a otro nivel'
        : !advanced && near && !grounded ? 'Deja que el auto toque el suelo'
        : advanced || phase === 'ahead' ? 'Acércate al círculo'
          : phase === 'brake' ? 'Frena dentro del círculo'
          : metres >= PRECISION_RADIUS ? 'Precisión: centra el auto en el círculo azul'
            : kmh > PRECISION_SPEED ? 'Precisión: frena un poco más'
              : this.precisionHold >= PRECISION_SETTLE ? 'Precisión lista: mantén la parada'
                : 'Mantén el auto detenido para precisión';
      const goalDistance = !advanced && wrongLevel
        ? `${Math.ceil(Math.abs(levelDelta))} m más ${levelDelta > 0 ? 'abajo' : 'arriba'}`
        : `${Math.ceil(advanced ? distance(player.position, current.position) : metres)} m`;
      this.renderFeedback(advanced ? 'ahead' : phase, this.stopped);
      const way = g.navigation?.waypoint;
      const manual = way && !sameWaypoint(way, current.position) ? ' · GPS manual' : '';
      const delta = this.split !== null && this.bestSplit !== null ? Math.round(this.split - this.bestSplit) : null;
      const pace = delta === null ? '' : delta === 0 ? ' · Parcial a ritmo de récord'
        : ` · Parcial ${Math.abs(delta)} s ${delta < 0 ? 'más rápido' : 'más lento'}`;
      const shortcuts = touch ? 'Acciones: GPS o salir' : 'B: GPS · Mayús+B: reiniciar · X: salir';
      this.setText(`Prueba del Puerto · ${this.next + 1}/${this.stops.length} · ${current.label}`,
        `${cue} · ${goalDistance} · ${Math.round(kmh)} km/h · ${clock}${pace}${manual} · ${shortcuts} · Centradas ${this.precision}/${this.stops.length}${this.precisionClaimed ? '' : ' · Bono $75'}`);
    } else {
      const record = this.best === null ? '' : ` · Récord ${timer(this.best)}`;
      this.renderFeedback('ahead', 0, false);
      const recent = this.lastResult
        ? `Último intento ${timer(this.lastResult.time)} · ${this.lastResult.centered}/${this.stops.length} centradas · ` : '';
      this.setText(this.message || 'Prueba del Puerto', `${recent}${touch ? 'Acciones: Desafío de manejo' : 'B: comenzar prueba de conducción'}${record} · Círculo azul: detención de precisión`);
    }
  }

  serialize(): unknown {
    return { best: this.best, precisionClaimed: this.precisionClaimed,
      ...(this.bestSplit === null ? {} : { bestSplit: this.bestSplit }) };
  }
  deserialize(data: unknown): void {
    this.lastResult = null;
    if (this.next >= 0) this.clear();
    const saved = typeof data === 'object' && data !== null ? data as { best?: unknown; bestSplit?: unknown; precisionClaimed?: unknown } : null;
    const best = saved ? saved.best : data; // Old saves stored only the number.
    this.best = typeof best === 'number' && Number.isFinite(best) && best >= 0 && best <= TIME_LIMIT ? best : null;
    const split = saved?.bestSplit;
    this.bestSplit = this.best !== null && typeof split === 'number' && Number.isFinite(split) && split > 0 && split < this.best ? split : null;
    this.precisionClaimed = saved?.precisionClaimed === true;
  }

  dispose(): void {
    if (this.next >= 0) this.clear();
    this.marker.removeFromParent();
    this.panel.remove();
    this.geometry.dispose();
    this.holdRing.dispose();
    this.holdPaint.dispose();
    this.precisionRing.dispose();
    this.readyRing.dispose();
    this.precisionPaint.dispose();
    this.gemGeometry.dispose();
    this.paint.dispose();
  }

  private setText(brief: string, telemetry: string): void {
    if (this.briefing.textContent !== brief) this.briefing.textContent = brief;
    if (this.telemetry.textContent !== telemetry) this.telemetry.textContent = telemetry;
  }

  private renderFeedback(phase: DrivePhase, value: number, active = true): void {
    // Put the precision confirmation where drivers are looking: the road ring.
    // Increased stroke width also distinguishes it without relying on color.
    const ready = active && phase === 'holding' && this.precisionHold >= PRECISION_SETTLE;
    const precisionGeometry = ready ? this.readyRing : this.precisionRing;
    if (this.precisionMarker.geometry !== precisionGeometry) {
      this.precisionMarker.geometry = precisionGeometry;
      this.precisionPaint.color.setHex(ready ? 0xffdf91 : 0x79ddff);
    }
    const color = MARKER_COLORS[phase];
    if (this.paint.color.getHex() !== color) this.paint.color.setHex(color);
    const phaseLabel = active ? phase : 'idle';
    if (this.panel.dataset.phase !== phaseLabel) this.panel.dataset.phase = phaseLabel;
    const hidden = !active || phase !== 'holding';
    if (this.holdProgress.hidden !== hidden) this.holdProgress.hidden = hidden;
    const progress = hidden ? 0 : Math.min(value, HOLD);
    if (this.holdProgress.value !== progress) this.holdProgress.value = progress;
    // RingGeometry uses two triangles (six indices) per angular segment.
    const count = Math.floor(progress / HOLD * HOLD_SEGMENTS) * 6;
    this.holdArc.visible = count > 0;
    if (this.holdRing.drawRange.count !== count) this.holdRing.setDrawRange(0, count);
  }

  private go(index: number): void {
    const prior = this.stops[this.next]?.position;
    const waypoint = this.game.navigation?.waypoint;
    // Keep an explicit player pin. Navigation clears a guided pin on arrival.
    const follow = !prior || !waypoint || sameWaypoint(waypoint, prior);
    if (!follow && waypoint) this.previousWaypoint = { ...waypoint };
    const { position, label } = this.stops[index];
    this.next = index;
    this.stopped = 0;
    this.precisionHold = 0;
    this.marker.position.set(position.x, position.y + .13, position.z);
    this.marker.visible = true;
    this.game.navigation?.addBlip({ id: ID, kind: 'objective', position, label: `Prueba del Puerto · ${label}` });
    if (follow) this.game.navigation?.setWaypoint(position);
  }

  /** Restart the active attempt without scoring it or losing a manual map pin. */
  restart(): void {
    const g = this.game;
    if (this.next < 0 || !g.player.isAlive || !g.player.isMounted || !g.state.vehicle ||
        g.ui?.isModal || g.input.isBlocked || g.state.interior ||
        g.missions?.active || g.state.blips.some(b => b.id === COURIER)) return;
    this.clear();
    this.begin();
  }

  private begin(): void {
    const previous = this.game.navigation?.waypoint;
    this.previousWaypoint = previous ? { ...previous } : null;
    this.elapsed = 0;
    this.split = null;
    this.precision = 0;
    this.go(0);
  }

  private clear(): void {
    const nav = this.game.navigation;
    const point = this.stops[this.next].position;
    const waypoint = nav?.waypoint;
    if (!waypoint || sameWaypoint(waypoint, point)) nav?.setWaypoint(this.previousWaypoint);
    nav?.removeBlip(ID);
    this.previousWaypoint = null;
    this.next = -1;
    this.marker.visible = false;
    this.renderFeedback('ahead', 0, false);
  }

  private finish(success: boolean, message: string): void {
    this.clear();
    this.message = message;
    if (success) {
      this.lastResult = { time: this.elapsed, centered: this.precision };
      const record = this.best === null || this.elapsed < this.best;
      if (record) {
        this.best = this.elapsed;
        this.bestSplit = this.split;
      }
      if (record) this.game.economy?.add(225, 'mission');
      const bonus = !this.precisionClaimed && this.precision === this.stops.length;
      if (bonus) {
        this.precisionClaimed = true;
        this.game.economy?.add(PRECISION_BONUS, 'mission');
      }
      this.game.save.save();
      const reward = [record ? 'Nuevo récord +$225' : '', bonus ? 'Precisión +$75' : ''].filter(Boolean).join(' · ');
      this.game.ui?.notify(reward ? `${message} ${reward}` : message, reward ? 'money' : 'info');
    } else {
      this.game.ui?.notify(message, 'warning');
    }
  }
}

export default { id: 'tikk-driving', priority: PRIORITY.ui + 3, create: (game) => new PortDrive(game) } satisfies SystemModule;

import type { Game } from '../../core/Game';
import type { V3 } from '../../core/entities';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import { VehicleConfig } from '../../systems/vehicles/config';
import { hasVehicleEntryFooting } from '../../systems/vehicles/VehicleEntryAccess';
import { VEHICLE_EXIT_OBSTRUCTED } from '../../systems/vehicles/SafeVehicleExit';
import { nearbyGatePedestrianPermission } from '../../tikk-gate-crossing';
import './touch.css';

const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;
const NONE = -1;
const ENTERING_VEHICLE = 'Subiendo al auto…';
const BRAKE_TO_EXIT = 'Frena para bajar';
const READY_TO_EXIT = 'Ya puedes bajar · toca Bajar';
const CONTEXT_CODES = ['KeyY', 'KeyN', 'KeyK', 'KeyO', 'KeyE', 'KeyU', 'KeyB'] as const;
const CONTEXT_LABELS = { KeyY: 'Hablar', KeyN: 'Abrir despacho', KeyK: 'Revisar punto', KeyO: 'Pedir agua', KeyE: 'Interactuar', KeyU: 'Leer turno', KeyB: 'Iniciar carrera' } as const;

function sameMapPoint(a: V3 | null | undefined, b: V3): boolean {
  return !!a && a.x === b.x && a.y === b.y && a.z === b.z;
}

class Touch implements GameSystem {
  private readonly controller = new AbortController();
  private readonly root = document.createElement('section');
  private readonly play = document.createElement('div');
  private readonly stick = document.createElement('div');
  private readonly thumb = document.createElement('span');
  private readonly stickHint = document.createElement('span');
  private readonly speedReadout = document.createElement('span');
  private readonly headlightReadout = document.createElement('span');
  private speedText = '';
  private readonly lookHint = document.createElement('span');
  private readonly nearby = document.createElement('div');
  private readonly crossingStatus = document.createElement('div');
  private readonly look = document.createElement('div');
  private readonly controls = document.createElement('div');
  private readonly vehicleHint = document.createElement('div');
  private vehicleHintTimer = 0;
  private readonly actions = document.createElement('div');
  private readonly tools = document.createElement('div');
  private readonly modalTools = document.createElement('div');
  private readonly dialogueTools = document.createElement('div');
  private readonly dispatchTools = document.createElement('div');
  private readonly moveKeys = new Set<string>();
  private precisionDrag = false;
  private precisionHeld = false;
  private readonly holds = new Map<number, { code: string; observed: boolean }>();
  private readonly pulses = new Set<string>();
  private readonly coarse = window.matchMedia('(pointer: coarse)');
  private stickId = NONE;
  private lookId = NONE;
  private lookX = 0;
  private lookY = 0;
  private lookGain = 1.65;
  private lookTravel = 0;
  private hasLooked = false;
  private contextCode: (typeof CONTEXT_CODES)[number] | null = null;
  private contextLabel = '';
  private contextTouch: { id: number; x: number; y: number; code: (typeof CONTEXT_CODES)[number]; label: string; cancelled: boolean } | null = null;
  private suppressContextClickUntil = 0;
  private readonly mapPointers = new Map<number, { x: number; y: number }>();
  private mapPinching = false;
  private mapSpan = 0;
  private enabled = false;
  private playing = false;
  private modeButton!: HTMLButtonElement;
  private cameraButton: HTMLButtonElement | null = null;
  private footCameraCenter: HTMLButtonElement | null = null;
  private vehicleButton!: HTMLButtonElement;
  private nearbyButton!: HTMLButtonElement;
  private specialButton!: HTMLButtonElement;
  private sprintButton!: HTMLButtonElement;
  private sprintLockButton!: HTMLButtonElement;
  private sprintLocked = false;
  private acceleratorButton!: HTMLButtonElement;
  private reverseButton!: HTMLButtonElement;
  private vehicleTap: { id: number; x: number; y: number; cancelled: boolean } | null = null;
  private suppressVehicleClickUntil = 0;
  private exitPress: { armed: boolean; seenFixed: boolean; attempts: number; gap: number } | null = null;
  private talkButton!: HTMLButtonElement;
  private shiftReadButton!: HTMLButtonElement;
  private waterButton!: HTMLButtonElement;
  private readonly waterStatus = document.createElement('p');
  private lastTalkHintAt = -Infinity;
  private endDialogueButton!: HTMLButtonElement;
  private lightsButton!: HTMLButtonElement;
  private quickLights!: HTMLButtonElement;
  private hornButton!: HTMLButtonElement;
  private driveButton!: HTMLButtonElement;
  private coastButton!: HTMLButtonElement;
  private leaveCoastButton!: HTMLButtonElement;
  private leaveDriveButton!: HTMLButtonElement;
  private restartDriveButton!: HTMLButtonElement;
  private driveInProgress = false;
  private raceControlShown = true;
  private talkControlShown = true;
  private mounted = false;
  private lastRideMapButton: HTMLButtonElement | null = null;
  private lastRideDistance: HTMLSpanElement | null = null;
  private readonly lastRideKm = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });
  private lastRideRouteButton: HTMLButtonElement | null = null;
  private lastRideDetour: { car: V3; previous: V3 } | null = null;
  private clearRouteButton: HTMLButtonElement | null = null;
  private map: HTMLCanvasElement | null = null;
  private dispatchBoard: HTMLElement | null = null;
  private coastPanel: HTMLElement | null = null;
  private coastCopyTarget: HTMLElement | null = null;
  private coastObserver: MutationObserver | null = null;

  constructor(private readonly game: Game) {}

  init(): void {
    const ui = document.getElementById('ui');
    if (!ui || !this.game.systems.has('player')) return;
    this.root.id = 'tikk-touch';
    this.root.setAttribute('aria-label', 'Controles táctiles');
    this.root.hidden = true;
    this.play.className = 'tikk-touch-play';
    this.stick.className = 'tikk-touch-stick';
    this.stick.setAttribute('aria-label', 'Joystick de movimiento');
    this.thumb.className = 'tikk-touch-thumb';
    this.stickHint.className = 'tikk-touch-stick-hint';
    this.stickHint.textContent = 'Mover';
    this.stickHint.setAttribute('aria-hidden', 'true');
    this.speedReadout.className = 'tikk-touch-speed';
    // A changing display is not a live announcement and does not take focus.
    this.speedReadout.setAttribute('aria-hidden', 'true');
    this.speedReadout.hidden = true;
    this.headlightReadout.className = 'tikk-touch-headlight-status';
    // The Luces switch already exposes its pressed state to assistive technology.
    this.headlightReadout.setAttribute('aria-hidden', 'true');
    this.headlightReadout.hidden = true;
    this.stick.append(this.thumb, this.stickHint, this.speedReadout, this.headlightReadout);
    this.look.className = 'tikk-touch-look';
    this.look.setAttribute('aria-label', 'Arrastra para mirar');
    this.lookHint.className = 'tikk-touch-look-hint';
    this.lookHint.textContent = 'Desliza para mirar';
    this.lookHint.setAttribute('aria-hidden', 'true');
    this.look.append(this.lookHint);
    this.crossingStatus.className = 'tikk-touch-crossing-status';
    this.crossingStatus.setAttribute('role', 'status');
    this.crossingStatus.setAttribute('aria-atomic', 'true');
    this.nearby.className = 'tikk-touch-nearby';
    this.nearby.hidden = true;
    this.nearbyButton = this.button(this.nearby, 'Interactuar');
    this.bindNearbyTap();
    this.controls.className = 'tikk-touch-controls';
    this.vehicleHint.className = 'tikk-touch-vehicle-hint';
    this.vehicleHint.setAttribute('role', 'status');
    this.play.append(this.vehicleHint);
    this.tools.className = 'tikk-touch-tools';
    this.actions.className = 'tikk-touch-actions';
    this.actions.id = 'tikk-touch-actions';
    this.actions.hidden = true;
    this.modalTools.className = 'tikk-touch-tools';
    this.modalTools.hidden = true;
    this.dialogueTools.className = 'tikk-touch-dialogue';
    this.dialogueTools.hidden = true;
    this.dispatchTools.className = 'tikk-touch-tools';
    this.dispatchTools.hidden = true;

    this.vehicleButton = this.button(this.controls, 'Subir');
    this.vehicleButton.classList.add('tikk-touch-vehicle');
    this.bindVehicleTap();
    this.specialButton = this.button(this.controls, 'Saltar');
    this.specialButton.classList.add('tikk-touch-special', 'tikk-touch-pedal');
    this.sprintButton = this.button(this.controls, 'Correr');
    this.sprintButton.title = 'Mantén pulsado mientras mueves el joystick';
    this.bindHold(this.sprintButton, 'ShiftLeft');
    this.acceleratorButton = this.button(this.controls, 'Acelerar');
    this.acceleratorButton.classList.add('tikk-touch-accelerator', 'tikk-touch-pedal');
    this.acceleratorButton.hidden = true;
    this.reverseButton = this.button(this.controls, 'Freno / Reversa');
    this.reverseButton.classList.add('tikk-touch-reverse', 'tikk-touch-pedal');
    this.reverseButton.hidden = true;
    this.reverseButton.setAttribute('aria-label', 'Freno / Reversa');
    this.reverseButton.title = 'Mantén pulsado para frenar; cuando el auto se detenga, sigue pulsando para retroceder';
    this.bindHold(this.acceleratorButton, 'KeyW');
    this.bindHold(this.reverseButton, 'KeyS');
    this.bindHold(this.specialButton, 'Space');
    this.modeButton = this.button(this.tools, 'Acciones', () => this.setActions(this.actions.hidden));
    this.modeButton.setAttribute('aria-controls', this.actions.id);
    this.modeButton.setAttribute('aria-expanded', 'false');
    // Map buttons act directly on the UI: a resize can clear queued input between frames.
    this.button(this.tools, 'Mapa', () => { this.setActions(false); this.game.ui?.setTouchMapOpen?.(true); });
    this.button(this.tools, 'Pausa', () => { this.setActions(false); this.tap('Escape'); });
    if (this.game.systems.has('camera')) this.cameraButton = this.button(this.actions, 'Cambiar vista', () => {
      this.setActions(false);
      if (!this.playing || this.game.input.isBlocked) return;
      const camera = this.game.camera;
      if (!this.mounted) {
        camera.togglePerspective();
        return;
      }
      const car = this.game.vehicles?.playerVehicle;
      if (!car?.isAlive || car.state.wrecked || camera.mode !== 'vehicle') return;
      camera.setOrbit(car.heading + Math.PI, .15);
      camera.snap();
    });
    if (this.cameraButton) {
      this.footCameraCenter = this.button(this.actions, 'Centrar detrás de Dan', () => {
        const g = this.game;
        const firstPerson = g.camera.mode === 'firstPerson';
        if (!this.playing || g.input.isBlocked || g.player.isMounted || !g.player.isAlive ||
            (!firstPerson && g.camera.mode !== 'thirdPerson')) return;
        this.setActions(false);
        // First person looks where the player aimed: level only the vertical tilt.
        if (firstPerson) g.camera.setOrbit(g.camera.yaw, 0);
        else g.camera.setOrbit(g.player.heading + Math.PI, .15);
        g.camera.snap();
      });
      this.footCameraCenter.hidden = true;
    }
    this.sprintLockButton = this.button(this.actions, 'Carrera fija', () => {
      if (!this.playing || this.game.input.isBlocked || this.game.player.isMounted || !this.game.player.isAlive) return;
      this.setSprintLock(!this.sprintLocked);
      this.setActions(false);
    });
    this.sprintLockButton.setAttribute('aria-pressed', 'false');
    this.sprintLockButton.title = 'Corre con un solo dedo; vuelve a tocar para desactivar';
    this.button(this.actions, 'Interactuar', () => this.action('KeyE'));
    this.talkButton = this.button(this.actions, 'Conversar', () => this.tryTalk());
    this.shiftReadButton = this.button(this.actions, 'Leer turno', () => {
      if (this.streetServicePrompt('KeyU')) this.action('KeyU');
    });
    this.shiftReadButton.hidden = true;
    this.waterButton = this.button(this.actions, 'Pedir agua en El Faro', () => {
      if (this.streetServicePrompt('KeyO')) this.action('KeyO');
    });
    this.waterButton.hidden = true;
    this.waterStatus.hidden = true;
    this.waterStatus.className = 'tikk-touch-water-status';
    this.waterStatus.setAttribute('role', 'status');
    this.waterStatus.style.cssText = 'max-width:15rem;margin:0;padding:5px 8px;color:#fff6e5;font-size:12px;line-height:1.35';
    this.actions.append(this.waterStatus);
    this.coastButton = this.button(this.actions, 'Encargo de la Costa', () => this.action('KeyJ'));
    this.leaveCoastButton = this.button(this.actions, 'Salir del encargo', () => this.action('KeyX'));
    this.leaveCoastButton.hidden = true;
    if (this.game.systems.has('tikk-dispatch')) this.button(this.actions, 'Mesa de despacho', () => this.action('KeyN'));
    this.lightsButton = this.button(this.actions, 'Luces', () => {
      if (this.playing && this.mounted) this.game.vehicles?.togglePlayerLights();
    });
    this.hornButton = this.button(this.actions, 'Bocina', () => {
      if (!this.playing || !this.mounted || this.game.input.isBlocked) return;
      this.setActions(false);
      this.game.vehicles?.honkPlayerVehicle();
    });
    this.hornButton.hidden = true;
    this.lightsButton.hidden = true;
    this.lightsButton.setAttribute('aria-pressed', 'false');
    const lightMount = ui.querySelector<HTMLElement>(':scope > .hud') ?? this.play;
    this.quickLights = this.button(lightMount, 'Faros', () => {
      const car = this.game.vehicles?.playerVehicle;
      if (!this.enabled || !this.playing || !this.game.player.isMounted || this.game.input.isBlocked ||
          !car?.isAlive || car.state.wrecked || (this.game.world?.night01 ?? 0) < .25) return;
      this.game.vehicles?.togglePlayerLights();
    });
    this.quickLights.classList.add('tikk-touch-quick-lights');
    this.quickLights.hidden = true;
    this.quickLights.setAttribute('aria-pressed', 'false');
    this.driveButton = this.button(this.actions, 'Desafío de manejo', () => this.action('KeyB'));
    this.leaveDriveButton = this.button(this.actions, 'Salir de la prueba', () => this.action('KeyX'));
    this.leaveDriveButton.hidden = true;
    this.restartDriveButton = this.button(this.actions, 'Reiniciar prueba', () => {
      this.setActions(false);
      if (!this.playing || !this.mounted || this.game.input.isBlocked ||
          !this.game.systems.has('tikk-driving')) return;
      const drive = this.game.systems.get('tikk-driving') as GameSystem & { restart?: () => void };
      drive?.restart?.();
    });
    this.restartDriveButton.hidden = true;
    this.button(this.modalTools, 'Alejar', () => this.mapZoom(1));
    this.button(this.modalTools, 'Acercar', () => this.mapZoom(-1));
    this.button(this.modalTools, 'Cerrar mapa', () => this.game.ui?.setTouchMapOpen?.(false));
    if (this.game.ui?.recenterMap) {
      this.button(this.modalTools, 'Volver a Dan', () => this.game.ui?.recenterMap?.())
        .classList.add('tikk-touch-map-center');
    }
    if (this.game.navigation) {
      const clearRoute = this.button(this.modalTools, 'Quitar ruta GPS', () => {
        const nav = this.game.navigation;
        if (this.map?.closest<HTMLElement>('.fullmap')?.hidden !== false || !nav?.waypoint) return;
        nav.setWaypoint(null);
        this.game.audio.play('ui.back');
      });
      clearRoute.classList.add('tikk-touch-map-clear');
      clearRoute.hidden = true;
      this.clearRouteButton = clearRoute;
    }
    if (this.game.ui?.centerMapAt) {
      const button = this.button(this.modalTools, 'Ver último auto', () => {
        if (this.map?.closest<HTMLElement>('.fullmap')?.hidden !== false) return;
        const last = this.game.state.blips.find(b => b.kind === 'lastRide');
        if (last) this.game.ui?.centerMapAt?.(last.position);
      });
      button.classList.add('tikk-touch-map-last-ride');
      button.setAttribute('aria-label', 'Ver último auto');
      const distance = document.createElement('span');
      distance.id = 'tikk-last-ride-distance';
      button.setAttribute('aria-describedby', distance.id);
      button.append(distance);
      this.lastRideDistance = distance;
      button.hidden = true;
      this.lastRideMapButton = button;
      const route = this.button(this.modalTools, 'GPS al último auto', () => {
        if (this.map?.closest<HTMLElement>('.fullmap')?.hidden !== false) return;
        const last = this.game.state.blips.find(b => b.kind === 'lastRide');
        const nav = this.game.navigation;
        if (!last || !nav) return;
        const current = nav.waypoint;
        if (sameMapPoint(current, last.position)) {
          const detour = this.lastRideDetour;
          this.lastRideDetour = null;
          nav.setWaypoint(detour && sameMapPoint(current, detour.car) ? detour.previous : null);
          this.game.audio.play('ui.back');
          return;
        }
        const car = { ...last.position };
        // Navigation reuses its mutable waypoint vector; remember value snapshots.
        this.lastRideDetour = current ? { car, previous: { ...current } } : null;
        nav.setWaypoint(car);
        this.game.audio.play('ui.map.pin');
      });
      route.title = 'Marca o quita la ruta GPS al último auto';
      route.classList.add('tikk-touch-map-last-route');
      route.hidden = true;
      this.lastRideRouteButton = route;
    }
    this.endDialogueButton = this.button(this.dialogueTools, 'Terminar charla', () => {
      const ui = this.game.ui;
      if (!ui?.isModal && ui?.dialogue.atOwnPace) ui.dialogue.hide();
    });
    this.endDialogueButton.hidden = true;
    this.button(this.dialogueTools, 'Continuar diálogo', () => this.tap('Space'));
    this.button(this.dispatchTools, 'Cerrar despacho', () => this.tap('KeyN'));

    this.play.append(this.look, this.stick, this.controls, this.tools, this.actions, this.nearby, this.crossingStatus);
    this.root.append(this.play, this.modalTools, this.dialogueTools, this.dispatchTools);
    ui.append(this.root);

    this.bindDrag(this.stick, 'stick');
    this.bindDrag(this.look, 'look');
    this.map = ui.querySelector<HTMLCanvasElement>('.fullmap canvas');
    this.dispatchBoard = ui.querySelector<HTMLElement>('#tikk-dispatch');
    this.coastPanel = ui.querySelector<HTMLElement>('#tikk-coast-run');
    if (this.coastPanel) {
      // Presentation only: leave the coast module's labels and actions unchanged.
      this.coastObserver = new MutationObserver(() => this.refreshCoastCopy());
      this.coastObserver.observe(this.coastPanel, { childList: true, characterData: true, subtree: true });
    }
    if (this.map) this.bindMap(this.map);
    const signal = this.controller.signal;
    window.addEventListener('blur', () => this.reset(), { signal });
    // Rotation can resize an iframe without dispatching pointercancel to its current capture.
    this.updateLookGain();
    window.addEventListener('resize', () => {
      this.updateLookGain();
      if (this.enabled) this.reset();
    }, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') this.reset();
    }, { signal });
    this.coarse.addEventListener('change', () => this.refreshEnabled(), { signal });
    this.refreshEnabled();
    this.update();
  }

  fixedUpdate(): void {
    if (this.exitPress?.armed && !this.exitPress.seenFixed) {
      // Vehicle controls already ran this substep. Don't let the same touch trigger twice.
      this.exitPress.seenFixed = true;
      this.game.input.consume('KeyF');
    }
  }

  update(): void {
    this.finishExitFrame();
    // Taps go through beginFrame and all consumers before this last system clears them.
    for (const code of this.pulses) this.game.input.release(code);
    this.pulses.clear();
    for (const press of this.holds.values()) press.observed = true;
    if (!this.enabled) return;
    if (this.vehicleHint.textContent === ENTERING_VEHICLE && !this.game.vehicles?.entryPending) this.clearVehicleHint();
    const view = this.game.ui;
    const inMap = this.map?.closest<HTMLElement>('.fullmap')?.hidden === false;
    const dialogue = Boolean(!view?.isModal && view?.dialogue.active);
    const inDispatch = this.dispatchBoard?.hidden === false;
    const ready = !view?.isModal && !this.game.input.isBlocked && !dialogue && !inDispatch;
    if (this.playing && !ready) this.reset();
    this.playing = ready;
    this.play.hidden = !ready;
    this.modalTools.hidden = !inMap;
    const hideClearRoute = !inMap || !this.game.navigation?.waypoint;
    if (this.clearRouteButton && this.clearRouteButton.hidden !== hideClearRoute) {
      this.clearRouteButton.hidden = hideClearRoute;
    }
    const lastRide = inMap || this.lastRideDetour ? this.game.state.blips.find(b => b.kind === 'lastRide') : undefined;
    const detour = this.lastRideDetour;
    // Recapturing a manual destination or losing the car invalidates the old detour.
    if (detour && (!sameMapPoint(lastRide?.position, detour.car) ||
        !sameMapPoint(this.game.navigation?.waypoint, detour.car))) this.lastRideDetour = null;
    const hideLastRide = !inMap || !lastRide;
    const lastRoute = this.lastRideRouteButton;
    if (lastRoute) {
      const nav = this.game.navigation;
      const hideLastRoute = hideLastRide || !nav;
      if (lastRoute.hidden !== hideLastRoute) lastRoute.hidden = hideLastRoute;
      if (!hideLastRoute && lastRide) {
        const pin = nav?.waypoint;
        const active = sameMapPoint(pin, lastRide.position);
        if (lastRoute.getAttribute('aria-pressed') !== String(active)) lastRoute.setAttribute('aria-pressed', String(active));
        const label = active && this.lastRideDetour ? 'Volver al GPS anterior' : 'GPS al último auto';
        if (lastRoute.textContent !== label) lastRoute.textContent = label;
      }
    }
    if (this.lastRideMapButton && this.lastRideMapButton.hidden !== hideLastRide) {
      this.lastRideMapButton.hidden = hideLastRide;
    }
    if (!hideLastRide && lastRide && this.lastRideDistance) {
      const p = this.game.player.position;
      const meters = Math.round(Math.hypot(p.x - lastRide.position.x, p.z - lastRide.position.z));
      const distance = meters < 1000 ? `${meters} m` : `${this.lastRideKm.format(meters / 1000)} km`;
      const label = Number.isFinite(meters) ? `${distance} en línea recta` : '';
      if (this.lastRideDistance.textContent !== label) this.lastRideDistance.textContent = label;
    }
    this.dialogueTools.hidden = !dialogue;
    this.endDialogueButton.hidden = !dialogue || !view?.dialogue.atOwnPace;
    this.dispatchTools.hidden = !inDispatch;
    if (this.mounted !== this.game.player.isMounted) {
      // Do not carry a walking direction, a pedal or a gesture into a different drive mode.
      this.reset();
      this.mounted = this.game.player.isMounted;
      this.play.classList.toggle('is-driving', this.mounted);
      this.acceleratorButton.hidden = !this.mounted;
      this.reverseButton.hidden = !this.mounted;
      this.sprintButton.hidden = this.mounted;
      this.sprintLockButton.hidden = this.mounted;
      this.vehicleButton.textContent = this.mounted ? 'Bajar' : 'Subir';
      if (this.cameraButton) this.cameraButton.textContent = this.mounted ? 'Centrar cámara' : 'Cambiar vista';
      this.specialButton.textContent = this.mounted ? 'Freno de mano' : 'Saltar';
      this.stickHint.textContent = this.mounted ? 'Girar' : 'Mover';
      this.stick.setAttribute('aria-label', this.mounted ? 'Volante táctil: gira a izquierda o derecha' : 'Joystick de movimiento');
    }
    if (!this.actions.hidden) {
      this.refreshVehicleActions();
      this.refreshStreetServices();
    }
    const car = ready && this.mounted ? this.game.vehicles?.playerVehicle : null;
    const speed = car?.isAlive ? car.state : null;
    this.showPedalFeedback(Boolean(speed));
    this.setPrecisionWalk(ready && !this.mounted && this.precisionDrag &&
      !this.game.input.isDown('ShiftLeft') && !this.game.input.isDown('ShiftRight'));
    const hint = this.vehicleHint.textContent;
    if (speed && (hint === BRAKE_TO_EXIT || hint === READY_TO_EXIT)) {
      // Update feedback only; slowing down never dismounts automatically.
      const nextHint = this.exitWouldHurt() ? BRAKE_TO_EXIT : READY_TO_EXIT;
      if (hint !== nextHint) this.vehicleHint.textContent = nextHint;
    }
    const hideSpeed = !speed;
    if (this.speedReadout.hidden !== hideSpeed) this.speedReadout.hidden = hideSpeed;
    if (speed) {
      const reverse = speed.forwardSpeed < -.35;
      const text = (reverse ? 'R ' : '') + Math.round(speed.speedMs * 3.6) + ' km/h';
      if (this.speedText !== text) {
        this.speedText = this.speedReadout.textContent = text;
        this.speedReadout.classList.toggle('is-reversing', reverse);
      }
    }
    const showHeadlights = Boolean(speed && !speed.wrecked && (this.game.world?.night01 ?? 0) >= .25);
    if (this.quickLights.hidden === showHeadlights) this.quickLights.hidden = !showHeadlights;
    if (this.headlightReadout.hidden === showHeadlights) this.headlightReadout.hidden = !showHeadlights;
    if (showHeadlights && speed) {
      const pressed = String(speed.lightsOn);
      if (this.quickLights.getAttribute('aria-pressed') !== pressed) this.quickLights.setAttribute('aria-pressed', pressed);
      const label = speed.lightsOn ? 'Faros sí' : 'Faros no';
      if (this.headlightReadout.textContent !== label) {
        this.headlightReadout.textContent = label;
        this.headlightReadout.classList.toggle('is-unlit', !speed.lightsOn);
      }
    }
    // Integrating a subset of features must not expose inert shortcuts.
    const coastActive = this.game.state.blips.some(b => b.id === 'tikk-coast-run');
    const coastLabel = coastActive ? 'Retomar GPS del encargo' : 'Encargo de la Costa';
    if (this.coastButton.textContent !== coastLabel) this.coastButton.textContent = coastLabel;
    if (this.leaveCoastButton.hidden === coastActive) this.leaveCoastButton.hidden = !coastActive;
    const talk = this.game.systems.has('tikk-residents');
    const hasPortDrive = this.game.systems.has('tikk-driving');
    const race = this.mounted && (hasPortDrive || this.game.systems.has('tikk-drive'));
    const active = race && hasPortDrive && this.game.state.blips.some(b => b.id === 'tikk-driving-run');
    if (this.driveInProgress !== active) {
      this.driveInProgress = active;
      this.driveButton.textContent = active ? 'Retomar GPS de la prueba' : 'Desafío de manejo';
      this.leaveDriveButton.hidden = !active;
      this.restartDriveButton.hidden = !active;
    }
    if (this.talkControlShown !== talk) this.talkButton.hidden = !(this.talkControlShown = talk);
    if (this.raceControlShown !== race) this.driveButton.hidden = !(this.raceControlShown = race);
    this.refreshNearby(ready);
    const crossing = ready && this.actions.hidden && this.game.player.isAlive && !this.game.player.isMounted && this.game.state.interior === null
      ? nearbyGatePedestrianPermission(this.game, this.game.player.position) : null;
    const text = crossing === null ? '' : 'Semáforo peatonal · ' + (crossing ? 'Verde' : 'Rojo');
    if (this.crossingStatus.textContent !== text) {
      this.crossingStatus.textContent = text;
      this.crossingStatus.classList.toggle('is-open', crossing === true);
    }
  }

  dispose(): void {
    this.reset();
    this.controller.abort();
    this.coastObserver?.disconnect();
    if (this.coastCopyTarget) delete this.coastCopyTarget.dataset.tikkTouchCopy;
    this.quickLights?.remove();
    this.root.remove();
    document.documentElement.classList.remove('tikk-touch-mode', 'tikk-touch-nearby-mode');
  }

  private refreshEnabled(): void {
    const flag = this.game.params.get('touch');
    this.enabled = flag === '1' || (flag !== '0' && this.coarse.matches);
    if (!this.enabled) {
      this.reset();
      this.quickLights.hidden = true;
      this.refreshNearby(false);
    }
    this.root.hidden = !this.enabled;
    document.documentElement.classList.toggle('tikk-touch-mode', this.enabled);
    this.refreshCoastCopy();
  }

  private refreshCoastCopy(): void {
    // The original panel is text-only; versions with a guide put the label in its first child.
    const panel = this.coastPanel;
    const next = panel ? (panel.firstElementChild instanceof HTMLElement ? panel.firstElementChild : panel) : null;
    if (this.coastCopyTarget && this.coastCopyTarget !== next) delete this.coastCopyTarget.dataset.tikkTouchCopy;
    this.coastCopyTarget = next;
    if (!next) return;
    const original = next.textContent ?? '';
    const touchCopy = original
      .replace(/^J\s*·\s*Empezar Encargo de la Costa$/i, 'Encargo de la Costa · Abre Acciones')
      .replace(/\s*·\s*J:\s*mostrar ruta\b/gi, '')
      .replace(/\bJ para iniciar\.?/gi, 'Pulsa Iniciar encargo.')
      .replace(/\bJ para repetir\b/gi, 'Repite desde Acciones');
    if (this.enabled && touchCopy !== original) {
      if (next.dataset.tikkTouchCopy !== touchCopy) next.dataset.tikkTouchCopy = touchCopy;
    } else if (next.dataset.tikkTouchCopy !== undefined) delete next.dataset.tikkTouchCopy;
  }

  private bindNearbyTap(): void {
    const signal = this.controller.signal;
    const btn = this.nearbyButton;
    btn.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || !this.playing || !this.contextCode || this.contextTouch) return;
      this.contextTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, code: this.contextCode, label: this.contextLabel, cancelled: false };
    }, { signal });
    btn.addEventListener('pointermove', e => {
      const start = this.contextTouch;
      if (start?.id === e.pointerId && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 14) start.cancelled = true;
    }, { signal });
    btn.addEventListener('pointerup', e => {
      const start = this.contextTouch;
      if (e.pointerType !== 'touch' || start?.id !== e.pointerId) return;
      this.contextTouch = null;
      // Touch UAs do not always synthesize a click after a recent swipe or viewport rotation.
      // Ignore any duplicate trusted click, but keep keyboard and mouse activation.
      this.suppressContextClickUntil = performance.now() + 450;
      const r = btn.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!start.cancelled && inside && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 14 &&
          this.playing && this.contextCode === start.code && this.contextLabel === start.label &&
          this.nearbyLabel(start.code) === start.label) this.action(start.code);
    }, { signal });
    const cancel = (e: PointerEvent): void => {
      if (this.contextTouch?.id !== e.pointerId) return;
      // Capture can be lost before an outside release reaches this button.
      this.contextTouch = null;
      this.suppressContextClickUntil = performance.now() + 450;
    };
    for (const event of ['pointercancel', 'lostpointercapture'] as const) btn.addEventListener(event, cancel, { signal });
    btn.addEventListener('click', e => {
      const pointer = e instanceof PointerEvent ? e.pointerType : '';
      if (performance.now() < this.suppressContextClickUntil &&
          (pointer === 'touch' || (!pointer && e.detail !== 0))) return;
      if (this.playing && this.contextCode) this.action(this.contextCode);
    }, { signal });
  }

  private nearbyLabel(code: (typeof CONTEXT_CODES)[number]): string {
    if (code === 'KeyY' || code === 'KeyK' || code === 'KeyU' || code === 'KeyO') {
      return this.game.state.prompts.find(p => p.key === code)?.text || CONTEXT_LABELS[code];
    }
    return CONTEXT_LABELS[code];
  }

  private refreshNearby(ready: boolean): void {
    const prompts = this.game.state.prompts;
    const code = ready && this.actions.hidden
      ? CONTEXT_CODES.find(key => prompts.some(p => p.key === key)) ?? null
      : null;
    if (this.contextCode !== code) {
      this.contextTouch = null;
      this.contextCode = code;
      this.nearby.hidden = !code;
      document.documentElement.classList.toggle('tikk-touch-nearby-mode', Boolean(code));
    }
    const label = code ? this.nearbyLabel(code) : '';
    if (this.contextLabel !== label) {
      this.contextLabel = label;
      if (label) this.nearbyButton.textContent = label;
    }
  }

  private updateLookGain(): void {
    // Normalize to the short edge so portrait and landscape keep comparable drag sensitivity.
    const shortEdge = Math.max(1, Math.min(window.innerWidth, window.innerHeight));
    this.lookGain = Math.max(1.4, Math.min(2.7, 680 / shortEdge));
  }

  private button(parent: HTMLElement, label: string, cb?: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (cb) button.addEventListener('click', cb, { signal: this.controller.signal });
    parent.append(button);
    return button;
  }

  private tap(code: string): void {
    this.game.input.hold(code);
    this.pulses.add(code);
  }

  private bindVehicleTap(): void {
    const button = this.vehicleButton;
    const signal = this.controller.signal;
    button.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || !this.playing || this.vehicleTap) return;
      this.vehicleTap = { id: e.pointerId, x: e.clientX, y: e.clientY, cancelled: false };
    }, { signal });
    button.addEventListener('pointermove', e => {
      const start = this.vehicleTap;
      if (start?.id === e.pointerId && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 14) start.cancelled = true;
    }, { signal });
    button.addEventListener('pointerup', e => {
      const start = this.vehicleTap;
      if (e.pointerType !== 'touch' || start?.id !== e.pointerId) return;
      this.vehicleTap = null;
      this.suppressVehicleClickUntil = performance.now() + 450;
      const box = button.getBoundingClientRect();
      if (!start.cancelled && e.clientX >= box.left && e.clientX <= box.right &&
          e.clientY >= box.top && e.clientY <= box.bottom &&
          Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 14) this.useVehicle();
    }, { signal });
    const cancel = (e: PointerEvent): void => {
      if (this.vehicleTap?.id !== e.pointerId) return;
      // Capture can be lost before an outside release reaches this button.
      this.vehicleTap = null;
      this.suppressVehicleClickUntil = performance.now() + 450;
    };
    for (const event of ['pointercancel', 'lostpointercapture'] as const) button.addEventListener(event, cancel, { signal });
    button.addEventListener('click', e => {
      const pointer = e instanceof PointerEvent ? e.pointerType : '';
      if (performance.now() < this.suppressVehicleClickUntil &&
          (pointer === 'touch' || (!pointer && e.detail !== 0))) return;
      this.useVehicle();
    }, { signal });
  }

  private useVehicle(): void {
    if (!this.playing || this.game.input.isBlocked || !this.game.player.isAlive) return;
    if (!this.game.player.isMounted) {
      if (!hasVehicleEntryFooting(this.game.player.velocity.y)) {
        this.showVehicleHint('Pisa suelo firme para subir.');
        return;
      }
      const vehicles = this.game.vehicles;
      if (!vehicles) return;
      if (vehicles.enterNearest()) {
        if (vehicles.entryPending && this.vehicleHint.textContent !== ENTERING_VEHICLE) {
          this.clearVehicleHint();
          this.vehicleHint.textContent = ENTERING_VEHICLE;
        }
      } else this.showVehicleHint(this.game.state.interior === null
        ? 'Acércate a un auto para subir.'
        : 'No puedes subir a un auto aquí.');
      return;
    }
    // Bajar is the safe mobile action; keyboard bail-out stays unchanged.
    if (this.exitWouldHurt()) {
      this.clearExitPress();
      this.showVehicleHint(BRAKE_TO_EXIT);
      return;
    }
    this.clearVehicleHint();
    if (!this.exitPress) {
      // Respect the same engine exit checks as the keyboard path.
      this.exitPress = { armed: true, seenFixed: false, attempts: 1, gap: 0 };
      this.game.input.hold('KeyF');
    }
  }

  private showVehicleHint(text: string): void {
    window.clearTimeout(this.vehicleHintTimer);
    this.vehicleHint.textContent = text;
    this.vehicleHint.toggleAttribute('data-exit-obstructed', text === VEHICLE_EXIT_OBSTRUCTED);
    this.vehicleHintTimer = window.setTimeout(() => this.clearVehicleHint(), 3200);
  }

  private clearVehicleHint(): void {
    window.clearTimeout(this.vehicleHintTimer);
    this.vehicleHintTimer = 0;
    this.vehicleHint.removeAttribute('data-exit-obstructed');
    if (this.vehicleHint.textContent) this.vehicleHint.textContent = '';
  }

  private exitWouldHurt(): boolean {
    const speed = this.game.vehicles?.playerVehicle?.state.speedMs ?? 0;
    return speed > VehicleConfig.interaction.exitDamageSpeed;
  }

  private finishExitFrame(): void {
    const press = this.exitPress;
    if (!press) return;
    if (!this.playing || !this.game.player.isMounted || this.game.input.isBlocked) {
      this.clearExitPress();
      return;
    }
    if (press.armed) {
      this.game.input.release('KeyF');
      if (press.seenFixed || press.attempts >= 5) {
        if (press.seenFixed && this.game.state.prompts.some(p => (p.key === 'F' || p.key === 'KeyF') && p.text === VEHICLE_EXIT_OBSTRUCTED)) {
          this.showVehicleHint(VEHICLE_EXIT_OBSTRUCTED);
        }
        this.exitPress = null;
        return;
      }
      // Render can outpace physics. Reissue one fresh edge after a neutral frame (or
      // two, on alternating attempts, to avoid synchronizing to the same no-tick frame).
      press.armed = false;
      press.gap = press.attempts % 2 ? 2 : 1;
    } else if (--press.gap === 0) {
      if (this.exitWouldHurt()) {
        this.clearExitPress();
        this.showVehicleHint(BRAKE_TO_EXIT);
        return;
      }
      press.attempts++;
      press.armed = true;
      this.game.input.hold('KeyF');
    }
  }

  private clearExitPress(): void {
    if (this.exitPress?.armed) this.game.input.release('KeyF');
    this.exitPress = null;
  }

  private tryTalk(): void {
    this.setActions(false);
    const g = this.game;
    if (!this.playing || g.input.isBlocked || !g.player.isAlive) return;
    const hint = g.player.isMounted ? 'Baja del auto para conversar.'
      : g.missions?.active ? 'Termina la misión para conversar.'
        : g.state.prompts.some(p => p.key === 'KeyY') ? '' : 'Acércate a un vecino para conversar.';
    if (!hint) {
      this.tap('KeyY');
      return;
    }
    const now = performance.now();
    if (now - this.lastTalkHintAt < 1500) return;
    this.lastTalkHintAt = now;
    g.ui?.notify(hint);
  }

  private action(code: string): void {
    this.setActions(false);
    this.tap(code);
  }

  private setActions(open: boolean): void {
    this.actions.hidden = !open;
    this.modeButton?.setAttribute('aria-expanded', String(open));
    if (open) {
      this.refreshVehicleActions();
      this.refreshStreetServices();
      this.refreshNearby(false);
    }
  }

  private streetServicePrompt(key: 'KeyU' | 'KeyO'): string | null {
    const g = this.game;
    return this.playing && !g.input.isBlocked && !g.player.isMounted && g.player.isAlive
      ? g.state.prompts.find(p => p.key === key)?.text ?? null : null;
  }

  private refreshStreetServices(): void {
    const port = this.game.systems.has('tikk-port')
      ? this.game.systems.get('tikk-port') as GameSystem & { waterStatus?: string | null } : null;
    const status = this.playing && !this.game.input.isBlocked && !this.game.player.isMounted
      ? port?.waterStatus ?? '' : '';
    this.waterStatus.hidden = !status;
    if (this.waterStatus.textContent !== status) this.waterStatus.textContent = status;
    for (const [key, button] of [['KeyU', this.shiftReadButton], ['KeyO', this.waterButton]] as const) {
      const label = this.streetServicePrompt(key);
      button.hidden = !label;
      if (label && button.textContent !== label) button.textContent = label;
    }
  }

  private refreshVehicleActions(): void {
    if (this.footCameraCenter) {
      const g = this.game;
      const firstPerson = g.camera.mode === 'firstPerson';
      this.footCameraCenter.hidden = g.player.isMounted || !g.player.isAlive ||
        (!firstPerson && g.camera.mode !== 'thirdPerson');
      const label = firstPerson ? 'Nivelar vista' : 'Centrar detrás de Dan';
      if (this.footCameraCenter.textContent !== label) this.footCameraCenter.textContent = label;
    }
    const car = this.game.player.isMounted ? this.game.vehicles?.playerVehicle : null;
    this.lightsButton.hidden = !car || !car.isAlive || car.state.wrecked;
    this.hornButton.hidden = this.lightsButton.hidden;
    if (car && !this.lightsButton.hidden) {
      const pressed = String(car.state.lightsOn);
      if (this.lightsButton.getAttribute('aria-pressed') !== pressed) this.lightsButton.setAttribute('aria-pressed', pressed);
    }
  }

  private bindHold(el: HTMLButtonElement, code: string): void {
    const signal = this.controller.signal;
    el.addEventListener('pointerdown', e => {
      if (!this.playing || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (this.holds.has(e.pointerId)) return;
      if (this.mounted && code === 'KeyW' && this.pulses.has('KeyS')) return;
      for (const [id, press] of this.holds) {
        if (e.pointerType !== 'touch') return;
        if (!this.mounted) {
          // Keep sprint and jump independent, just like on keyboard.
          if ((code === 'ShiftLeft' && press.code === 'Space') ||
              (code === 'Space' && press.code === 'ShiftLeft')) continue;
          return;
        }
        // Mounted handbrake is independent; throttle and service brake still share one slot.
        if ((code === 'Space') !== (press.code === 'Space')) continue;
        if (code !== 'KeyS' || press.code !== 'KeyW') return;
        // Do not revive the accelerator automatically when the brake is released.
        this.holds.delete(id);
        this.game.input.release('KeyW');
      }
      if (this.mounted && code === 'KeyS' && this.pulses.delete('KeyW')) this.game.input.release('KeyW');
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      // Transfer a pending tap to this held pointer instead of releasing it at frame end.
      this.pulses.delete(code);
      this.holds.set(e.pointerId, { code, observed: false });
      this.game.input.hold(code);
    }, { signal });
    const release = (e: PointerEvent): void => {
      const press = this.holds.get(e.pointerId);
      if (press?.code !== code) return;
      this.holds.delete(e.pointerId);
      if (!press.observed && e.type === 'pointerup') this.tap(code);
      else this.game.input.release(code);
    };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(event, release, { signal });
    el.addEventListener('click', e => {
      if (e.detail !== 0 || !this.playing) return;
      // Keyboard and assistive activations share the pedals' pointer priority.
      // Do not pulse a held key; the pulse cleanup would release its other owner.
      for (const [id, press] of this.holds) {
        if (press.code === code) return;
        if (!this.mounted || (code === 'Space') !== (press.code === 'Space')) continue;
        if (code !== 'KeyS' || press.code !== 'KeyW') return;
        this.holds.delete(id);
        this.game.input.release('KeyW');
      }
      if (this.mounted && code === 'KeyW' && this.pulses.has('KeyS')) return;
      if (this.mounted && code === 'KeyS' && this.pulses.delete('KeyW')) this.game.input.release('KeyW');
      this.tap(code);
    }, { signal });
  }

  private bindDrag(el: HTMLElement, mode: 'stick' | 'look'): void {
    const signal = this.controller.signal;
    el.addEventListener('pointerdown', e => {
      if (!this.playing || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (mode === 'stick' ? this.stickId !== NONE : this.lookId !== NONE) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      if (mode === 'stick') {
        this.stickId = e.pointerId;
        this.stick.classList.add('is-active');
        this.steer(e.clientX, e.clientY);
      } else {
        this.lookId = e.pointerId;
        this.lookX = e.clientX;
        this.lookY = e.clientY;
        this.look.classList.add('is-active');
      }
    }, { signal });
    el.addEventListener('pointermove', e => {
      if (!this.playing) return;
      if (mode === 'stick' && e.pointerId === this.stickId) this.steer(e.clientX, e.clientY);
      if (mode === 'look' && e.pointerId === this.lookId) {
        const dx = e.clientX - this.lookX, dy = e.clientY - this.lookY;
        this.game.input.look(dx * this.lookGain, dy * this.lookGain * .88);
        if (!this.hasLooked) {
          this.lookTravel += Math.hypot(dx, dy);
          this.hasLooked = this.lookTravel >= 20;
          this.lookHint.hidden = this.hasLooked;
        }
        this.lookX = e.clientX;
        this.lookY = e.clientY;
      }
    }, { signal });
    const finish = (e: PointerEvent): void => {
      if (mode === 'stick' && this.stickId === e.pointerId) {
        this.stickId = NONE;
        this.clearMovement();
      }
      if (mode === 'look' && this.lookId === e.pointerId) {
        this.lookId = NONE;
        this.look.classList.remove('is-active');
      }
    };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(event, finish, { signal });
  }

  private steer(x: number, y: number): void {
    const rect = this.stick.getBoundingClientRect();
    const radius = Math.max(20, rect.width * .36);
    const dx = x - rect.left - rect.width / 2;
    const dy = this.mounted ? 0 : y - rect.top - rect.height / 2;
    const length = Math.hypot(dx, dy);
    const scale = length > radius ? radius / length : 1;
    this.thumb.style.translate = `${dx * scale}px ${dy * scale}px`;
    // Enter movement at 25%, but keep it until the thumb returns below 17%.
    // This prevents jitter from stuttering at the edge when walking or steering.
    const inside = length < radius * (this.moveKeys.size ? .17 : .25);
    if (this.mounted) {
      const travel = Math.min(1, Math.abs(dx) / radius);
      this.game.input.touchVehicleSteer = inside ? 0 : Math.sign(dx) * Math.max(0, (travel - .17) / .83);
    }
    // Short drags use the engine's existing precise walk; full travel stays unchanged.
    // Separate thresholds avoid speed flicker as the thumb wavers at their boundary.
    this.precisionDrag = !this.mounted && !inside && length < radius * (this.precisionDrag ? .67 : .55);
    // Keep the existing eight-way control, but don't toggle a second axis
    // on every tiny heading change between a cardinal and a diagonal.
    const axes = [-dy, -dx, dy, dx];
    for (const [i, key] of MOVE.entries()) {
      const held = this.moveKeys.has(key);
      const threshold = length * (held ? .34 : .44);
      const desired = !inside && axes[i] > threshold;
      if (desired && !held) {
        this.moveKeys.add(key);
        this.game.input.hold(key);
      } else if (!desired && this.moveKeys.delete(key)) this.game.input.release(key);
    }
  }

  private setPrecisionWalk(walk: boolean): void {
    if (this.precisionHeld === walk) return;
    this.precisionHeld = walk;
    if (walk) this.game.input.hold('AltLeft');
    else this.game.input.release('AltLeft');
  }

  private clearMovement(): void {
    this.game.input.touchVehicleSteer = null;
    this.precisionDrag = false;
    this.setPrecisionWalk(false);
    for (const code of this.moveKeys) this.game.input.release(code);
    this.moveKeys.clear();
    this.thumb.style.translate = '';
    this.stick.classList.remove('is-active');
  }

  private bindMap(canvas: HTMLCanvasElement): void {
    const signal = this.controller.signal;
    const dispatch = (target: EventTarget, type: string, x: number, y: number): void => {
      target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }));
    };
    const span = (): { x: number; y: number; distance: number } => {
      const [a, b] = this.mapPointers.values();
      if (!a || !b) return { x: 0, y: 0, distance: 0 };
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    canvas.addEventListener('pointerdown', e => {
      if (!this.enabled || e.pointerType === 'mouse') return;
      e.preventDefault();
      if (this.mapPointers.has(e.pointerId) || this.mapPointers.size >= 2) return;
      this.mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
      if (this.mapPointers.size === 2) {
        // A pinch is never a click, even when one finger lifts before the other.
        this.mapPinching = true;
        this.mapSpan = span().distance;
        this.game.ui?.cancelTouchMapDrag?.();
      } else if (!this.mapPinching) dispatch(canvas, 'mousedown', e.clientX, e.clientY);
    }, { signal });
    canvas.addEventListener('pointermove', e => {
      const point = this.mapPointers.get(e.pointerId);
      if (!point) return;
      point.x = e.clientX;
      point.y = e.clientY;
      if (!this.mapPinching) {
        dispatch(window, 'mousemove', point.x, point.y);
      } else if (this.mapPointers.size === 2) {
        const { x, y, distance } = span();
        if (distance >= 8 && this.mapSpan >= 8) this.game.ui?.pinchTouchMap?.(x, y, distance / this.mapSpan);
        this.mapSpan = distance;
      }
    }, { signal });
    const end = (e: PointerEvent): void => {
      const point = this.mapPointers.get(e.pointerId);
      if (!point) return;
      this.mapPointers.delete(e.pointerId);
      if (!this.mapPinching) {
        if (e.type === 'pointerup') dispatch(window, 'mouseup', point.x, point.y);
        else this.game.ui?.cancelTouchMapDrag?.();
      }
      if (!this.mapPointers.size) {
        this.mapPinching = false;
        this.mapSpan = 0;
      }
    };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(event, end, { signal });
  }

  private mapZoom(direction: number): void {
    if (!this.map) return;
    const rect = this.map.getBoundingClientRect();
    this.map.dispatchEvent(new WheelEvent('wheel', {
      clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2, deltaY: direction, cancelable: true,
    }));
  }

  private showPedalFeedback(active: boolean): void {
    const input = this.game.input;
    const braking = active && input.isDown('KeyS');
    this.reverseButton.classList.toggle('is-engaged', braking);
    this.acceleratorButton.classList.toggle('is-engaged', active && !braking && input.isDown('KeyW'));
    this.specialButton.classList.toggle('is-engaged', active && input.isDown('Space'));
  }

  private setSprintLock(active: boolean): void {
    if (active === this.sprintLocked) return;
    this.sprintLocked = active;
    this.sprintLockButton.setAttribute('aria-pressed', String(active));
    // Separate this from the existing Correr hold on ShiftLeft.
    if (active) this.game.input.hold('ShiftRight');
    else this.game.input.release('ShiftRight');
  }

  private reset(): void {
    this.setSprintLock(false);
    this.showPedalFeedback(false);
    this.clearExitPress();
    this.clearVehicleHint();
    this.vehicleTap = null;
    this.contextTouch = null;
    this.clearMovement();
    for (const { code } of this.holds.values()) this.game.input.release(code);
    this.holds.clear();
    for (const code of this.pulses) this.game.input.release(code);
    this.pulses.clear();
    this.stickId = NONE;
    this.lookId = NONE;
    this.look.classList.remove('is-active');
    if (this.mapPointers.size) {
      this.game.ui?.cancelTouchMapDrag?.();
      this.mapPointers.clear();
      this.mapPinching = false;
      this.mapSpan = 0;
    }
    this.setActions(false);
  }
}

export default {
  id: 'tikk-touch', priority: PRIORITY.audio + 25, create: (game) => new Touch(game),
} satisfies SystemModule;

import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import './touch.css';

const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;
const NONE = -1;

class Touch implements GameSystem {
  private readonly controller = new AbortController();
  private readonly root = document.createElement('section');
  private readonly play = document.createElement('div');
  private readonly stick = document.createElement('div');
  private readonly thumb = document.createElement('span');
  private readonly look = document.createElement('div');
  private readonly controls = document.createElement('div');
  private readonly actions = document.createElement('div');
  private readonly tools = document.createElement('div');
  private readonly modalTools = document.createElement('div');
  private readonly dialogueTools = document.createElement('div');
  private readonly dispatchTools = document.createElement('div');
  private readonly moveKeys = new Set<string>();
  private readonly holds = new Map<number, { code: string; observed: boolean }>();
  private readonly pulses = new Set<string>();
  private readonly coarse = window.matchMedia('(pointer: coarse)');
  private stickId = NONE;
  private lookId = NONE;
  private lookX = 0;
  private lookY = 0;
  private mapId = NONE;
  private mapX = 0;
  private mapY = 0;
  private enabled = false;
  private playing = false;
  private modeButton!: HTMLButtonElement;
  private vehicleButton!: HTMLButtonElement;
  private specialButton!: HTMLButtonElement;
  private talkButton!: HTMLButtonElement;
  private driveButton!: HTMLButtonElement;
  private raceControlShown = true;
  private talkControlShown = true;
  private mounted = false;
  private map: HTMLCanvasElement | null = null;
  private dispatchBoard: HTMLElement | null = null;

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
    this.stick.append(this.thumb);
    this.look.className = 'tikk-touch-look';
    this.look.setAttribute('aria-label', 'Arrastra para mirar');
    this.controls.className = 'tikk-touch-controls';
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

    this.vehicleButton = this.button(this.controls, 'Subir', () => this.useVehicle());
    this.specialButton = this.button(this.controls, 'Saltar');
    this.bindHold(this.specialButton, 'Space');
    this.modeButton = this.button(this.tools, 'Acciones', () => this.setActions(this.actions.hidden));
    this.modeButton.setAttribute('aria-controls', this.actions.id);
    this.modeButton.setAttribute('aria-expanded', 'false');
    this.button(this.tools, 'Mapa', () => { this.setActions(false); this.tap('KeyM'); });
    this.button(this.tools, 'Pausa', () => { this.setActions(false); this.tap('Escape'); });
    this.button(this.actions, 'Interactuar', () => this.action('KeyE'));
    this.talkButton = this.button(this.actions, 'Conversar', () => this.action('KeyY'));
    this.button(this.actions, 'Encargo de la Costa', () => this.action('KeyJ'));
    if (this.game.systems.has('tikk-dispatch')) this.button(this.actions, 'Mesa de despacho', () => this.action('KeyN'));
    this.driveButton = this.button(this.actions, 'Desafío de manejo', () => this.action('KeyB'));
    this.button(this.modalTools, 'Alejar', () => this.mapZoom(1));
    this.button(this.modalTools, 'Acercar', () => this.mapZoom(-1));
    this.button(this.modalTools, 'Cerrar mapa', () => this.tap('KeyM'));
    this.button(this.dialogueTools, 'Continuar diálogo', () => this.tap('Space'));
    this.button(this.dispatchTools, 'Cerrar despacho', () => this.tap('KeyN'));

    this.play.append(this.look, this.stick, this.controls, this.tools, this.actions);
    this.root.append(this.play, this.modalTools, this.dialogueTools, this.dispatchTools);
    ui.append(this.root);

    this.bindDrag(this.stick, 'stick');
    this.bindDrag(this.look, 'look');
    this.map = ui.querySelector<HTMLCanvasElement>('.fullmap canvas');
    this.dispatchBoard = ui.querySelector<HTMLElement>('#tikk-dispatch');
    if (this.map) this.bindMap(this.map);
    const signal = this.controller.signal;
    window.addEventListener('blur', () => this.reset(), { signal });
    // Rotation can resize an iframe without dispatching pointercancel to its current capture.
    window.addEventListener('resize', () => {
      if (this.enabled) this.reset();
    }, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') this.reset();
    }, { signal });
    this.coarse.addEventListener('change', () => this.refreshEnabled(), { signal });
    this.refreshEnabled();
    this.update();
  }

  update(): void {
    // Taps go through beginFrame and all consumers before this last system clears them.
    for (const code of this.pulses) this.game.input.release(code);
    this.pulses.clear();
    for (const press of this.holds.values()) press.observed = true;
    if (!this.enabled) return;
    const view = this.game.ui;
    const inMap = this.map?.closest<HTMLElement>('.fullmap')?.hidden === false;
    const dialogue = Boolean(!view?.isModal && view?.dialogue.active);
    const inDispatch = this.dispatchBoard?.hidden === false;
    const ready = !view?.isModal && !this.game.input.isBlocked && !dialogue && !inDispatch;
    if (this.playing && !ready) this.reset();
    this.playing = ready;
    this.play.hidden = !ready;
    this.modalTools.hidden = !inMap;
    this.dialogueTools.hidden = !dialogue;
    this.dispatchTools.hidden = !inDispatch;
    if (this.mounted !== this.game.player.isMounted) {
      this.mounted = this.game.player.isMounted;
      this.vehicleButton.textContent = this.mounted ? 'Bajar' : 'Subir';
      this.specialButton.textContent = this.mounted ? 'Freno de mano' : 'Saltar';
      this.stick.setAttribute('aria-label', this.mounted ? 'Acelera, frena y gira con el joystick' : 'Joystick de movimiento');
    }
    // Integrating a subset of features must not expose inert shortcuts.
    const talk = this.game.systems.has('tikk-residents');
    const race = this.game.systems.has('tikk-driving') || this.game.systems.has('tikk-drive');
    if (this.talkControlShown !== talk) this.talkButton.hidden = !(this.talkControlShown = talk);
    if (this.raceControlShown !== race) this.driveButton.hidden = !(this.raceControlShown = race);
  }

  dispose(): void {
    this.reset();
    this.controller.abort();
    this.root.remove();
    document.documentElement.classList.remove('tikk-touch-mode');
  }

  private refreshEnabled(): void {
    const flag = this.game.params.get('touch');
    this.enabled = flag === '1' || (flag !== '0' && this.coarse.matches);
    if (!this.enabled) this.reset();
    this.root.hidden = !this.enabled;
    document.documentElement.classList.toggle('tikk-touch-mode', this.enabled);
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

  private useVehicle(): void {
    if (!this.playing || !this.game.player.isAlive) return;
    if (this.game.player.isMounted) this.game.vehicles?.exitCurrent();
    else this.game.vehicles?.enterNearest();
  }

  private action(code: string): void {
    this.setActions(false);
    this.tap(code);
  }

  private setActions(open: boolean): void {
    this.actions.hidden = !open;
    this.modeButton?.setAttribute('aria-expanded', String(open));
  }

  private bindHold(el: HTMLButtonElement, code: string): void {
    const signal = this.controller.signal;
    el.addEventListener('pointerdown', e => {
      if (!this.playing || (e.pointerType === 'mouse' && e.button !== 0) || this.holds.size) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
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
    el.addEventListener('click', e => { if (e.detail === 0) this.tap(code); }, { signal });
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
        this.steer(e.clientX, e.clientY);
      } else {
        this.lookId = e.pointerId;
        this.lookX = e.clientX;
        this.lookY = e.clientY;
      }
    }, { signal });
    el.addEventListener('pointermove', e => {
      if (!this.playing) return;
      if (mode === 'stick' && e.pointerId === this.stickId) this.steer(e.clientX, e.clientY);
      if (mode === 'look' && e.pointerId === this.lookId) {
        this.game.input.look((e.clientX - this.lookX) * 1.65, (e.clientY - this.lookY) * 1.45);
        this.lookX = e.clientX;
        this.lookY = e.clientY;
      }
    }, { signal });
    const finish = (e: PointerEvent): void => {
      if (mode === 'stick' && this.stickId === e.pointerId) {
        this.stickId = NONE;
        this.clearMovement();
      }
      if (mode === 'look' && this.lookId === e.pointerId) this.lookId = NONE;
    };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(event, finish, { signal });
  }

  private steer(x: number, y: number): void {
    const rect = this.stick.getBoundingClientRect();
    const radius = Math.max(20, rect.width * .36);
    const dx = x - rect.left - rect.width / 2;
    const dy = y - rect.top - rect.height / 2;
    const length = Math.hypot(dx, dy);
    const scale = length > radius ? radius / length : 1;
    this.thumb.style.translate = `${dx * scale}px ${dy * scale}px`;
    const inside = length < radius * .25;
    // Angle-derived eight-way directions at all travel distances.
    const threshold = length * .39;
    const desired = [!inside && dy < -threshold, !inside && dx < -threshold, !inside && dy > threshold, !inside && dx > threshold];
    for (const [i, key] of MOVE.entries()) {
      if (desired[i] && !this.moveKeys.has(key)) {
        this.moveKeys.add(key);
        this.game.input.hold(key);
      } else if (!desired[i] && this.moveKeys.delete(key)) this.game.input.release(key);
    }
  }

  private clearMovement(): void {
    for (const code of this.moveKeys) this.game.input.release(code);
    this.moveKeys.clear();
    this.thumb.style.translate = '';
  }

  private bindMap(canvas: HTMLCanvasElement): void {
    const signal = this.controller.signal;
    const dispatch = (target: EventTarget, type: string, x: number, y: number): void => {
      target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }));
    };
    canvas.addEventListener('pointerdown', e => {
      if (!this.enabled || e.pointerType === 'mouse' || this.mapId !== NONE) return;
      e.preventDefault();
      this.mapId = e.pointerId;
      this.mapX = e.clientX;
      this.mapY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      dispatch(canvas, 'mousedown', this.mapX, this.mapY);
    }, { signal });
    canvas.addEventListener('pointermove', e => {
      if (e.pointerId !== this.mapId) return;
      this.mapX = e.clientX;
      this.mapY = e.clientY;
      dispatch(window, 'mousemove', this.mapX, this.mapY);
    }, { signal });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== this.mapId) return;
      this.mapId = NONE;
      // Cancelled touches must not place a waypoint.
      if (e.type !== 'pointerup') {
        dispatch(window, 'mousemove', this.mapX + 20, this.mapY);
        dispatch(window, 'mousemove', this.mapX, this.mapY);
      }
      dispatch(window, 'mouseup', this.mapX, this.mapY);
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

  private reset(): void {
    this.clearMovement();
    for (const { code } of this.holds.values()) this.game.input.release(code);
    this.holds.clear();
    for (const code of this.pulses) this.game.input.release(code);
    this.pulses.clear();
    this.stickId = NONE;
    this.lookId = NONE;
    if (this.mapId !== NONE) {
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: this.mapX + 20, clientY: this.mapY }));
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: this.mapX, clientY: this.mapY }));
      window.dispatchEvent(new MouseEvent('mouseup', { clientX: this.mapX, clientY: this.mapY, button: 0 }));
      this.mapId = NONE;
    }
    this.setActions(false);
  }
}

export default {
  id: 'tikk-touch', priority: PRIORITY.audio + 25, create: (game) => new Touch(game),
} satisfies SystemModule;

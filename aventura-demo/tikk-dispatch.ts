import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Color } from 'three';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';

const ID = 'tikk-dispatch';
const PIN = 'tikk-dispatch-pin';
const ACCEPT_RADIUS = 4.9;
const JOBS = [
  { recipient: 'Comedor El Faro', clue: 'Se quedó sin frío para conservar la pesca de la mañana.', hint: 'Piensa en cómo mantener fría la pesca sin electricidad.', cargo: 'Hielo' },
  { recipient: 'Taller del muelle', clue: 'Necesita limpiar piezas y sacar tornillos gastados.', hint: 'Busca algo que sirva para aflojar tornillos.', cargo: 'Herramientas' },
  { recipient: 'Tripulación de turno', clue: 'Vuelve del mar con sed. Hay que reponer sus bidones.', hint: 'El pedido es para beber en cubierta, no para reparar el barco.', cargo: 'Agua' },
] as const;
const CHOICES = [JOBS[1], JOBS[2], JOBS[0]];
const COLORS = [0xaabfca, 0x8a603b, 0x527b87];
const OFFSETS = [-.54, 0, .54];
const PENDING_HEIGHT = .86;
const SORTED_HEIGHT = .26;
const SLIDE_TIME = .44;
const SHELF_CLEARANCE = .62;

class Dispatch implements GameSystem {
  private readonly board = document.createElement('aside');
  private readonly title = document.createElement('strong');
  private readonly voice = document.createElement('p');
  private readonly clue = document.createElement('p');
  private readonly answer = document.createElement('div');
  private readonly ledger = document.createElement('ol');
  private readonly slots: HTMLLIElement[] = [];
  private readonly status = document.createElement('p');
  private readonly choices: HTMLButtonElement[] = [];
  private readonly mark = new Group();
  private readonly crates: Mesh[] = [];
  private readonly transferLeft = JOBS.map(() => 0);
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly materials = COLORS.map((color) => new MeshStandardMaterial({ color, roughness: .76 }));
  private readonly trim = new MeshStandardMaterial({ color: new Color('#2d302b'), metalness: .36, roughness: .55 });
  private point: V3 | null = null;
  private frontage: { door: V3; nx: number; nz: number } | null = null;
  private open = false;
  private sorted = 0;
  private wrongChoices = 0;
  private completed = false;

  constructor(private readonly g: Game) {}

  init(): void {
    if (!this.g.systems.has('world') || !this.g.systems.has('player') || !this.g.ui) return;
    const shop = this.g.world.landmarks.byId('store_gellhorn');
    const ui = document.getElementById('ui');
    if (!shop || !ui) return;
    const { door, doorHeading } = shop;
    const nx = Math.sin(doorHeading), nz = Math.cos(doorHeading);
    this.frontage = { door, nx, nz };
    // Set the player station in front of the storefront, not inside the doorway or in traffic.
    const x = door.x + nx * .58 + nz * 2.4;
    const z = door.z + nz * .58 - nx * 2.4;
    this.point = { x, y: door.y, z };
    this.mark.position.set(x, door.y, z);
    this.mark.rotation.y = doorHeading;
    this.mark.name = ID;
    const shelf = new Mesh(this.box, this.trim);
    shelf.position.set(0, .62, 0);
    shelf.scale.set(1.63, .095, .56);
    this.mark.add(shelf);
    const outgoing = new Mesh(this.box, this.trim);
    outgoing.name = 'tikk-dispatch-outgoing-shelf';
    outgoing.position.set(0, .035, 0);
    outgoing.scale.set(1.63, .07, .56);
    this.mark.add(outgoing);
    for (const [i, dx] of OFFSETS.entries()) {
      const crate = new Mesh(this.box, this.materials[i]);
      crate.name = `tikk-dispatch-crate:${i}`;
      crate.position.set(dx, PENDING_HEIGHT, 0);
      crate.scale.set(.48, .38, .53);
      this.mark.add(crate);
      this.crates.push(crate);
    }
    this.refreshCrates();
    for (const dx of [-.76, .76]) {
      for (const dz of [-.23, .23]) {
        const leg = new Mesh(this.box, this.trim);
        leg.position.set(dx, .31, dz);
        leg.scale.set(.068, .62, .068);
        this.mark.add(leg);
      }
    }
    this.g.worldRoot.add(this.mark);
    this.updatePin();
    this.board.id = ID;
    this.board.hidden = true;
    this.board.setAttribute('aria-label', 'Mesa de despacho');
    this.board.style.cssText = 'position:absolute;left:50%;top:18%;transform:translateX(-50%);width:min(90vw,450px);z-index:5;padding:14px;background:#16252aee;color:#f9f2dc;border:1px solid #d7c299;border-radius:8px;font:600 13px/1.45 system-ui;pointer-events:auto;box-sizing:border-box';
    this.answer.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;align-items:center';
    for (const [i, item] of CHOICES.entries()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `${i + 1} · ${item.cargo}`;
      btn.style.cssText = 'padding:8px;border-radius:6px;border:1px solid #d7c299;background:#253d42;color:#f9f2dc;cursor:pointer';
      btn.addEventListener('click', () => this.choose(i));
      this.choices.push(btn);
      this.answer.append(btn);
    }
    this.ledger.setAttribute('aria-label', 'Estado de los pedidos');
    this.ledger.style.cssText = 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin:9px 0 0;padding:0;list-style:none';
    for (let i = 0; i < JOBS.length; i++) {
      const slot = document.createElement('li');
      slot.style.cssText = 'min-width:0;padding:3px;text-align:center;border-bottom:2px solid;font-size:11px;white-space:nowrap';
      this.slots.push(slot);
      this.ledger.append(slot);
    }
    this.voice.dataset.dispatchVoice = '';
    this.voice.style.cssText = 'margin:7px 0 0;color:#dbd4bd;font-weight:500';
    this.status.setAttribute('aria-live', 'polite');
    const exit = document.createElement('button');
    exit.type = 'button';
    exit.textContent = 'Cerrar mesa';
    exit.style.cssText = 'padding:8px 10px;border:1px solid #d7c299;border-radius:6px;background:#16252a;color:#f9f2dc;cursor:pointer';
    exit.addEventListener('click', () => this.close());
    this.board.append(this.title, this.voice, this.ledger, this.clue, this.answer, this.status, exit);
    ui.append(this.board);
  }

  update(): void {
    if (!this.point) return;
    this.moveCrates();
    const g = this.g;
    const p = g.player.position;
    const d = Math.hypot(p.x - this.point.x, p.z - this.point.z);
    this.mark.visible = d < 110 && !g.state.interior;
    if (!this.canUse()) {
      if (this.open) this.close();
      g.ui?.clearPrompt('KeyN');
      return;
    }
    g.ui?.prompt('KeyN', this.open ? 'Cerrar mesa de despacho' : 'Abrir mesa de despacho');
    if (g.input.wasPressed('KeyN')) {
      if (this.open) this.close();
      else {
        this.open = true;
        // The board needs real pointer clicks. A deliberate unlock does not pause the game.
        g.input.exitPointerLock();
        this.board.hidden = false;
        this.draw();
      }
      return;
    }
    if (!this.open) return;
    this.drawVoice();
    for (let i = 0; i < this.choices.length; i++) {
      if (g.input.wasPressed('Digit' + (i + 1))) this.choose(i);
    }
  }

  serialize(): unknown { return { sorted: this.sorted, completed: this.completed }; }

  deserialize(data: unknown): void {
    this.close();
    if (typeof data !== 'object' || !data) return;
    const s = data as { sorted?: number; completed?: boolean };
    this.completed = s.completed === true;
    const n = typeof s.sorted === 'number' && Number.isInteger(s.sorted) ? s.sorted : 0;
    this.sorted = this.completed ? JOBS.length : Math.max(0, Math.min(JOBS.length - 1, n));
    this.transferLeft.fill(0);
    this.refreshCrates();
    this.updatePin();
  }

  dispose(): void {
    this.g.ui?.clearPrompt('KeyN');
    this.g.navigation?.removeBlip(PIN);
    this.board.remove();
    this.mark.removeFromParent();
    this.box.dispose();
    this.trim.dispose();
    for (const m of this.materials) m.dispose();
  }

  private canUse(): boolean {
    if (!this.point || !this.frontage) return false;
    const g = this.g;
    const p = g.player.position;
    const { door, nx, nz } = this.frontage;
    // The nearby prompt belongs to the sidewalk, not positions through La Dársena’s facade.
    if ((p.x - door.x) * nx + (p.z - door.z) * nz < -.25) return false;
    return Math.hypot(p.x - this.point.x, p.z - this.point.z) <= ACCEPT_RADIUS
      && Math.abs(p.y - this.point.y) < 2 && !g.input.isBlocked && !g.player.isMounted && g.player.isAlive
      && !g.state.interior && !g.ui?.isModal && !g.ui?.dialogue.active && !g.missions?.active
      && !g.state.blips.some((b) => b.id === 'tikk-driving-run' || b.id === 'tikk-coast-run');
  }

  /** Resting positions are derived entirely from the existing saved count. */
  private refreshCrates(): void {
    this.crates.forEach((crate, index) => {
      if (this.transferLeft[index] === 0) {
        crate.position.y = index < this.sorted ? SORTED_HEIGHT : PENDING_HEIGHT;
        crate.position.z = 0;
      }
      // One inbound slot matches the active order. This is not a hint for its cargo.
      this.materials[index].emissive.setHex(0xf6c879);
      this.materials[index].emissiveIntensity = !this.completed && index === this.sorted ? .34 : 0;
    });
  }

  private moveCrates(): void {
    for (const [i, crate] of this.crates.entries()) {
      const left = this.transferLeft[i];
      if (left <= 0) continue;
      const next = this.reduceMotion.matches ? 0 : Math.max(0, left - this.g.time.realDt);
      this.transferLeft[i] = next;
      // Pull the crate clear of the shelf front before lowering it.
      const progress = 1 - next / SLIDE_TIME;
      const slideOut = Math.min(1, progress / .30);
      const lower = Math.max(0, Math.min(1, (progress - .30) / .42));
      const slideIn = Math.max(0, Math.min(1, (progress - .72) / .28));
      crate.position.y = next === 0 ? SORTED_HEIGHT : PENDING_HEIGHT + (SORTED_HEIGHT - PENDING_HEIGHT) * lower;
      crate.position.z = next === 0 ? 0 : SHELF_CLEARANCE * (slideOut - slideIn);
    }
  }

  private updatePin(): void {
    if (!this.point) return;
    this.g.navigation?.addBlip({
      id: PIN, kind: 'contact', position: this.point,
      label: this.completed ? 'Mesa de despacho · Completada' : 'Mesa de despacho · Almacén La Dársena',
    });
  }

  private close(): void {
    this.wrongChoices = 0;
    this.open = false;
    this.board.hidden = true;
    this.status.textContent = '';
  }

  private draw(): void {
    this.title.textContent = 'Almacén La Dársena · Mesa de despacho';
    this.drawVoice();
    for (const choice of this.choices) choice.disabled = this.completed;
    this.slots.forEach((slot, index) => {
      const active = !this.completed && index === this.sorted;
      const done = index < this.sorted;
      slot.textContent = `${index + 1} · ${done ? 'Listo' : active ? 'En mesa' : 'Pendiente'}`;
      slot.style.borderColor = done ? '#8ab5a2' : active ? '#f6c879' : '#647476';
      if (active) slot.setAttribute('aria-current', 'step');
      else slot.removeAttribute('aria-current');
    });
    if (this.completed) {
      this.clue.textContent = 'Los tres pedidos están listos para salir del almacén.';
      this.status.textContent = 'Turno completado.';
      return;
    }
    const job = JOBS[this.sorted];
    this.clue.textContent = `Pedido ${this.sorted + 1} de ${JOBS.length} · ${job.recipient}. ${job.clue}`;
  }

  private drawVoice(): void {
    const night = this.g.world.night01 >= .5;
    const line = this.completed
      ? (night ? 'Quedó todo listo, Dan. Dejo la luz prendida para el relevo.'
               : 'Gracias, Dan. Los del turno siguiente ya tienen todo a mano.')
      : (night ? 'Ya oscureció, Dan. Todavía falta separar los pedidos del relevo.'
               : 'Buenas, Dan. Revisa a quién va cada caja antes de pasarla.');
    const quote = 'Elena, encargada: «' + line + '»';
    if (this.voice.textContent !== quote) this.voice.textContent = quote;
  }

  private choose(index: number): void {
    if (!this.open || this.completed || !this.canUse()) return;
    if (CHOICES[index] !== JOBS[this.sorted]) {
      this.wrongChoices = Math.min(2, this.wrongChoices + 1);
      this.status.textContent = this.wrongChoices < 2
        ? 'Esa caja no coincide con el pedido. Revisa qué le falta.'
        : 'Pista: ' + JOBS[this.sorted].hint;
      return;
    }
    this.wrongChoices = 0;
    if (!this.reduceMotion.matches) this.transferLeft[this.sorted] = SLIDE_TIME;
    this.sorted++;
    this.completed = this.sorted === JOBS.length;
    this.refreshCrates();
    this.draw();
    this.status.textContent = this.completed ? (this.g.economy ? '¡Pedidos listos! +$120' : '¡Pedidos listos!') : 'Caja correcta. Revisa el siguiente pedido.';
    if (this.completed) {
      this.updatePin();
      this.g.economy?.add(120, 'mission');
      this.g.ui?.notify('¡Turno de despacho completado!', 'money');
    }
    this.g.save.save();
  }
}

export default { id: ID, priority: PRIORITY.ui + 4, create: (game) => new Dispatch(game) } satisfies SystemModule;

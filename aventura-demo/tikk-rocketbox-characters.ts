import type { Game } from './core/Game';
import type { IPed } from './core/entities';
import type { Avatar } from './rocketbox/entities/avatar.js';
import { getTikkResidentId } from './tikk-world-state';

type Owner = 'pending' | 'procedural' | 'makehuman' | 'rocketbox';
type Resident = { id: string; name: string; llmDecision?: { action?: string } };
type Ped = IPed & { active: boolean; ragdolled: boolean; speed01?: number; pose?: { speed01?: number }; tikkSkinned?: boolean };
type Candidate = { ped: Ped; residentId: string | null; type: string };
type Actor = Candidate & {
  avatar: Avatar; female: boolean; far: boolean; elapsed: number; lastGestureAt: number;
};

const owners = new WeakMap<Game, Owner>();
const packRoot = new URL('tikk-assets/rocketbox/', window.location.href);
const types = [
  'female-adult-01', 'wood-male-01', 'business-female-01', 'construction-male-01',
  'female-adult-02', 'construction-male-02', 'medical-female-01', 'security-male-01',
  'female-adult-03', 'male-adult-01', 'business-female-02', 'business-male-01',
  'medical-female-02', 'delivery-male-01', 'chef-female-01', 'police-male-01',
  'female-adult-04', 'construction-male-03', 'female-adult-05', 'male-adult-02',
  'female-adult-06', 'male-adult-03', 'female-adult-07', 'male-adult-04',
];
const residentNames = [
  'amalia', 'benjamin', 'camila', 'diego', 'elena', 'felipe', 'gabriela', 'hugo',
  'isidora', 'joaquin', 'karen', 'lucas', 'martina', 'nicolas', 'olivia', 'pedro',
  'renata', 'samuel', 'trinidad', 'vicente', 'antonia', 'bruno', 'catalina', 'tomas',
];
const nameTypes = new Map(residentNames.map((name, i) => [name, types[i]] as const));
const normalize = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function tikkMakeHumanCrowdAllowed(game: Game): boolean {
  return owners.get(game) === 'makehuman' || !owners.has(game);
}

interface CrowdDebug {
  __TIKK_ROCKETBOX_READY__?: boolean | 'loading';
  __TIKK_CROWD_STATUS__?: { owner: Owner; reason: string; active: number; cap: number };
  __TIKK_WORLD_STATE__?: { npcs?: Resident[] };
}
const win = window as unknown as CrowdDebug;

function idHash(value: string | number): number {
  let h = 2166136261;
  for (const c of String(value)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

function motion(female: boolean, gesture: 'idle' | 'talk' | 'listen'): string {
  return (female ? 'f-' : 'm-') + (gesture === 'idle' ? 'idle-neutral-01' : 'gestic-' + gesture + '-neutral-01');
}

function isEligible(ped: Ped): boolean {
  return ped.active && ped.isAlive && !ped.vehicle && !ped.ragdolled;
}

async function hasPack(): Promise<boolean> {
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), 4500);
  try {
    const response = await fetch(new URL('ready.json', packRoot), {
      signal: abort.signal, cache: 'no-cache', mode: 'same-origin', redirect: 'error',
    });
    return response.ok && (await response.json() as { available?: unknown }).available === true;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Install before starting MakeHuman: only one system may own crowd rendering. */
export function installTikkRocketboxCharacters(game: Game): void {
  if (owners.has(game)) return;
  const { skinnedPeds: cap, pedRadius: radius } = game.quality;
  const status = (owner: Owner, reason: string, active = 0) => {
    owners.set(game, owner);
    win.__TIKK_CROWD_STATUS__ = { owner, reason, active, cap };
    win.__TIKK_ROCKETBOX_READY__ = owner === 'pending' || (owner === 'rocketbox' && active === 0)
      ? 'loading' : owner === 'rocketbox';
  };

  if (!cap || !game.peds || !game.systems.has('player')) {
    status('procedural', 'profile or systems');
    return;
  }
  if (game.params.get('crowd') === 'classic') {
    status('makehuman', 'manual fallback');
    return;
  }
  status('pending', 'checking local pack');
  void (async () => {
    if (!await hasPack()) {
      status('makehuman', 'local pack unavailable');
      return;
    }
    try {
      const { Avatar: AvatarRuntime } = await import('./rocketbox/entities/avatar.js');
      runCrowd(game, AvatarRuntime, cap, radius, status);
    } catch (error) {
      status('makehuman', 'runtime unavailable');
      console.warn('[DAN Rocketbox] crowd runtime unavailable; retaining default crowd', error);
    }
  })();
}

function runCrowd(
  game: Game,
  AvatarRuntime: typeof Avatar,
  cap: number,
  radius: number,
  status: (owner: Owner, reason: string, active?: number) => void,
): void {
  const actors = new Map<number, Actor>();
  const pending = new Set<number>();
  const retryAt = new Map<string, number>();
  let wanted = new Map<number, Candidate>();
  let residents = new Map<string, Resident>();
  let last = performance.now(), nextSearch = 0, startupDeadline = 0, stopped = false, everReady = false;
  const maxLoading = cap > 3 ? 2 : 1;
  const stockTypes = cap > 3 ? 12 : 6;
  const radiusSq = radius * radius;
  let raf = 0;

  function dispose(avatar: Avatar): void {
    // Geometry and colour textures belong to template caches; bone textures are per clone.
    const skeletons = new Set<{ dispose(): void }>();
    avatar.root.traverse(object => {
      const skeleton = (object as unknown as { skeleton?: { dispose(): void } }).skeleton;
      if (skeleton) skeletons.add(skeleton);
    });
    avatar.dispose();
    for (const skeleton of skeletons) skeleton.dispose();
  }

  function remove(id: number): void {
    const actor = actors.get(id);
    if (!actor) return;
    actor.ped.tikkSkinned = false;
    avatarRootRemove(actor.avatar);
    actors.delete(id);
  }

  function avatarRootRemove(avatar: Avatar): void {
    game.actorsRoot.remove(avatar.root);
    dispose(avatar);
  }

  function onTalk(event: Event): void {
    const id = (event as CustomEvent<{ id?: string }>).detail?.id;
    if (!id) return;
    for (const actor of actors.values()) {
      if (actor.residentId !== id) continue;
      actor.lastGestureAt = performance.now();
      void actor.avatar.emote(motion(actor.female, 'talk'), 4).catch(() => {});
      break;
    }
  }

  function stop(reason: string): void {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(raf);
    window.removeEventListener('tikk-resident-talk', onTalk);
    for (const id of actors.keys()) remove(id);
    status('makehuman', reason);
  }

  function refresh(now: number): void {
    residents = new Map((win.__TIKK_WORLD_STATE__?.npcs ?? []).map(r => [r.id, r]));
    const focus = game.player.position;
    const nearest = ((game.peds?.all ?? []) as readonly Ped[]).flatMap(ped => {
      if (!isEligible(ped)) return [];
      const dist = focus.distanceToSquared(ped.position);
      const keep = actors.has(ped.id) ? 1.21 : 1;
      if (dist > radiusSq * keep) return [];
      const residentId = getTikkResidentId(ped) ?? null;
      const resident = residentId ? residents.get(residentId) : undefined;
      const type = (resident?.name ? nameTypes.get(normalize(resident.name)) : undefined)
        ?? types[idHash(residentId ?? ped.id) % (residentId ? types.length : stockTypes)];
      return [{ ped, residentId, type, dist }];
    }).filter(c => (retryAt.get(c.type) ?? 0) <= now);
    nearest.sort((a, b) => Number(Boolean(b.residentId)) - Number(Boolean(a.residentId)) ||
      a.dist * (actors.has(a.ped.id) ? .78 : 1) - b.dist * (actors.has(b.ped.id) ? .78 : 1));
    wanted = new Map(nearest.slice(0, cap).map(c => [c.ped.id, c]));
  }

  function pump(now: number): void {
    for (const item of wanted.values()) {
      if (pending.size >= maxLoading) return;
      const id = item.ped.id;
      if (pending.has(id) || actors.has(id) || (retryAt.get(item.type) ?? 0) > now) continue;
      if (!startupDeadline) startupDeadline = now + 18000;
      pending.add(id);
      const female = item.type.includes('female');
      void (async () => {
        let avatar: Avatar | null = null;
        try {
          avatar = await AvatarRuntime.create(item.type, { crowd: true, castShadow: false });
          await avatar.setIdle(motion(female, 'idle'));
          const newest = wanted.get(id);
          if (stopped || !isEligible(item.ped) || newest?.ped !== item.ped ||
              newest.type !== item.type || !game.peds?.all.includes(item.ped) ||
              item.ped.position.distanceToSquared(game.player.position) > radiusSq * 1.21) return;
          avatar.root.name = 'tikk-rocketbox:' + id;
          avatar.root.userData.tikkPedId = id;
          avatar.root.position.copy(item.ped.position);
          avatar.root.rotation.y = item.ped.heading;
          game.actorsRoot.add(avatar.root);
          actors.set(id, { ...item, avatar, female, far: false, elapsed: 0, lastGestureAt: 0 });
          item.ped.tikkSkinned = true;
          avatar = null;
          everReady = true;
          status('rocketbox', 'local pack', actors.size);
        } catch (error) {
          retryAt.set(item.type, performance.now() + 30000);
          console.warn('[DAN Rocketbox] local model unavailable:', item.type, error);
        } finally {
          if (avatar) dispose(avatar);
          pending.delete(id);
        }
      })();
    }
  }

  function update(now: number): void {
    if (stopped) return;
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (now >= nextSearch) {
      refresh(now);
      nextSearch = now + 180;
    }
    if (!everReady && startupDeadline && now >= startupDeadline) {
      stop('local assets did not load');
      return;
    }
    const focus = game.player.position;
    for (const [id, actor] of actors) {
      const current = wanted.get(id);
      const ped = actor.ped;
      if (current?.ped !== ped || current.type !== actor.type || !isEligible(ped) ||
          ped.position.distanceToSquared(focus) > radiusSq * 1.21) {
        remove(id);
        continue;
      }
      const d2 = ped.position.distanceToSquared(focus);
      actor.avatar.root.position.copy(ped.position);
      actor.avatar.root.rotation.y = ped.heading;
      const far = d2 > (actor.far ? 22 * 22 : 27 * 27);
      if (actor.far !== far) actor.avatar.setFar(actor.far = far);
      actor.elapsed += dt;
      if (!far || actor.elapsed >= 1 / (cap > 3 ? 24 : 15)) {
        const step = actor.elapsed;
        actor.elapsed = 0;
        actor.avatar.tickGesture(step);
        const speed = Math.max(ped.speed01 ?? 0, ped.pose?.speed01 ?? 0);
        actor.avatar.updateLoco(speed <= .68 ? speed * (1.4 / .68) : 1.4 + (speed - .68) * 7.5, step);
      }
      if (d2 < 25 * 25 && actor.residentId && now - actor.lastGestureAt > 12000 &&
          residents.get(actor.residentId)?.llmDecision?.action === 'socialize') {
        for (const other of actors.values()) {
          if (other === actor || !other.residentId || ped.position.distanceToSquared(other.ped.position) > 3.4 * 3.4) continue;
          actor.lastGestureAt = now;
          void actor.avatar.emote(motion(actor.female, idHash(id) % 2 ? 'talk' : 'listen'), 3).catch(() => {});
          break;
        }
      }
    }
    if (win.__TIKK_CROWD_STATUS__?.active !== actors.size) {
      status('rocketbox', 'local pack', actors.size);
      if (everReady) win.__TIKK_ROCKETBOX_READY__ = true;
    }
    pump(now);
    raf = window.requestAnimationFrame(update);
  }

  window.addEventListener('tikk-resident-talk', onTalk);
  status('rocketbox', 'local pack');
  raf = window.requestAnimationFrame(update);
}

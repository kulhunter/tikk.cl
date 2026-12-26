import { AnimationMixer, Box3, Group, Skeleton, type Bone, type SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import type { AnimationClip, Vector3 } from 'three';
import type { Game } from './core/Game';
import { dressDan, dressDanFallback } from './tikk-dan-look';

const MODEL_ROOT = new URL('tikk-assets/', window.location.href);
const CHARACTER_FILES = [
  { file: 'clothing_tshirt.glb', parts: 1 },
  { file: 'clothing_jeans.glb', parts: 1 },
  { file: 'clothing_shoes.glb', parts: 2 },
  { file: 'hair_short02.glb', parts: 2 },
] as const;
const PLAYER_HEIGHT = 1.78;
const MAX_REALISTIC_PEDS = window.matchMedia('(pointer: coarse)').matches ? 6 : 10;
const NPC_RADIUS = 62;

type PedLike = {
  id: number;
  position: Vector3;
  heading: number;
  speed01: number;
  isAlive: boolean;
  active: boolean;
  vehicle: unknown;
  ragdolled: boolean;
  pose?: { speed01?: number };
  object3d?: { userData?: { tikkResidentId?: string } } | null;
  tikkSkinned?: boolean;
};

type Actor = {
  root: Group;
  mixer: AnimationMixer;
  actions: Map<string, ReturnType<AnimationMixer['clipAction']>>;
  current: string;
  footOffset: number;
};

async function loadModel(loader: GLTFLoader, file: string, parts: number) {
  const buffers = await Promise.all(
    Array.from({ length: parts }, async (_, index) => {
      const suffix = String(index).padStart(2, '0');
      const response = await fetch(new URL(file + '.part' + suffix, MODEL_ROOT));
      if (!response.ok) throw new Error('HTTP ' + response.status + ' loading ' + file + '.part' + suffix);
      return response.arrayBuffer();
    }),
  );
  const total = buffers.reduce((sum, buffer) => sum + buffer.byteLength, 0);
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const buffer of buffers) {
    combined.set(new Uint8Array(buffer), offset);
    offset += buffer.byteLength;
  }
  return loader.parseAsync(combined.buffer, '');
}

function attachRiggedPart(base: Group, part: Group): void {
  const bones = new Map<string, Bone>();
  base.traverse((object) => {
    if ((object as Bone).isBone) bones.set(object.name, object as Bone);
  });
  part.traverse((object) => {
    const mesh = object as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const mapped = mesh.skeleton.bones.map((bone) => bones.get(bone.name));
    if (mapped.every((bone): bone is Bone => Boolean(bone))) {
      mesh.bind(new Skeleton(mapped, mesh.skeleton.boneInverses), mesh.bindMatrix);
    }
  });
  base.add(part);
}

function actorFromTemplate(template: Group, clips: AnimationClip[], parent: Group, footOffset: number, protagonist = false): Actor {
  const root = cloneSkeleton(template) as Group;
  if (protagonist) {
    // Customize in unscaled bind-pose coordinates before attaching the actor.
    const scale = root.scale.x;
    root.scale.setScalar(1);
    root.position.set(0, 0, 0);
    dressDan(root);
    root.scale.setScalar(scale);
  }
  parent.add(root);
  const mixer = new AnimationMixer(root);
  const actions = new Map<string, ReturnType<AnimationMixer['clipAction']>>();
  for (const clip of clips) actions.set(clip.name.toLowerCase(), mixer.clipAction(clip));
  return { root, mixer, actions, current: '', footOffset };
}

function setActorAnimation(actor: Actor, requested: string, speed: number): void {
  const preferred = requested === 'idle' && actor.actions.has('idle_breathe') ? 'idle_breathe' : requested;
  const key = actor.actions.has(preferred) ? preferred : actor.actions.has('idle') ? 'idle' : '';
  if (!key) return;
  if (actor.current !== key) {
    const next = actor.actions.get(key);
    const previous = actor.actions.get(actor.current);
    next?.reset().fadeIn(0.22).play();
    previous?.fadeOut(0.22);
    actor.current = key;
  }
  const action = actor.actions.get(key);
  if (action) action.timeScale = key === 'run' ? 0.9 + speed * 0.3 : key === 'walk' ? 0.75 + speed * 0.35 : 1;
}

export async function installTikkRealisticCharacters(game: Game): Promise<void> {
  (window as unknown as { __TIKK_REALISTIC_CHARACTERS_READY__?: boolean | 'loading' }).__TIKK_REALISTIC_CHARACTERS_READY__ = 'loading';
  if (!game.systems.has('player')) return;
  dressDanFallback(game.player.entity.rig);
  console.info('[tikk-characters] starting pinned MakeHuman CC0 asset load');
  const loader = new GLTFLoader();
  try {
    const base = await loadModel(loader, 'base_body_anim.glb', 12);
    const template = base.scene;
    const parts = await Promise.allSettled(CHARACTER_FILES.map(({ file, parts }) => loadModel(loader, file, parts)));
    for (const result of parts) {
      if (result.status === 'fulfilled') attachRiggedPart(template, result.value.scene);
      else console.warn('[tikk-characters] optional clothing/hair asset failed', result.reason);
    }

    const bounds = new Box3().setFromObject(template);
    const height = Math.max(0.01, bounds.max.y - bounds.min.y);
    const scale = PLAYER_HEIGHT / height;
    template.scale.setScalar(scale);
    const footOffset = -bounds.min.y * scale;
    template.position.y = footOffset;

    const player = actorFromTemplate(template, base.animations, game.actorsRoot, footOffset, true);
    const playerEntity = game.player.entity;
    playerEntity.object3d.visible = false;
    setActorAnimation(player, 'idle', 0);

    const npcActors = new Map<number, { actor: Actor; ped: PedLike }>();
    const peds = game.peds;
    let previous = performance.now();

    const update = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0, (now - previous) / 1000));
      previous = now;

      playerEntity.object3d.visible = false;
      const playerMounted = Boolean(playerEntity.mounted);
      player.root.visible = !playerMounted;
      if (!playerMounted) {
        player.root.position.set(
          game.player.position.x,
          game.player.position.y + player.footOffset,
          game.player.position.z,
        );
        player.root.rotation.y = game.player.heading;
        const speed = playerEntity.moveSpeed01;
        setActorAnimation(player, !playerEntity.isAlive ? 'fall' : speed > 0.68 ? 'run' : speed > 0.07 ? 'walk' : 'idle', speed);
        player.mixer.update(dt);
      }

      const playerPos = game.player.position;
      const nearby = (peds?.all ?? []) as unknown as readonly PedLike[];
      const selected = nearby
        .filter((ped) => ped.active && ped.isAlive && !ped.vehicle && !ped.ragdolled)
        .map((ped) => ({ ped, d2: ped.position.distanceToSquared(playerPos), resident: Boolean(ped.object3d?.userData?.tikkResidentId) }))
        .filter((item) => item.d2 <= NPC_RADIUS * NPC_RADIUS)
        .sort((a, b) => Number(b.resident) - Number(a.resident) || a.d2 - b.d2)
        .slice(0, MAX_REALISTIC_PEDS);

      const wanted = new Set(selected.map((item) => item.ped.id));
      for (const [id, entry] of npcActors) {
        if (wanted.has(id)) continue;
        entry.ped.tikkSkinned = false;
        game.actorsRoot.remove(entry.actor.root);
        entry.actor.mixer.stopAllAction();
        npcActors.delete(id);
      }

      for (const { ped } of selected) {
        let entry = npcActors.get(ped.id);
        if (!entry) {
          const actor = actorFromTemplate(template, base.animations, game.actorsRoot, footOffset);
          entry = { actor, ped };
          npcActors.set(ped.id, entry);
        }
        ped.tikkSkinned = true;
        const actor = entry.actor;
        actor.root.visible = true;
        actor.root.position.set(ped.position.x, ped.position.y + actor.footOffset, ped.position.z);
        actor.root.rotation.y = ped.heading;
        const speed = Math.max(ped.speed01 ?? 0, ped.pose?.speed01 ?? 0);
        setActorAnimation(actor, speed > 0.68 ? 'run' : speed > 0.07 ? 'walk' : 'idle', speed);
        actor.mixer.update(dt);
      }

      requestAnimationFrame(update);
    };

    (window as unknown as { __TIKK_REALISTIC_CHARACTERS_READY__?: boolean | 'loading' }).__TIKK_REALISTIC_CHARACTERS_READY__ = true;
    console.info('[tikk-characters] MakeHuman CC0 player + nearby skinned NPCs ready');
    requestAnimationFrame(update);
  } catch (error) {
    (window as unknown as { __TIKK_REALISTIC_CHARACTERS_READY__?: boolean }).__TIKK_REALISTIC_CHARACTERS_READY__ = false;
    console.warn('[tikk-characters] realistic character pack unavailable; keeping LEONIDA procedural characters', error);
  }
}

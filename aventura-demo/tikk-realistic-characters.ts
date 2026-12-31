import { AnimationMixer, Box3, Group, type Skeleton, type SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import type { AnimationClip, Vector3 } from 'three';
import type { Game } from './core/Game';
import { dressDan, dressDanFallback } from './tikk-dan-look';
import { tikkMakeHumanCrowdAllowed } from './tikk-rocketbox-characters';
import { getTikkResidentId } from './tikk-world-state';

const MODEL_ROOT = new URL('tikk-assets/', window.location.href);
const CHARACTER_FILES = [
  { file: 'clothing_tshirt.glb' },
  { file: 'clothing_jeans.glb' },
  { file: 'clothing_shoes.glb' },
  { file: 'hair_short02.glb' },
] as const;
const PLAYER_HEIGHT = 1.78;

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
  brain?: unknown;
  tikkSkinned?: boolean;
};

type Actor = {
  root: Group;
  mixer: AnimationMixer;
  actions: Map<string, ReturnType<AnimationMixer['clipAction']>>;
  current: string;
  footOffset: number;
};

async function loadModel(loader: GLTFLoader, file: string) {
  return loader.loadAsync(new URL(file, MODEL_ROOT).href);
}

function bodyRig(root: Group): Skeleton {
  let skeleton: Skeleton | undefined;
  root.traverse(object => {
    const mesh = object as SkinnedMesh;
    if (!skeleton && mesh.isSkinnedMesh) skeleton = mesh.skeleton;
  });
  if (!skeleton) throw new Error('Missing MakeHuman base rig');
  return skeleton;
}

function compatibleRig(a: Skeleton, b: Skeleton): boolean {
  return a.bones.length === b.bones.length &&
    a.bones.every((bone, i) => bone.name === b.bones[i].name && a.boneInverses[i].equals(b.boneInverses[i]));
}

function attachRiggedPart(base: Group, part: Group, canonical: Skeleton): void {
  const meshes: SkinnedMesh[] = [];
  part.traverse(object => {
    const mesh = object as SkinnedMesh;
    if (mesh.isSkinnedMesh && compatibleRig(mesh.skeleton, canonical)) meshes.push(mesh);
  });
  for (const mesh of meshes) {
    // Preserve the garment mesh transform, but never insert its duplicate joints.
    base.attach(mesh);
    mesh.bind(canonical, mesh.bindMatrix);
  }
}

function actorFromTemplate(template: Group, clips: AnimationClip[], parent: Group, footOffset: number, protagonist = false): Actor {
  const root = cloneSkeleton(template) as Group;
  // SkeletonUtils clones per mesh, even if all template meshes use one rig.
  const shared = bodyRig(root);
  root.traverse(object => {
    const mesh = object as SkinnedMesh;
    if (mesh.isSkinnedMesh && mesh.skeleton !== shared && compatibleRig(mesh.skeleton, shared)) {
      mesh.skeleton.dispose();
      mesh.bind(shared, mesh.bindMatrix);
    }
  });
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
    const [base, parts] = await Promise.all([
      loadModel(loader, 'base_body_anim.glb'),
      Promise.allSettled(CHARACTER_FILES.map(({ file }) => loadModel(loader, file))),
    ]);
    const template = base.scene;
    const canonical = bodyRig(template);
    for (const result of parts) {
      if (result.status === 'fulfilled') attachRiggedPart(template, result.value.scene, canonical);
      else console.warn('[tikk-characters] optional clothing/hair asset failed', result.reason);
    }

    const bounds = new Box3().setFromObject(template);
    const height = Math.max(0.01, bounds.max.y - bounds.min.y);
    const scale = PLAYER_HEIGHT / height;
    template.scale.setScalar(scale);
    const footOffset = -bounds.min.y * scale;
    template.position.y = footOffset;

    const player = actorFromTemplate(template, base.animations, game.actorsRoot, footOffset, true);
    player.root.name = 'tikk-makehuman:dan';
    const playerEntity = game.player.entity;
    playerEntity.object3d.visible = false;
    setActorAnimation(player, 'idle', 0);

    const npcActors = new Map<number, { actor: Actor; ped: PedLike }>();
    const peds = game.peds;
    const { skinnedPeds, pedRadius } = game.quality;
    // Reuse only K slots, where K is the unchanged visual budget (3 on phones).
    // Equal candidates keep engine iteration order, as with the prior stable sort.
    const selected: PedLike[] = [];
    const distance2: number[] = [];
    const residents: boolean[] = [];
    const wanted = new Set<number>();
    const radius2 = pedRadius * pedRadius;

    const selectCrowd = (nearby: readonly PedLike[], playerPos: Vector3): void => {
      selected.length = 0;
      if (!skinnedPeds || !tikkMakeHumanCrowdAllowed(game)) return;
      for (const ped of nearby) {
        if (!ped.active || !ped.isAlive || ped.vehicle || ped.ragdolled) continue;
        const d2 = ped.position.distanceToSquared(playerPos);
        if (!(d2 <= radius2)) continue;
        const resident = Boolean(getTikkResidentId(ped));
        let i = selected.length;
        while (i > 0 && (
          (resident && !residents[i - 1]) ||
          (resident === residents[i - 1] && d2 < distance2[i - 1])
        )) i--;
        if (i >= skinnedPeds) continue;
        for (let j = Math.min(selected.length, skinnedPeds - 1); j > i; j--) {
          selected[j] = selected[j - 1];
          distance2[j] = distance2[j - 1];
          residents[j] = residents[j - 1];
        }
        selected[i] = ped;
        distance2[i] = d2;
        residents[i] = resident;
      }
    };

    let previous = performance.now();

    const update = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0, (now - previous) / 1000));
      previous = now;

      playerEntity.object3d.visible = false;
      const firstPerson = game.systems.has('camera') && game.camera.mode === 'firstPerson';
      // Match the base rig's camera behavior so Dan's head and hair cannot clip the view.
      player.root.visible = !playerEntity.mounted && !firstPerson;
      if (player.root.visible) {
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
      if (peds) selectCrowd(peds.all as unknown as readonly PedLike[], playerPos);
      else selected.length = 0;
      wanted.clear();
      for (const ped of selected) wanted.add(ped.id);
      for (const [id, entry] of npcActors) {
        if (wanted.has(id)) continue;
        entry.ped.tikkSkinned = false;
        game.actorsRoot.remove(entry.actor.root);
        entry.actor.mixer.stopAllAction();
        entry.actor.mixer.uncacheRoot(entry.actor.root);
        bodyRig(entry.actor.root).dispose();
        npcActors.delete(id);
      }

      for (const ped of selected) {
        let entry = npcActors.get(ped.id);
        if (!entry) {
          const actor = actorFromTemplate(template, base.animations, game.actorsRoot, footOffset);
          actor.root.name = 'tikk-makehuman:' + ped.id;
          actor.root.userData.tikkPedId = ped.id;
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

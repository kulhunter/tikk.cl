import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial, type BufferGeometry, type Group } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Ped } from '../../entities/Ped';
import { computePedPartMatrices, PED_HAIR, PED_PART_COUNT, pedPartGeometries, type PedPalette } from '../../gfx/PedBuilder';
import { PedConfig } from './config';

/**
 * Seven InstancedMeshes (head, hair, torso, armL, armR, legL, legR) shared by every
 * ped. Logical slots reserve palettes/capacity, while visible instances are packed
 * into a dense draw prefix each frame. Invisible peds submit zero triangles.
 */
export class PedRenderer {
  readonly capacity = PedConfig.sim.capacity;
  private readonly meshes: InstancedMesh[] = [];
  private readonly material: MeshStandardMaterial;
  private readonly hairGeometry: BufferGeometry;
  private readonly freeSlots: number[] = [];
  private readonly matrices: Matrix4[] = [];
  private readonly color = new Color();
  private readonly palettes: (readonly number[] | undefined)[] = [];
  private drawCount = 0;

  constructor(private readonly root: Group) {
    const g = pedPartGeometries();
    this.hairGeometry = new RoundedBoxGeometry(PED_HAIR.w, PED_HAIR.h, PED_HAIR.d, 4, 0.025);
    this.material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
    const parts: BufferGeometry[] = [g.head, this.hairGeometry, g.torso, g.arm, g.arm, g.leg, g.leg];
    for (let i = 0; i < PED_PART_COUNT; i++) {
      const mesh = new InstancedMesh(parts[i], this.material, this.capacity);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.name = `peds-part-${i}`;
      for (let k = 0; k < this.capacity; k++) {
        mesh.setColorAt(k, this.color.setHex(0xffffff));
      }
      if (mesh.instanceColor) mesh.instanceColor.setUsage(DynamicDrawUsage);
      mesh.count = 0;
      this.meshes.push(mesh);
      root.add(mesh);
      this.matrices.push(new Matrix4());
    }
    for (let k = this.capacity - 1; k >= 0; k--) this.freeSlots.push(k);
  }

  /** Reserves an instance slot and writes the palette; returns -1 when full. */
  acquire(palette: PedPalette): number {
    const slot = this.freeSlots.pop();
    if (slot === undefined) return -1;
    this.setPalette(slot, palette);
    return slot;
  }

  release(slot: number): void {
    if (slot < 0) return;
    this.palettes[slot] = undefined;
    this.freeSlots.push(slot);
  }

  setPalette(slot: number, palette: PedPalette): void {
    this.palettes[slot] = [
      palette.skin, palette.hair, palette.shirt, palette.shirt, palette.shirt,
      palette.pants, palette.pants,
    ];
  }

  /** Writes the seven matrices for one visible ped. */
  write(ped: Ped): void {
    const colors = this.palettes[ped.instanceIndex];
    if (!colors || ped.vehicle || !ped.active || (ped as Ped & { tikkSkinned?: boolean }).tikkSkinned) return;
    const slot = this.drawCount++;
    computePedPartMatrices(ped.pose, ped.heading, ped.position, this.matrices, ped.ragdolled ? ped.bodyQuat : undefined);
    for (let i = 0; i < PED_PART_COUNT; i++) {
      const mesh = this.meshes[i];
      mesh.setMatrixAt(slot, this.matrices[i]);
      mesh.setColorAt(slot, this.color.setHex(colors[i]));
    }
  }

  /** Publish the dense prefix and reset the cursor for the next frame. */
  commit(): void {
    for (const mesh of this.meshes) {
      mesh.count = this.drawCount;
      if (!this.drawCount) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, this.drawCount * mesh.instanceMatrix.itemSize);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, this.drawCount * mesh.instanceColor.itemSize);
        mesh.instanceColor.needsUpdate = true;
      }
    }
    this.drawCount = 0;
  }

  dispose(): void {
    for (const m of this.meshes) {
      this.root.remove(m);
      m.dispose();
    }
    this.hairGeometry.dispose();
    this.material.dispose();
  }
}

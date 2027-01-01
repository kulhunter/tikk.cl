import { Vector3 } from 'three';
import type { V3 } from '../../core/entities';
import type { Vehicle } from '../../entities/Vehicle';
import { Groups, type Physics, type RaycastHit } from '../../physics/Physics';

const origin = new Vector3();
const direction = new Vector3();
const hit: RaycastHit = { entity: null, point: new Vector3(), normal: new Vector3(), toi: 0, collider: null as unknown as RaycastHit['collider'] };
const options = { groups: Groups.STATIC };

/** Engine uses a small downward bias while grounded; reject actual jumps/falls. */
export function hasVehicleEntryFooting(verticalSpeed: number): boolean {
  return Number.isFinite(verticalSpeed) && Math.abs(verticalSpeed) <= 1.6;
}

/** A nearby car must be on a reachable level with no solid wall in between.
 * Query at torso height so curbs and footpaths never block a normal entry.
 * Only static geometry matters: people and the car itself are not walls.
 */
export function hasVehicleEntryAccess(physics: Physics, pos: V3, vehicle: Vehicle): boolean {
  const p = vehicle.position;
  if (Math.abs(p.y - pos.y) > 1.25) return false;
  origin.set(pos.x, pos.y + .80, pos.z);
  direction.set(p.x - pos.x, p.y + .80 - origin.y, p.z - pos.z);
  const length = direction.length();
  return length < .01 || !physics.raycastInto(hit, origin, direction.multiplyScalar(1 / length), length, options);
}

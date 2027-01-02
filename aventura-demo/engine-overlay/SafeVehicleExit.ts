import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { Config } from '../../core/Config';
import type { Game } from '../../core/Game';
import type { Vehicle } from '../../entities/Vehicle';
import { Groups, interactionGroups } from '../../physics/Physics';

// Reuse the engine reason in the mobile vehicle status, not a duplicate collision probe.
export const VEHICLE_EXIT_OBSTRUCTED = 'Sin espacio para bajar · mueve el auto';

const DOWN = { x: 0, y: -1, z: 0 };
const UP_ROTATION = { x: 0, y: 0, z: 0, w: 1 };
const GROUND = { groups: Groups.STATIC };
const OBSTACLES = interactionGroups(Groups.PLAYER, Groups.STATIC | Groups.VEHICLE | Groups.PED);
const HEIGHT = Config.player.capsuleHeight;
const RADIUS = Config.player.capsuleRadius;
const STEP_UP = 0.42;
const MAX_DROP = 0.55;

type ValidExit = { position: Vector3; oppositeSide: boolean };

/** Snap to a walkable, clear exit beside the car. Only queried when F is pressed. */
export function safeVehicleExit(game: Game, vehicle: Vehicle, door: Vector3): ValidExit | null {
  const { physics } = game;
  const center = vehicle.position;
  const source = { x: center.x, y: center.y + 0.8, z: center.z };
  const road = physics.raycast(source, DOWN, 1.6, GROUND);
  if (!road || road.normal.y < 0.7) return null;
  const baseY = road.point.y;
  const forward = new Vector3(Math.sin(vehicle.heading), 0, Math.cos(vehicle.heading));
  const right = new Vector3(forward.z, 0, -forward.x);
  const driver = door.clone().sub(center);
  const lateral = driver.dot(right);
  const doors = [door.clone(), door.clone().addScaledVector(right, -2 * lateral)];
  const shape = new RAPIER.Capsule((HEIGHT - 2 * RADIUS) / 2, RADIUS);
  const flags = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
  const pointAt = (v: Vector3, y: number) => ({ x: v.x, y, z: v.z });
  const clear = (point: Vector3, from: Vector3) => {
    const hit = physics.raycast(pointAt(point, baseY + STEP_UP), DOWN, STEP_UP + MAX_DROP, GROUND);
    if (!hit || hit.normal.y < 0.7) return null;
    const p = hit.point;
    const raisedY = Math.max(baseY, p.y) + HEIGHT / 2 + 0.05;
    const destination = pointAt(p, p.y + HEIGHT / 2 + 0.04);
    if (physics.world.intersectionWithShape(destination, UP_ROTATION, shape, flags, OBSTACLES)) return null;
    // Check the full body from the inner sill to the candidate, not just the endpoint.
    const fromSill = from.clone().lerp(new Vector3(center.x, from.y, center.z), 0.42);
    const movement = { x: p.x - fromSill.x, y: 0, z: p.z - fromSill.z };
    if (physics.world.castShape(pointAt(fromSill, raisedY), UP_ROTATION, movement, shape,
      0, 1, true, flags, OBSTACLES, undefined, vehicle.body)) return null;
    return p.add(new Vector3(0, 0.015, 0));
  };

  // Prefer sidewalks within one normal footstep of either door. Never snap across the car.
  for (let i = 0; i < doors.length; i++) {
    const from = doors[i];
    const sidewalk = game.world.roadGraph.nearestSidewalkPoint(from);
    if (!sidewalk) continue;
    const point = new Vector3(sidewalk.point.x, from.y, sidewalk.point.z);
    if (point.distanceTo(from) > 1.35 || (point.clone().sub(center).dot(right) * (i === 0 ? lateral : -lateral)) <= 0) continue;
    const exit = clear(point, from);
    if (exit) return { position: exit, oppositeSide: i === 1 };
  }

  for (const [i, from] of doors.entries()) {
    for (const back of [0, -0.65, 0.65]) {
      const exit = clear(from.clone().addScaledVector(forward, back), from);
      if (exit) return { position: exit, oppositeSide: i === 1 };
    }
  }
  return null;
}

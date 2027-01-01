import type { V3 } from './core/entities';
import type { Game } from './core/Game';
import type { Crosswalk, RoadGraph } from './world/RoadGraph';
import type { SignalState, TrafficLights } from './systems/traffic/TrafficLights';

const cached = new WeakMap<RoadGraph, Crosswalk | null>();
const phase: SignalState = { green: null, yellow: false, timeToRed: Infinity };

/** The only crossing with the matching pedestrian display: the starter zebra. */
export function gatePedestrianCrossing(graph: RoadGraph): Crosswalk | null {
  if (cached.has(graph)) return cached.get(graph) ?? null;
  const node = graph.nodes.find(n => n.hasLight && n.position.x === -200 && n.position.z === -800);
  const crossing = node ? graph.crosswalks.find(c => {
    if (c.nodeId !== node.id) return false;
    const edge = graph.edges[c.edgeId];
    return edge.kind === 'street' &&
      graph.nodes[edge.a === node.id ? edge.b : edge.a].position.z > node.position.z;
  }) : null;
  const result = crossing ?? null;
  cached.set(graph, result);
  return result;
}

/** Null means no traffic clock; never strand walkers when that system is absent. */
export function gatePedestrianPermission(game: Game, crossing: Crosswalk): boolean | null {
  const lights = (game.traffic as { lights?: TrafficLights } | undefined)?.lights;
  if (!lights) return null;
  lights.stateFor(crossing.nodeId, crossing.edgeId, phase);
  return phase.green === 'ew' && !phase.yellow;
}

/** Show the signal at either curb, not while crossing or on another level. */
export function nearbyGatePedestrianPermission(game: Game, pos: V3): boolean | null {
  if (Math.abs(pos.x + 200) > 14 || Math.abs(pos.z + 800) > 26 || !game.systems.has('world')) return null;
  const c = gatePedestrianCrossing(game.world.roadGraph);
  if (!c || Math.abs(pos.y - c.a.y) > .65) return null;
  const vx = c.b.x - c.a.x, vz = c.b.z - c.a.z, len = Math.hypot(vx, vz);
  if (len < 1) return null;
  const dx = pos.x - c.a.x, dz = pos.z - c.a.z;
  const along = (dx * vx + dz * vz) / len;
  const lateral = Math.abs(dx * vz - dz * vx) / len;
  if (lateral > 1.8 || !((along >= -2.4 && along <= .04) || (along >= len - .04 && along <= len + 2.4))) return null;
  return gatePedestrianPermission(game, c);
}

export function waitForGatePedestrianSignal(game: Game, pos: V3, target: V3): boolean {
  if (Math.abs(pos.x + 200) > 14 || Math.abs(pos.z + 800) > 26) return false;
  const c = gatePedestrianCrossing(game.world.roadGraph);
  if (!c || Math.abs(pos.y - c.a.y) > .65 || Math.abs(target.y - c.a.y) > .65) return false;
  const vx = c.b.x - c.a.x, vz = c.b.z - c.a.z, len = Math.hypot(vx, vz);
  if (len < 1) return false;
  const nx = vx / len, nz = vz / len;
  const px = pos.x - c.a.x, pz = pos.z - c.a.z, tx = target.x - c.a.x, tz = target.z - c.a.z;
  const along = px * nx + pz * nz, to = tx * nx + tz * nz;
  // Only meter the entry to the street; do not stop someone crossing already.
  const curb = along <= .04 && along > -2.4 && to >= len * .75 ? 0
    : along >= len - .04 && along < len + 2.4 && to <= len * .25 ? len : null;
  if (curb === null) return false;
  const t = Math.max(0, (curb - along) / (to - along));
  const cross = px * nz - pz * nx, targetCross = tx * nz - tz * nx;
  if (Math.abs(cross) > 2.2 || Math.abs(cross + (targetCross - cross) * t) > 1.8) return false;
  return gatePedestrianPermission(game, c) === false;
}

/** Only an on-foot actor inside the painted road band holds this approach. */
export function gatePedestrianRoadOccupied(game: Game, nodeId: number, edgeId: number): boolean {
  const c = gatePedestrianCrossing(game.world.roadGraph);
  if (!c || c.nodeId !== nodeId || c.edgeId !== edgeId) return false;
  const vx = c.b.x - c.a.x, vz = c.b.z - c.a.z, len = Math.hypot(vx, vz);
  if (len < 1) return false;
  const nx = vx / len, nz = vz / len;
  const isOnPaint = (pos: V3): boolean => {
    if (Math.abs(pos.y - c.a.y) > .65) return false;
    const dx = pos.x - c.a.x, dz = pos.z - c.a.z;
    const along = dx * nx + dz * nz;
    return along > .10 && along < len - .10 && Math.abs(dx * nz - dz * nx) < 1.18;
  };
  if (game.systems.has('player') && game.player.isAlive && !game.player.isMounted &&
      game.state.interior === null && isOnPaint(game.player.position)) return true;
  if (!game.systems.has('peds')) return false;
  for (const ped of game.peds?.all ?? []) {
    if (!ped.isAlive || ped.vehicle || ped.state === 'inVehicle') continue;
    if (isOnPaint(ped.position)) return true;
  }
  return false;
}

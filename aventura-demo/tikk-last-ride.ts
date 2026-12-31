import { Mesh, MeshBasicMaterial, OctahedronGeometry } from 'three';
import type { Game } from '../../core/Game';
import type { Blip } from '../../core/GameState';
import type { IVehicle } from '../../core/entities';
import { PRIORITY, type SystemModule } from '../../core/System';

const ID = 'tikk-last-ride';
export default {
  id: ID,
  priority: PRIORITY.ui + 1,
  create(game: Game) {
    const beacon = new Mesh(new OctahedronGeometry(.27), new MeshBasicMaterial({ color: '#82dfea' }));
    beacon.name = 'tikk-last-ride-beacon';
    beacon.scale.y = 1.35;
    beacon.visible = false;
    let last: IVehicle | null = null;
    let shown = false;
    let off: (() => void) | undefined;
    const blip: Blip = {
      id: ID, kind: 'lastRide', label: 'Último auto', position: { x: 0, y: 0, z: 0 },
    };
    function remove() {
      beacon.visible = false;
      if (!shown) return;
      game.navigation?.removeBlip(ID);
      shown = false;
    }
    function forget() {
      remove();
      last = null;
    }
    return {
      init() {
        game.worldRoot.add(beacon);
        off = game.events.on('vehicle:despawned', ({ vehicle }) => {
          // Vehicle instances are pooled. Never retain a recycled object.
          if (vehicle === last) forget();
        });
      },
      update() {
        if (!game.navigation || !game.vehicles || !game.systems.has('player')) return;
        const driven = game.vehicles.playerVehicle;
        if (driven && game.player.isMounted) {
          last = driven;
          remove();
          return;
        }
        if (!last) return;
        if (!last.isAlive || last.state.onFire || last.state.exploded ||
            last.driver || last.driverEntity) {
          forget();
          return;
        }
        const p = last.position;
        // Hide temporarily in an interior or during respawn, without overwriting a route.
        if (game.state.interior || !game.player.isAlive) {
          remove();
          return;
        }
        if (!shown || Math.hypot(p.x - blip.position.x, p.z - blip.position.z) >= .35) {
          blip.position.x = p.x;
          blip.position.y = p.y;
          blip.position.z = p.z;
        }
        if (!shown) {
          game.navigation.addBlip(blip);
          shown = true;
        }
        // An in-world detail for identifying the selected car, not another automatic route.
        // Ordinary depth testing lets scenery occlude it.
        const player = game.player.position, pin = game.navigation.waypoint;
        beacon.visible = Boolean(pin?.x === blip.position.x && pin.z === blip.position.z &&
          !game.ui?.isModal && !game.input.isBlocked && !game.player.isMounted &&
          Math.abs(player.y - p.y) < 3.2 && Math.hypot(player.x - p.x, player.z - p.z) < 44);
        if (beacon.visible) {
          const roofOffset = Math.max(1.6, Math.min(3.75, last.length * .52));
          beacon.position.set(p.x, p.y + roofOffset, p.z);
        }
      },
      dispose() {
        off?.();
        forget();
        beacon.removeFromParent();
        beacon.geometry.dispose();
        beacon.material.dispose();
      },
    };
  },
} satisfies SystemModule;

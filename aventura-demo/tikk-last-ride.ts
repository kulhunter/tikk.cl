import type { Game } from '../../core/Game';
import type { Blip } from '../../core/GameState';
import type { IVehicle } from '../../core/entities';
import { PRIORITY, type SystemModule } from '../../core/System';

const ID = 'tikk-last-ride';
export default {
  id: ID,
  priority: PRIORITY.ui + 1,
  create(game: Game) {
    let last: IVehicle | null = null;
    let shown = false;
    let off: (() => void) | undefined;
    const blip: Blip = {
      id: ID, kind: 'lastRide', label: 'Último auto', position: { x: 0, y: 0, z: 0 },
    };
    function remove() {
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
        if (shown && Math.hypot(p.x - blip.position.x, p.z - blip.position.z) < .35) return;
        blip.position.x = p.x;
        blip.position.y = p.y;
        blip.position.z = p.z;
        if (!shown) {
          game.navigation.addBlip(blip);
          shown = true;
        }
      },
      dispose() {
        off?.();
        forget();
      },
    };
  },
} satisfies SystemModule;

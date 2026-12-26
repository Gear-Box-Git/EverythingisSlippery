import type { Theme } from '../../maps/map';
import { compact } from '../materials';
import { buildLobby } from './lobby';
import { buildMuseum } from './museum';
import { buildOffice } from './office';
import type { Room } from './parts';
import { buildRestaurant } from './restaurant';
import { buildSupermarket } from './supermarket';

export type { Room } from './parts';

const ROOMS: Record<Theme, (width: number, depth: number) => Room> = {
  restaurant: buildRestaurant,
  supermarket: buildSupermarket,
  museum: buildMuseum,
  lobby: buildLobby,
  office: buildOffice,
};

/** The room round a map. It fits any size, with one corner of the floor at 0, 0. */
export function buildRoom(theme: Theme, width: number, depth: number): Room {
  const room = ROOMS[theme](width, depth);
  compact(room.object);
  return room;
}

export type RoomKind = 'living' | 'kitchen' | 'bathroom' | 'bedroom' | 'dining' | 'veranda' | 'store' | 'shop';
export const ROOM_KINDS: RoomKind[] = ['living', 'kitchen', 'bathroom', 'bedroom', 'dining', 'veranda', 'store', 'shop'];

/** One room, in metres. x grows to the right and y grows towards the road. */
export interface Room {
  id: string;
  kind: RoomKind;
  /** A name the family gave it. Otherwise the kind is translated. */
  name?: string;
  x: number;
  y: number;
  w: number;
  d: number;
  floor: 0 | 1;
  /** Month the family needs it by. */
  due: number;
  /** Already standing. */
  built?: boolean;
  /** A real quote in Rs. lakhs, which replaces the estimate. */
  quote?: number;
}

/** The upper floor slab with its outside stairs. It is one building part. */
export interface Slab {
  /** Ground floor rooms it covers. */
  over: string[];
  due: number;
  built?: boolean;
  quote?: number;
  /** Side of the house the stairs are on. */
  stairs: 'left' | 'right';
}

export type Finish = 'basic' | 'standard';
export type RoadSide = 'north' | 'east' | 'south' | 'west';

export interface Family {
  people: number;
  /** Rs. lakhs. */
  savings: number;
  monthly: number;
  rent: number;
  /** Month they want to move in by. */
  moveIn: number;
}

/** Colours and materials. They change how the house looks, not what the plan costs. */
export interface Style {
  walls: 'cream' | 'white' | 'sand' | 'sage' | 'sky' | 'rose' | 'terracotta' | 'grey';
  roof: 'clay' | 'charcoal' | 'green' | 'silver';
  floor: 'tile' | 'terrazzo' | 'red' | 'wood' | 'cement';
  inside: 'white' | 'warm' | 'sage' | 'sky' | 'blush';
  fabric: 'olive' | 'ochre' | 'indigo' | 'terracotta' | 'stone';
}

export interface Project {
  version: 1;
  title: string;
  family: Family;
  plot: { w: number; d: number; road: RoadSide };
  rooms: Room[];
  slab: Slab | null;
  finish: Finish;
  /** The proposal's sample family uses fixed test prices so its numbers can be repeated. */
  sample?: boolean;
  story?: string;
  style?: Partial<Style>;
}

export const STYLES: { [K in keyof Style]: Style[K][] } = {
  walls: ['cream', 'white', 'sand', 'sage', 'sky', 'rose', 'terracotta', 'grey'],
  roof: ['clay', 'charcoal', 'green', 'silver'],
  floor: ['tile', 'terrazzo', 'red', 'wood', 'cement'],
  inside: ['white', 'warm', 'sage', 'sky', 'blush'],
  fabric: ['olive', 'ochre', 'indigo', 'terracotta', 'stone'],
};
export const SLAB_ID = 'slab';
export const partIds = (p: Project): string[] => [...p.rooms.map((r) => r.id), ...(p.slab ? [SLAB_ID] : [])];

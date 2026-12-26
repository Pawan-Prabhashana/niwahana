import type { RoadSide } from './types';

/** Where the sun is over the middle of Sri Lanka. Good to about one degree, which is plenty for shadows. */
const LAT = (7.3 * Math.PI) / 180;
const LON = 80.6;

export interface Sun {
  /** Degrees above the horizon. */
  height: number;
  /** Degrees clockwise from north. */
  bearing: number;
}

export function sunAt(month: number, hour: number): Sun {
  const day = 30.4 * month + 15;
  const g = (2 * Math.PI * (day - 81)) / 365;
  const tilt = 0.4093 * Math.sin(g);
  const drift = 9.87 * Math.sin(2 * g) - 7.53 * Math.cos(g) - 1.5 * Math.sin(g);
  const solar = hour + (4 * (LON - 82.5) + drift) / 60;
  const angle = ((solar - 12) * 15 * Math.PI) / 180;
  const height = Math.asin(Math.sin(LAT) * Math.sin(tilt) + Math.cos(LAT) * Math.cos(tilt) * Math.cos(angle));
  const bearing = Math.atan2(-Math.sin(angle), Math.tan(tilt) * Math.cos(LAT) - Math.sin(LAT) * Math.cos(angle));
  return { height: (height * 180) / Math.PI, bearing: ((bearing * 180) / Math.PI + 360) % 360 };
}

const ROAD: Record<RoadSide, number> = { north: 0, east: 90, south: 180, west: 270 };

/** Unit vector towards the sun in plan space: x right, y towards the road, z up. */
export function sunVector(sun: Sun, road: RoadSide): [number, number, number] {
  const h = (sun.height * Math.PI) / 180;
  const a = ((sun.bearing - ROAD[road]) * Math.PI) / 180;
  return [-Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)];
}

/** Compass bearing a wall faces. Plan directions are the way out of the room. */
export function wallBearing(out: 'left' | 'right' | 'rear' | 'front', road: RoadSide): number {
  return (ROAD[road] + { front: 0, left: 90, rear: 180, right: 270 }[out]) % 360;
}

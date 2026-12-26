/**
 * Central Province Building Schedule of Rates, 2026 mid-year revision.
 * Valid from 23 June to 31 December 2026. Rates are before overheads, profit and VAT.
 * https://cs.cp.gov.lk/web/notice-board/files/notice-103-en.pdf
 *
 * To add another province, copy this file, change the numbers and add it to index.ts. No other code changes.
 */
export const SOURCE = {
  id: 'central-2026',
  name: 'Central Province Building Schedule of Rates, 2026 mid-year revision',
  valid: '2026-06-23 to 2026-12-31',
  url: 'https://cs.cp.gov.lk/web/notice-board/files/notice-103-en.pdf?v=1',
};

export interface Rate {
  /** Code in the schedule. "OWN" marks a price we assumed because the schedule leaves it out. */
  code: string;
  text: string;
  unit: 'm' | 'm2' | 'm3' | 'kg' | 'nr';
  rate: number;
}

export const RATES = {
  dig: { code: 'D-019', text: 'Excavate for foundations, normal earth, up to 1 m deep', unit: 'm3', rate: 2177 },
  rubble: { code: 'G-009', text: 'Rubble masonry foundation in 1:5 cement and sand', unit: 'm3', rate: 23681 },
  damp: { code: 'H-005', text: 'Damp proof course with two coats of hot tar', unit: 'm2', rate: 2257 },
  brick225: { code: 'G-004', text: 'Brickwork 225 mm thick in 1:5 cement and sand, ground floor', unit: 'm2', rate: 4182 },
  block100: { code: 'G-006', text: 'Hollow block wall 100 mm thick in 1:5 cement and sand', unit: 'm2', rate: 3122 },
  plaster: { code: 'T-024', text: 'Plaster 16 mm thick in 1:5 cement and sand', unit: 'm2', rate: 1190 },
  paintIn: { code: 'V-001', text: 'Emulsion paint, primer and two coats', unit: 'm2', rate: 871 },
  paintOut: { code: 'V-008', text: 'Exterior emulsion paint, primer and two coats', unit: 'm2', rate: 926 },
  lean: { code: 'F-008', text: 'Concrete 1:3:6 for floors', unit: 'm3', rate: 27405 },
  concrete20: { code: 'F-003', text: 'Reinforced concrete, grade 20', unit: 'm3', rate: 34934 },
  concrete25: { code: 'F-002', text: 'Reinforced concrete, grade 25', unit: 'm3', rate: 37969 },
  steel: { code: 'F-023', text: 'Tor steel reinforcement', unit: 'kg', rate: 451 },
  formLow: { code: 'F-010', text: 'Timber formwork for plinth beams and lintels', unit: 'm2', rate: 3435 },
  formSlab: { code: 'F-012', text: 'Timber formwork under the first floor slab', unit: 'm2', rate: 2489 },
  formColumn: { code: 'F-014', text: 'Timber formwork for ground floor columns', unit: 'm2', rate: 4192 },
  formBeam: { code: 'F-018', text: 'Timber formwork under first floor beams', unit: 'm2', rate: 5065 },
  floorCement: { code: 'T-001', text: 'Cement floor rendering, grey', unit: 'm2', rate: 1495 },
  floorTileFix: { code: 'T-012', text: 'Fix ceramic floor tiles on cement mortar', unit: 'm2', rate: 1673 },
  floorTile: { code: 'OWN', text: 'Ceramic floor tiles, material only', unit: 'm2', rate: 2200 },
  roofSheet: { code: 'P-005', text: 'Zinc aluminium roofing sheets', unit: 'm2', rate: 5240 },
  roofTile: { code: 'P-001', text: 'Calicut pattern clay roof tiles', unit: 'm2', rate: 1143 },
  rafter: { code: 'L-005', text: 'Timber rafters 50 x 100 mm', unit: 'm', rate: 1238 },
  batten: { code: 'L-003', text: 'Timber battens 50 x 50 mm', unit: 'm', rate: 305 },
  ceiling: { code: 'N-009', text: 'Suspended ceiling, 600 x 600 mm panels', unit: 'm2', rate: 2602 },
  door: { code: 'L-027', text: 'Plywood door with timber frame', unit: 'm2', rate: 26111 },
  frontDoor: { code: 'L-025', text: 'Flush panelled timber door, class 1', unit: 'm2', rate: 28884 },
  lock: { code: 'GHw-13', text: 'Door lock', unit: 'nr', rate: 6500 },
  window: { code: 'K-004', text: 'Aluminium sliding window with glass', unit: 'm2', rate: 19672 },
  light: { code: 'S-056', text: 'Lamp point with switch', unit: 'nr', rate: 3965 },
  socket: { code: 'S-050', text: '13 A socket point', unit: 'nr', rate: 7944 },
  safetySwitch: { code: 'RCB-01', text: '40 A trip switch', unit: 'nr', rate: 11457.63 },
  breaker: { code: 'MCB-01', text: 'Circuit breaker', unit: 'nr', rate: 1203.39 },
  toilet: { code: 'San-10', text: 'Ceramic closet', unit: 'nr', rate: 10169.49 },
  cistern: { code: 'San-11', text: 'Low level cistern', unit: 'nr', rate: 12288.14 },
  toiletFix: { code: 'Q-016', text: 'Fix the closet', unit: 'nr', rate: 6513 },
  basin: { code: 'Q-025', text: 'Corner wash basin, ceramic', unit: 'nr', rate: 25738 },
  sink: { code: 'Q-021', text: 'Stainless steel sink, single drain board', unit: 'nr', rate: 11162 },
  drain: { code: 'W-002', text: '110 mm drain pipe in a trench', unit: 'm', rate: 2012 },
  water: { code: 'Q-009', text: '20 mm water pipe in a trench', unit: 'm', rate: 580 },
  waterBig: { code: 'Q-008', text: '25 mm water pipe in a trench', unit: 'm', rate: 783 },
  septic: { code: 'W-017', text: 'Septic tank', unit: 'nr', rate: 258434 },
  tank: { code: 'PVC-207', text: '1,000 litre water tank', unit: 'nr', rate: 19491.53 },
  railing: { code: 'OWN', text: 'Steel railing, 1 m high', unit: 'm', rate: 6500 },
  breakWall: { code: 'C-004', text: 'Break a wall 112.5 to 225 mm thick and clear it away', unit: 'm2', rate: 593 },
  breakFloor: { code: 'C-007', text: 'Break a tiled floor and clear it away', unit: 'm2', rate: 639 },
  takeRoof: { code: 'C-010', text: 'Take down roof sheets with their frame', unit: 'm2', rate: 271 },
  takeWindow: { code: 'C-030', text: 'Take out a door or window', unit: 'nr', rate: 3997 },
} satisfies Record<string, Rate>;

export type RateKey = keyof typeof RATES;

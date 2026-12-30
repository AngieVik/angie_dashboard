// IGN MTN50 and MTN25 sheet grids (current editions, ETRS89; CC BY 4.0 ign.es), loaded on first use.
// Each sheet: [number, name, west, south, east, north, ring?]; the ring (lon, lat pairs) only when it is not a plain rectangle.
type Sheet = [string, string, number, number, number, number, number[]?]
export interface MtnSheet { number: string; name: string }
export interface MtnSheets { mtn50: MtnSheet[]; mtn25: MtnSheet[] }

export interface MtnGrids { mtn50: Sheet[]; mtn25: Sheet[] }

let grids: Promise<MtnGrids> | null = null
export function loadMtnGrids() {
  grids ??= Promise.all([import('./mtn/mtn50.json'), import('./mtn/mtn25.json')])
    .then(([mtn50, mtn25]) => ({ mtn50: mtn50.default as unknown as Sheet[], mtn25: mtn25.default as unknown as Sheet[] }))
    .catch(error => { grids = null; throw error })
  return grids
}

function inside(ring: number[], longitude: number, latitude: number) {
  let result = false
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i]!, yi = ring[i + 1]!, xj = ring[j]!, yj = ring[j + 1]!
    if ((yi > latitude) !== (yj > latitude) && longitude < (xj - xi) * (latitude - yi) / (yj - yi) + xi) result = !result
  }
  return result
}

function find(list: Sheet[], latitude: number, longitude: number): MtnSheet[] {
  return list.filter(([, , west, south, east, north, ring]) => longitude >= west && longitude <= east && latitude >= south && latitude <= north
    && (!ring || inside(ring, longitude, latitude))).map(([number, name]) => ({ number, name }))
}

/** Sheets containing a point; more than one where editions overlap, none outside Spain. */
export function findMtnSheets({ mtn50, mtn25 }: MtnGrids, latitude: number, longitude: number): MtnSheets {
  return { mtn50: find(mtn50, latitude, longitude), mtn25: find(mtn25, latitude, longitude) }
}

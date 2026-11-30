import { WMM2025, WMM2025_EPOCH } from './wmm2025'

type Coefficients = readonly (readonly [number, number, number, number, number, number])[]
const REFERENCE_RADIUS = 6371.2 // km, WMM geomagnetic reference radius
const WGS84_A = 6378.137, WGS84_F = 1 / 298.257223563, WGS84_E2 = WGS84_F * (2 - WGS84_F)

/** Decimal year of a date (e.g. 2026.9). */
export function decimalYear(date: Date) {
  const year = date.getUTCFullYear(), start = Date.UTC(year, 0, 1), end = Date.UTC(year + 1, 0, 1)
  return year + (date.getTime() - start) / (end - start)
}

/**
 * Magnetic declination in degrees (east positive) with the World Magnetic Model:
 * angle from geographic north to magnetic north at a point, height and date.
 * Checked against the NOAA test values of WMM2015/2020/2025 (within 0.005°).
 */
export function magneticDeclination(latitude: number, longitude: number, year: number, heightKm = 0,
  coefficients: Coefficients = WMM2025, epoch = WMM2025_EPOCH) {
  const lat = latitude * Math.PI / 180, lon = longitude * Math.PI / 180, dt = year - epoch
  // Geodetic (WGS84) → geocentric spherical.
  const rc = WGS84_A / Math.sqrt(1 - WGS84_E2 * Math.sin(lat) ** 2)
  const p = (rc + heightKm) * Math.cos(lat), z = (rc * (1 - WGS84_E2) + heightKm) * Math.sin(lat)
  const r = Math.hypot(p, z), latC = Math.asin(z / r)
  const cosT = Math.sin(latC), sinT = Math.cos(latC)
  const nMax = coefficients.reduce((max, row) => Math.max(max, row[0]), 0)
  // Schmidt semi-normalised associated Legendre functions P[n][m](cos θ) and their θ-derivatives.
  const P: number[][] = [], dP: number[][] = []
  for (let n = 0; n <= nMax; n++) { P.push(new Array<number>(n + 1).fill(0)); dP.push(new Array<number>(n + 1).fill(0)) }
  P[0]![0] = 1
  for (let m = 1; m <= nMax; m++) {
    P[m]![m] = (m === 1 ? 1 : Math.sqrt((2 * m - 1) / (2 * m))) * sinT * P[m - 1]![m - 1]!
  }
  for (let m = 0; m <= nMax; m++) for (let n = m + 1; n <= nMax; n++) {
    const previous = n - 2 >= m ? P[n - 2]![m]! : 0
    P[n]![m] = ((2 * n - 1) * cosT * P[n - 1]![m]! - Math.sqrt((n - 1) ** 2 - m * m) * previous) / Math.sqrt(n * n - m * m)
  }
  for (let n = 1; n <= nMax; n++) for (let m = 0; m <= n; m++) {
    const lower = n - 1 >= m ? P[n - 1]![m]! : 0
    dP[n]![m] = (n * cosT * P[n]![m]! - Math.sqrt(n * n - m * m) * lower) / sinT
  }
  // Field components in the geocentric frame: north, east and down.
  let north = 0, east = 0, down = 0
  for (const [n, m, g0, h0, dg, dh] of coefficients) {
    const g = g0 + dt * dg, h = h0 + dt * dh, scale = (REFERENCE_RADIUS / r) ** (n + 2)
    const cos = Math.cos(m * lon), sin = Math.sin(m * lon)
    north += scale * (g * cos + h * sin) * dP[n]![m]!
    east += scale * m * (g * sin - h * cos) * P[n]![m]! / sinT
    down -= (n + 1) * scale * (g * cos + h * sin) * P[n]![m]!
  }
  // Geocentric north → geodetic north (east is the same in both frames).
  const psi = latC - lat
  const x = north * Math.cos(psi) - down * Math.sin(psi)
  return Math.atan2(east, x) * 180 / Math.PI
}

import { toGeographic } from './convertCoordinate'
import type { GeographicCoordinate } from './coordinateTypes'

// Full Open Location Codes (WGS84) of 11 characters, without a locality reference: ten digits in pairs (1/8000° cells),
// then one grid digit that splits the cell into 5 rows × 4 columns (about 3 × 3 m).
// https://github.com/google/open-location-code/blob/main/Documentation/Specification/specification.md
const ALPHABET = '23456789CFGHJMPQRVWX'
const PAIR_PRECISION = 8000, GRID_ROWS = 5, GRID_COLUMNS = 4
const LATITUDE_PRECISION = PAIR_PRECISION * GRID_ROWS, LONGITUDE_PRECISION = PAIR_PRECISION * GRID_COLUMNS
const FULL_CODE = new RegExp(`^[${ALPHABET}]{8}\\+[${ALPHABET}]{2,3}$`)

// Rounded first, as the reference implementation does, so values like 40.4168 do not drop a cell through float error.
const scaled = (value: number, precision: number) => Math.floor(Math.round(value * precision * 1e6) / 1e6)

export function createPlusCode(latitude: number, longitude: number): string {
  toGeographic({ format: 'DD', latitude, longitude })
  // The north pole belongs to the last cell; +180 wraps to the antimeridian.
  let lat = Math.min(180 * LATITUDE_PRECISION - 1, scaled(latitude, LATITUDE_PRECISION) + 90 * LATITUDE_PRECISION)
  let lon = scaled(longitude === 180 ? -180 : longitude, LONGITUDE_PRECISION) + 180 * LONGITUDE_PRECISION
  const grid = ALPHABET.charAt((lat % GRID_ROWS) * GRID_COLUMNS + (lon % GRID_COLUMNS))
  lat = Math.floor(lat / GRID_ROWS)
  lon = Math.floor(lon / GRID_COLUMNS)
  let code = ''
  for (let pair = 0; pair < 5; pair++) {
    code = ALPHABET.charAt(lat % 20) + ALPHABET.charAt(lon % 20) + code
    lat = Math.floor(lat / 20)
    lon = Math.floor(lon / 20)
  }
  return code.slice(0, 8) + '+' + code.slice(8) + grid
}

/** Centre of the cell of a full code of 10 or 11 characters («8CGRC78X+2V» or «8CGRC78X+2V3»); null when it is not one. */
export function decodePlusCode(input: string): GeographicCoordinate | null {
  const code = input.trim().toUpperCase()
  if (!FULL_CODE.test(code)) return null
  const digits = code.replace('+', '')
  // The first pair addresses 20° cells: latitude only reaches 180° (index < 9) and longitude 360° (index < 18).
  if (ALPHABET.indexOf(digits[0]!) > 8 || ALPHABET.indexOf(digits[1]!) > 17) return null
  let lat = 0, lon = 0
  for (let index = 0; index < 10; index += 2) {
    lat = lat * 20 + ALPHABET.indexOf(digits[index]!)
    lon = lon * 20 + ALPHABET.indexOf(digits[index + 1]!)
  }
  let south = lat / PAIR_PRECISION - 90, west = lon / PAIR_PRECISION - 180
  let height = 1 / PAIR_PRECISION, width = 1 / PAIR_PRECISION
  if (digits.length === 11) {
    const grid = ALPHABET.indexOf(digits[10]!)
    south += Math.floor(grid / GRID_COLUMNS) / LATITUDE_PRECISION
    west += (grid % GRID_COLUMNS) / LONGITUDE_PRECISION
    height = 1 / LATITUDE_PRECISION; width = 1 / LONGITUDE_PRECISION
  }
  return { latitude: Math.min(90, south + height / 2), longitude: west + width / 2 }
}

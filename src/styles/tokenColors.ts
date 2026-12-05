// Default colours live in tokens.css; code that needs a HEX value (stored data, canvas, colour inputs) reads them here.
// Always a 6-digit HEX: the build shortens #000000 to #000, and drawings only accept #RRGGBB.
export function tokenColor(name: string) {
  if (typeof document === 'undefined') return '#000000'
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toUpperCase()
  if (/^#[0-9a-f]{3}$/i.test(value)) return ('#' + [...value.slice(1)].map(c => c + c).join('')).toUpperCase()
  const context = value ? document.createElement('canvas').getContext('2d') : null
  if (!context) return '#000000'
  context.fillStyle = '#000000'; context.fillStyle = value
  return /^#[0-9a-f]{6}$/i.test(context.fillStyle) ? context.fillStyle.toUpperCase() : '#000000'
}

export const gpxColors = () => [1, 2, 3, 4, 5].map(index => tokenColor(`--color-gpx-${index}`))

// Default colours live in tokens.css; code that needs a HEX value (stored data, canvas, colour inputs) reads them here.
export function tokenColor(name: string) {
  if (typeof document === 'undefined') return '#000000'
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#000000'
}

export const gpxColors = () => [1, 2, 3, 4, 5].map(index => tokenColor(`--color-gpx-${index}`))

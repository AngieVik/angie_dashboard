// Equinoxes and solstices between the years 2000 and 3000: Meeus, Astronomical Algorithms, chapter 27 (within about a minute).
export const SEASONS = ['march', 'june', 'september', 'december'] as const
export type Season = typeof SEASONS[number]

const MEAN: Record<Season, readonly number[]> = {
  march: [2451623.80984, 365242.37404, .05169, -.00411, -.00057],
  june: [2451716.56767, 365241.62603, .00325, .00888, -.0003],
  september: [2451810.21715, 365242.01767, -.11575, .00337, .00078],
  december: [2451900.05952, 365242.74049, -.06223, -.00823, .00032],
}
const TERMS: readonly (readonly [number, number, number])[] = [
  [485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112], [156, 73.14, 45036.886], [136, 171.52, 22518.443],
  [77, 222.54, 65928.934], [74, 296.72, 3034.906], [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
  [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328], [17, 288.79, 4562.452], [16, 198.04, 62894.029],
  [14, 199.76, 31436.921], [12, 95.39, 14577.848], [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074],
]
// Terrestrial time runs ahead of the clocks: about 69 s in the 2020s, almost constant now.
const CLOCK_LAG = 69_000
const cos = (degrees: number) => Math.cos(degrees * Math.PI / 180)

export function seasonStart(year: number, season: Season) {
  const millennia = (year - 2000) / 1000
  const mean = MEAN[season].reduce((sum, factor, power) => sum + factor * millennia ** power, 0)
  const century = (mean - 2451545) / 36525, w = 35999.373 * century - 2.47
  const correction = TERMS.reduce((sum, [size, phase, rate]) => sum + size * cos(phase + rate * century), 0) * .00001 / (1 + .0334 * cos(w) + .0007 * cos(2 * w))
  return new Date((mean + correction - 2440587.5) * 86_400_000 - CLOCK_LAG)
}

/** The next one from that moment. */
export function nextSeason(now: number, season: Season) {
  const year = new Date(now).getUTCFullYear(), start = seasonStart(year, season)
  return Number(start) >= now ? start : seasonStart(year + 1, season)
}

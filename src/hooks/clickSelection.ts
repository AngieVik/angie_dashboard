/**
 * Common rule of every list (Angie, 1-1): a click chooses, and another one on what is chosen takes it out. `detail` is the click's number:
 * the second of a double click, which opens Edición, leaves it chosen.
 */
export function clickSelection<T>(selected: T | null, clicked: T, detail: number): T | null {
  return selected === clicked && detail < 2 ? null : clicked
}

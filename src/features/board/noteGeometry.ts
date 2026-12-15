import type { Position, QuickNote } from '../../domain/document/types'
import type { Size } from '../../layout/layoutTypes'

/** Letter size of a quick note's text (Angie, 14-12): as big as fits, between these (px of the note). */
export const NOTE_FONT = { min: 8, max: 96 }
/** Line height of the note's text, in letter sizes. */
export const NOTE_LINE = 1.25

// `position` is the middle of the note; it is resized from its top left corner, which stays in place (Angie, 14-12).
export function resizeQuickNote(note: QuickNote, size: Size): QuickNote {
  if (![size.width, size.height].every(Number.isFinite)) return note
  const width = Math.max(48, size.width), height = Math.max(32, size.height)
  const left = note.position.x - note.width / 2, top = note.position.y - note.height / 2
  return { ...note, width, height, position: { x: left + width / 2, y: top + height / 2 } }
}
/** Middle of a new note whose top left corner goes where the user clicked. */
export const noteFromCorner = (corner: Position, size: Size): Position => ({ x: corner.x + size.width / 2, y: corner.y + size.height / 2 })

/** The biggest letter size, between NOTE_FONT's limits, for which `fits` says the text fits (binary search; at least the minimum). */
export function fitNoteFont(fits: (size: number) => boolean, max = NOTE_FONT.max) {
  let low = NOTE_FONT.min, high = Math.max(NOTE_FONT.min, Math.floor(max))
  if (fits(high)) return high
  while (high - low > 1) { const mid = Math.floor((low + high) / 2); if (fits(mid)) low = mid; else high = mid }
  return low
}

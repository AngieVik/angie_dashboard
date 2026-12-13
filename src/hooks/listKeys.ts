import type { KeyboardEvent } from 'react'

// Text fields keep their own keys (Supr deletes text, Esc leaves the field).
function inTextField(target: EventTarget) {
  return target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
}

/**
 * Common keys of a list (decided 09-12): Supr does what the list's delete button does (same notice, if it has one);
 * Esc goes back one step: it cancels what is under way, then closes, then deselects. `escape` returns whether it did something.
 */
export function listKeyDown(event: KeyboardEvent, actions: { remove?: () => void; escape?: () => boolean }) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || inTextField(event.target)) return
  if (event.key === 'Delete' && actions.remove) { event.preventDefault(); actions.remove(); return }
  if (event.key === 'Escape' && actions.escape?.()) { event.preventDefault(); event.stopPropagation() }
}

/**
 * Esc presses a docked panel let through. Radix layers listen to Esc on the whole document, so a panel that
 * should only react inside its window cancels the event to stay open; it records it here so the window that
 * actually has the user's attention (for example the map) can still use the key.
 */
const passed = new WeakSet<Event>()

export function passEscape(event: Event) {
  event.preventDefault()
  passed.add(event)
}

/** True when nothing else used this Esc. */
export function escapeAvailable(event: Event) {
  return !event.defaultPrevented || passed.has(event)
}

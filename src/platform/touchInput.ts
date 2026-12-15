/**
 * The kind of pointer used last (mouse, touch or pen), read app-wide. With a finger or a pen the app does not put the cursor
 * in a text field by itself: that would open the on-screen keyboard without being asked (Angie, 14-12).
 */
let last: string = 'mouse'
if (typeof window !== 'undefined') window.addEventListener('pointerdown', event => { last = event.pointerType || 'mouse' }, { capture: true, passive: true })

/** Whether the last press was a finger or a pen. */
export function touchPointer() { return last === 'touch' || last === 'pen' }

/** Puts the focus in a text field only when it was not reached by touch (no keyboard pops up by itself). */
export function focusField(field: HTMLElement | null | undefined, options?: FocusOptions) {
  if (field && !touchPointer()) field.focus(options)
}

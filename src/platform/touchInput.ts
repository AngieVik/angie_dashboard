/**
 * The kind of pointer used last (mouse, touch or pen), read app-wide. With a finger or a pen the app does not put the cursor
 * in a text field by itself: that would open the on-screen keyboard without being asked (Angie, 14-12).
 */
let last: string = 'mouse'
if (typeof window !== 'undefined') window.addEventListener('pointerdown', event => { last = event.pointerType || 'mouse' }, { capture: true, passive: true })

/**
 * `data-hover` on the root while a mouse or a pen is in use: the styles of `:hover` ask for it (`:hover:where([data-hover] *)`), so
 * a finger leaves nothing highlighted. Not `@media (hover)`: Android answers for the touch screen even with a mouse connected.
 */
if (typeof window !== 'undefined') {
  const root = document.documentElement
  let hovering = window.matchMedia('(hover: hover)').matches
  root.toggleAttribute('data-hover', hovering)
  const follow = (on: boolean) => { if (on !== hovering) { hovering = on; root.toggleAttribute('data-hover', on) } }
  window.addEventListener('pointerdown', event => follow(event.pointerType !== 'touch'), { capture: true, passive: true })
  window.addEventListener('pointermove', event => { if (hovers(event)) follow(true) }, { capture: true, passive: true })
}

/** Whether the last press was a finger or a pen. */
export function touchPointer() { return last === 'touch' || last === 'pen' }

/**
 * Whether a movement shows what a press would do (nodes, figures, magnets). A finger only moves while it touches, so a movement
 * with nothing pressed comes from a mouse, or from a pen held near the screen, also in a browser that reports them as `touch` (Angie, 28-12).
 * Only for `pointermove`: the other events of a finger may come with no button.
 */
export function hovers(event: { pointerType: string; buttons: number }) { return event.pointerType !== 'touch' || event.buttons === 0 }

/** Puts the focus in a text field only when it was not reached by touch (no keyboard pops up by itself). */
export function focusField(field: HTMLElement | null | undefined, options?: FocusOptions) {
  if (field && !touchPointer()) field.focus(options)
}

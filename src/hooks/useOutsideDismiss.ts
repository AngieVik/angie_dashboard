import { useEffect, type RefObject } from 'react'

/* Ends a module's multiple selection when the pointer goes down outside its window.
   Menus, dialogs and notices opened from the module (portals) do not count as outside. */
export function useOutsideDismiss(ref: RefObject<HTMLElement | null>, active: boolean, dismiss: () => void) {
  useEffect(() => {
    if (!active) return
    const down = (event: PointerEvent) => {
      const node = ref.current, target = event.target
      if (!node || !(target instanceof Element)) return
      const frame = node.closest('[data-slot="module-frame"]') ?? node
      if (frame.contains(target) || target.closest('[data-radix-popper-content-wrapper], [role="dialog"], [role="alertdialog"], [data-sonner-toaster]')) return
      dismiss()
    }
    document.addEventListener('pointerdown', down, true)
    return () => document.removeEventListener('pointerdown', down, true)
  }, [ref, active, dismiss])
}

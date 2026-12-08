import { useCallback, useEffect, useState, type RefObject } from 'react'
import type { Panel } from './DrawingToolbar'

const PANEL_WIDTH = 240
// The drawing surface (Pizarra or Plano) the user touched last: Alt acts there when the focus is in no other one.
let lastSurface: Element | null = null

/**
 * Alt for the «Cable» of one surface: pressed and released alone it switches the cable on or off; held while clicking
 * or dragging it joins points only while it is down. `scope`: the surface's area.
 */
function useConnectKey(scope: RefObject<HTMLElement | null> | undefined, toggle: () => void, blocked?: { readonly current: boolean }) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const area = scope?.current
    if (!area) return
    let down = false, used = false
    const mine = () => area.contains(document.activeElement) || (lastSurface === area && !document.activeElement?.closest('[data-drawing-surface]'))
    const touch = () => { lastSurface = area }
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Alt') { if (down) used = true; return }
      if (event.repeat || !mine() || blocked?.current) return
      // Without this the browser on Windows takes Alt to its own menu.
      event.preventDefault(); down = true; used = false; setHeld(true)
    }
    const keyup = (event: KeyboardEvent) => {
      if (event.key !== 'Alt' || !down) return
      event.preventDefault(); down = false; setHeld(false)
      if (!used && !blocked?.current) toggle()
    }
    const pointer = () => { if (down) used = true }
    const reset = () => { down = false; setHeld(false) }
    area.setAttribute('data-drawing-surface', '')
    area.addEventListener('pointerdown', touch, true)
    document.addEventListener('keydown', keydown, true)
    document.addEventListener('keyup', keyup, true)
    document.addEventListener('pointerdown', pointer, true)
    window.addEventListener('blur', reset)
    return () => {
      area.removeEventListener('pointerdown', touch, true)
      document.removeEventListener('keydown', keydown, true)
      document.removeEventListener('keyup', keyup, true)
      document.removeEventListener('pointerdown', pointer, true)
      window.removeEventListener('blur', reset)
      if (lastSurface === area) lastSurface = null
    }
  }, [scope, toggle, blocked])
  return held
}

export function useDrawingTools(scope?: RefObject<HTMLElement | null>, blocked?: { readonly current: boolean }) {
  const [panels, setPanels] = useState<Panel[]>([])
  // Side column width in unzoomed px; it stays put when the window resizes.
  const [panelWidth, setPanelWidth] = useState(PANEL_WIDTH)
  // Several figures and strokes can be selected; `selected` is the only one when there is just one.
  const [selection, setSelection] = useState<string[]>([])
  const [fixed, setFixed] = useState(false)
  // «Cable»: dragged points join the point or line they are dropped on. Alt switches it; held, it is on while down.
  const [cable, setConnect] = useState(false)
  const toggleCable = useCallback(() => setConnect(value => !value), [])
  const held = useConnectKey(scope, toggleCable, blocked)
  const connect = cable || held
  const select = useCallback((id: string | null) => setSelection(id ? [id] : []), [])
  const selectMany = useCallback((ids: string[]) => setSelection([...new Set(ids)]), [])
  const show = useCallback((panel: Panel) => setPanels(previous => previous.includes(panel) ? previous : [...previous, panel]), [])
  const hide = useCallback((panel: Panel) => setPanels(previous => previous.filter(p => p !== panel)), [])
  const hideAll = useCallback(() => setPanels([]), [])
  function toggle(panel: Panel) {
    setPanels(previous => previous.includes(panel) ? previous.filter(p => p !== panel) : [...previous, panel])
  }
  const selected = selection.length === 1 ? selection[0]! : null
  return { panels, show, hide, hideAll, toggle, panelWidth, setPanelWidth, selected, select, selection, selectMany, fixed, setFixed, connect, setConnect }
}

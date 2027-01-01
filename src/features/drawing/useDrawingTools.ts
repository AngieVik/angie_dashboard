import { useCallback, useEffect, useState, type RefObject } from 'react'
import type { Panel } from './DrawingToolbar'

const PANEL_WIDTH = 240
// The surface's area is marked as a drawing surface: the middle button moves it, not the desktop.
function useSurfaceMark(scope: RefObject<HTMLElement | null> | undefined) {
  useEffect(() => { scope?.current?.setAttribute('data-drawing-surface', '') }, [scope])
}

export type BaseTool = 'polyline' | 'select'
/** The last of Plumín or Seleccionar used. It lives in the module, so closing «Herramientas» does not forget it. */
export function useBaseTool(mode: string): BaseTool {
  const [base, setBase] = useState<BaseTool>('select')
  if ((mode === 'polyline' || mode === 'select') && mode !== base) setBase(mode)
  return base
}

export function useDrawingTools(scope?: RefObject<HTMLElement | null>) {
  useSurfaceMark(scope)
  const [panels, setPanels] = useState<Panel[]>([])
  // Side column width in unzoomed px; it stays put when the window resizes.
  const [panelWidth, setPanelWidth] = useState(PANEL_WIDTH)
  // Several figures and strokes can be selected; `selected` is the only one when there is just one.
  const [selection, setSelection] = useState<string[]>([])
  const [fixed, setFixed] = useState(false)
  const select = useCallback((id: string | null) => setSelection(id ? [id] : []), [])
  const selectMany = useCallback((ids: string[]) => setSelection([...new Set(ids)]), [])
  // Angie (15-12): every group, «Objetos y formas» too, opens and closes on its own; the column stays while any is open.
  const show = useCallback((panel: Panel) => setPanels(previous => previous.includes(panel) ? previous : [...previous, panel]), [])
  const hide = useCallback((panel: Panel) => setPanels(previous => previous.filter(p => p !== panel)), [])
  const hideAll = useCallback(() => setPanels([]), [])
  // The column's button hides it with its groups and shows them again («Herramientas», «Objetos y formas» and «Información» when none was open).
  const [stash, setStash] = useState<Panel[]>([])
  function toggleColumn() {
    if (panels.length) { setStash(panels); setPanels([]) } else setPanels(stash.length ? stash : ['tools', 'geometry', 'info'])
  }
  // Each group's button adds its group to the column or takes it out (the last one out closes the column).
  function toggle(panel: Panel) {
    setPanels(previous => previous.includes(panel) ? previous.filter(p => p !== panel) : [...previous, panel])
  }
  const selected = selection.length === 1 ? selection[0]! : null
  return { panels, show, hide, hideAll, toggle, toggleColumn, panelWidth, setPanelWidth, selected, select, selection, selectMany, fixed, setFixed }
}

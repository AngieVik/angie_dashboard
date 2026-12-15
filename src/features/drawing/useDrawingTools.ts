import { useCallback, useEffect, useState, type RefObject } from 'react'
import type { Panel } from './DrawingToolbar'

const PANEL_WIDTH = 240
// The surface's area is marked as a drawing surface: the middle button moves it, not the desktop.
function useSurfaceMark(scope: RefObject<HTMLElement | null> | undefined) {
  useEffect(() => { scope?.current?.setAttribute('data-drawing-surface', '') }, [scope])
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
  // «Objetos y formas» (with Edición inside, Angie 14-12) is always in the open column, first; the other groups come and go.
  const withMain = (list: Panel[]): Panel[] => list.length && !list.includes('geometry') ? ['geometry', ...list] : list
  const show = useCallback((panel: Panel) => setPanels(previous => previous.includes(panel) ? withMain(previous) : withMain([...previous, panel])), [])
  const hide = useCallback((panel: Panel) => setPanels(previous => panel === 'geometry' ? previous : previous.filter(p => p !== panel)), [])
  const hideAll = useCallback(() => setPanels([]), [])
  // The column's button hides it with its groups and shows them again («Objetos y formas» alone when none was open).
  const [stash, setStash] = useState<Panel[]>([])
  function toggleColumn() {
    if (panels.length) { setStash(panels); setPanels([]) } else setPanels(stash.length ? stash : ['geometry'])
  }
  // The button of «Objetos y formas» opens the column with only that group, or hides the column; the others add or take out their group.
  function toggle(panel: Panel) {
    if (panel === 'geometry') { if (panels.length) { setStash(panels); setPanels([]) } else setPanels(['geometry']); return }
    setPanels(previous => previous.includes(panel) ? previous.filter(p => p !== panel) : withMain([...previous, panel]))
  }
  const selected = selection.length === 1 ? selection[0]! : null
  return { panels, show, hide, hideAll, toggle, toggleColumn, panelWidth, setPanelWidth, selected, select, selection, selectMany, fixed, setFixed }
}

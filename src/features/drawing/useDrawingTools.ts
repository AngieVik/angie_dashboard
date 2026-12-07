import { useCallback, useState } from 'react'
import type { Panel } from './DrawingToolbar'

const PANEL_WIDTH = 240

export function useDrawingTools() {
  const [panels, setPanels] = useState<Panel[]>([])
  // Side column width in unzoomed px; it stays put when the window resizes.
  const [panelWidth, setPanelWidth] = useState(PANEL_WIDTH)
  // Several figures and strokes can be selected; `selected` is the only one when there is just one.
  const [selection, setSelection] = useState<string[]>([])
  const [fixed, setFixed] = useState(false)
  // «Cable»: dragged points join the point or line they are dropped on (Ctrl does the same while held).
  const [connect, setConnect] = useState(false)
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

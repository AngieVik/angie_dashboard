import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent, RefObject } from 'react'
import { useViewportInteraction } from '../../layout/ViewportContext'

interface Drag { id: string; pointerId: number; x: number; y: number; moved: boolean; beforeId?: string | null }

/** Drags a line by its margin. The margin also holds the mark of a task and the arrow of a title, so a press that does not move is left to them. */
export function useSheetReorder(list: RefObject<HTMLOListElement | null>, onMove: (id: string, beforeId: string | null) => void) {
  const { blocked, blockedRef } = useViewportInteraction()
  const drag = useRef<Drag | null>(null), dragged = useRef(false)
  const [preview, setPreview] = useState<{ id: string; beforeId?: string | null } | null>(null)
  const cancel = useCallback(() => { drag.current = null; setPreview(null) }, [])
  useEffect(() => {
    // The viewport owns two-finger gestures; discard the uncommitted reorder.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (blocked) cancel()
  }, [blocked, cancel])
  function start(event: PointerEvent<HTMLElement>, id: string) {
    dragged.current = false
    if (blockedRef.current || event.button !== 0) return
    drag.current = { id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
  }
  function move(event: PointerEvent<HTMLElement>) {
    const current = drag.current, node = list.current
    if (!current || current.pointerId !== event.pointerId || blockedRef.current || !node) return
    if (!current.moved) {
      if (Math.hypot(event.clientX - current.x, event.clientY - current.y) <= 4) return
      current.moved = dragged.current = true
      event.currentTarget.setPointerCapture?.(event.pointerId)
    }
    event.preventDefault()
    event.stopPropagation()
    const bounds = node.getBoundingClientRect()
    if (event.clientY < bounds.top + 24) node.scrollBy?.(0, -12)
    else if (event.clientY > bounds.bottom - 24) node.scrollBy?.(0, 12)
    const rows = Array.from(node.querySelectorAll<HTMLElement>('[data-line-id]'))
    // A title takes its section with it, so it only lands between sections.
    const section = rows.find(row => row.dataset.lineId === current.id)?.dataset.kind === 'title'
    // Screen-space midpoints include the dashboard zoom and internal scrolling.
    const target = rows.find(row => (!section || row.dataset.kind === 'title') && event.clientY < row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2)
    current.beforeId = target?.dataset.lineId ?? null
    setPreview(before => before?.id === current.id && before.beforeId === current.beforeId ? before : { id: current.id, beforeId: current.beforeId })
  }
  function finish(event: PointerEvent<HTMLElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    if (current.moved && !blockedRef.current && current.beforeId !== undefined && current.beforeId !== current.id) onMove(current.id, current.beforeId)
    cancel()
  }
  return { preview: blocked ? null : preview, marginProps: (id: string) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => start(event, id),
    onPointerMove: move, onPointerUp: finish, onPointerCancel: cancel,
    // The press that ends a drag does not mark the task nor fold the title.
    onClickCapture: (event: MouseEvent<HTMLElement>) => { if (dragged.current) { dragged.current = false; event.preventDefault(); event.stopPropagation() } },
  }) }
}

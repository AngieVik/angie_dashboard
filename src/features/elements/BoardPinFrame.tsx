import { useState } from 'react'
import type { DocumentElement, ElementVisual, PinUnit, Position } from '../../domain/document/types'
import { RotateHandle, ScaleFrame, type Turn } from '../drawing/SelectionBox'
import { turn, type Frame, type Projection } from '../drawing/shapeGeometry'
import { getPinBox } from './iconCatalog'
import { boardPinScale, pinBaseLength, pinShape, pinSizeForLength, reachablePinLength, type SizeLimits } from './pinSize'

export type BoardPinChange = { visual: ElementVisual; position: Position }

/** Selection frame of a Pizarra pin selected on its own: corners and sides size it (always in proportion) and the arcs turn it. */
export function BoardPinFrame({ element, shown, projection, viewScale, metersPerUnit, zoom, ranges, onPreview, onCommit }: {
  element: DocumentElement & { position: Position }
  /** The pin as it is previewed while its size changes: the frame follows it. */
  shown?: BoardPinChange | null
  projection: Projection; viewScale: number; metersPerUnit: number; zoom: number
  /** Sizes a pin may take on the Pizarra, per unit (Configuración). */
  ranges: Record<PinUnit, SizeLimits>
  onPreview: (change: BoardPinChange | null) => void; onCommit: (change: BoardPinChange) => void
}) {
  const [busy, setBusy] = useState<'scale' | 'turn' | null>(null)
  const { visual } = element, rotation = visual.rotation ?? 0
  const at = projection.screen(element.position)
  // Screen px per base unit, as the pin layer draws it.
  const unit = boardPinScale(visual, metersPerUnit, viewScale, zoom) * viewScale
  const box = getPinBox(pinShape(visual, unit))
  const frame: Frame = { left: at.x - box.width / 2, right: at.x + box.width / 2, top: at.y - box.height / 2, bottom: at.y + box.height / 2 }
  const pixelsPerMetre = viewScale / metersPerUnit
  const changed = (a: number, b: number) => Math.abs(a - b) > 1e-6
  // The stretched frame becomes a pin of the same proportions: the side or corner that did not move stays put.
  function scaled(next: Frame): BoardPinChange {
    const w = next.right - next.left, h = next.bottom - next.top
    const left = changed(next.left, frame.left), right = changed(next.right, frame.right)
    const top = changed(next.top, frame.top), bottom = changed(next.bottom, frame.bottom)
    const wide = left || right, tall = top || bottom
    const wanted = wide && tall ? Math.max(w / box.width, h / box.height) : wide ? w / box.width : tall ? h / box.height : 1
    const range = ranges[visual.unit]
    const length = unit * pinBaseLength(visual), reached = reachablePinLength(visual, wanted * length, pixelsPerMetre, zoom, range, null)
    const k = reached / length, width = box.width * k, height = box.height * k
    const x = left && !right ? frame.right - width / 2 : right && !left ? frame.left + width / 2 : at.x
    const y = top && !bottom ? frame.bottom - height / 2 : bottom && !top ? frame.top + height / 2 : at.y
    return { visual: { ...visual, size: pinSizeForLength(visual.unit, reached, pixelsPerMetre, zoom, range) },
      position: projection.world(turn({ x, y }, at, rotation)) }
  }
  // The frame drawn: the one of the previewed size while a handle is dragged.
  const shownFrame = (() => {
    if (busy !== 'scale' || !shown) return frame
    const c = projection.screen(shown.position), size = getPinBox(pinShape(shown.visual, boardPinScale(shown.visual, metersPerUnit, viewScale, zoom) * viewScale))
    return { left: c.x - size.width / 2, right: c.x + size.width / 2, top: c.y - size.height / 2, bottom: c.y + size.height / 2 }
  })()
  const turned = (deg: number): BoardPinChange => ({ visual: { ...visual, rotation: ((rotation + deg) % 360 + 360) % 360 }, position: element.position })
  return <svg className="board-pin-frame" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }}>
    {busy !== 'turn' && <ScaleFrame frame={shownFrame} angle={rotation} padding={4} shiftCorner="ratio"
      onScale={next => { setBusy(next ? 'scale' : null); onPreview(next && scaled(next)) }}
      onCommit={next => { setBusy(null); onCommit(scaled(next)) }} />}
    {busy !== 'scale' && <RotateHandle points={[{ x: frame.left, y: frame.top }, { x: frame.right, y: frame.bottom }]} padding={4} tilt={rotation} base={rotation}
      onTurn={(next: Turn | null) => { setBusy(next ? 'turn' : null); onPreview(next && turned(next.angle)) }}
      onRotate={(_center, deg) => { setBusy(null); onCommit(turned(deg)) }} />}
  </svg>
}

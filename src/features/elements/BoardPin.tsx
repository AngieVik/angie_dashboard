import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent, RefObject } from 'react'
import type { DocumentElement, PinNameColor, Position } from '../../domain/document/types'
import { Popover, PopoverContent, PopoverAnchor } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import styles from './BoardPin.module.css'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { clampPinPosition } from './elementCommands'
import { boardPinScale, pinShape } from './pinSize'
import { pinTextFontSize } from './pinText'
import { getPinBox, ICON_CATALOG } from './iconCatalog'
import { getPinNameLayout, PIN_NAME_COLORS, pinNameLines, pinNameStyle, pinTransform } from './pinPresentation'
import { boardDelta } from '../board/boardViewport'
import type { BoardViewportState } from '../board/boardViewport'
import type { Size } from '../../layout/layoutTypes'

interface BoardPinProps {
  element: DocumentElement; selected: boolean; enabled: boolean; surface: RefObject<HTMLDivElement | null>
  /** Opacity chosen in the Grupos panel (pin and name). */
  opacity?: number
  /** `additive`: Ctrl + click adds the pin to the selection or takes it out; `moved`: after dragging it. */
  onSelect: (options?: { additive?: boolean; moved?: boolean }) => void; onEdit?: () => void; onMove: (position: Position) => void
  onNameMove?: (offset: Position) => void; onNameColor?: (color: PinNameColor) => void
  view?: BoardViewportState; viewportSize?: Size
  /** Calibration of the Pizarra (metres per board unit) and the module zoom, for pins in metres or px. */
  metersPerUnit?: number; zoom?: number
  /** One of several selected: the name stays with the pin. */
  grouped?: boolean
  /** While the pin or its name is dragged (the selection frame hides). */
  onGesture?: (active: boolean) => void
}
// Preview `scale` is board units per base unit; `nameOffset` is in base units, like the stored one.
type PinPreview = { position: Position; scale: number; nameOffset?: Position }
export function BoardPin({ element, selected, enabled, surface, onSelect, onEdit, onMove, onNameMove, onNameColor, view = { scale: 1, offsetX: 0, offsetY: 0 }, viewportSize, metersPerUnit = 1, zoom = 1, grouped = false, onGesture, opacity }: BoardPinProps) {
  const { blocked, blockedRef } = useViewportInteraction()
  const [preview, setPreview] = useState<PinPreview | null>(null)
  const [colorsOpen, setColorsOpen] = useState(false)
  const lastTap = useRef<{ kind: 'move' | 'name'; time: number; x: number; y: number } | null>(null)
  const gesture = useRef<{ kind: 'move' | 'name'; pointerId: number; x: number; y: number; origin: Position; nameOffset: Position; scale: number; moved: boolean; next: PinPreview | null } | null>(null)
  const suppressClick = useRef(false)
  const notify = useRef(onGesture)
  useEffect(() => { notify.current = onGesture }, [onGesture])
  const cancel = useCallback(() => { if (gesture.current?.moved) notify.current?.(false); gesture.current = null; setPreview(null) }, [])
  useEffect(() => {
    if (blocked || !enabled) {
      // The viewport owns two-finger gestures; discard uncommitted manipulation and taps.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      cancel()
      setColorsOpen(false)
      lastTap.current = null
    }
  }, [blocked, enabled, cancel])
  if (!element.position || !element.pinVisible) return null
  const scale = boardPinScale(element.visual, metersPerUnit, view.scale, zoom)
  const visual = pinShape(element.visual, preview?.scale ?? scale)
  const position = preview?.position ?? clampPinPosition(element.position, element.visual)
  const box = getPinBox(visual)
  const nameElement = { ...element, visual, nameOffset: preview?.nameOffset ?? element.nameOffset }
  const nameOffset = getPinNameLayout(nameElement).offset
  function start(event: PointerEvent<HTMLButtonElement>, wanted: 'move' | 'name') {
    if (!enabled || blockedRef.current || event.button !== 0 || !element.position) return
    // The name is moved only on a pin selected on its own; otherwise it carries the pin.
    const kind = wanted === 'name' && selected && !grouped ? 'name' : 'move'
    event.stopPropagation(); event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    suppressClick.current = false
    gesture.current = { kind, pointerId: event.pointerId, x: event.clientX, y: event.clientY, origin: position,
      nameOffset, scale: visual.scale, moved: false, next: null }
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current, rect = surface.current?.getBoundingClientRect()
    if (!current || current.pointerId !== event.pointerId || blockedRef.current || !rect?.width) return
    if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > 4) {
      if (!current.moved) onGesture?.(true)
      current.moved = true
      lastTap.current = null
    }
    if (!current.moved) return
    event.stopPropagation()
    const { x: dx, y: dy } = boardDelta({ x: event.clientX - current.x, y: event.clientY - current.y }, rect, view, viewportSize ?? { width: surface.current!.clientWidth || rect.width, height: surface.current!.clientHeight || rect.height })
    if (current.kind === 'name') {
      const requested = { x: current.nameOffset.x + dx, y: current.nameOffset.y + dy }
      // The board has no firm origin any more: the name goes wherever it is dropped.
      current.next = { position: current.origin, scale: current.scale, nameOffset: { x: requested.x / current.scale, y: requested.y / current.scale } }
    } else {
      const next = clampPinPosition({ x: current.origin.x + dx, y: current.origin.y + dy }, element.visual)
      current.next = { position: next, scale: current.scale }
    }
    setPreview(current.next)
  }
  function finish(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return
    event.stopPropagation()
    if (!blockedRef.current && enabled) {
      onSelect({ additive: event.shiftKey, moved: current.moved })
      // The click that follows would select it again.
      suppressClick.current = true
      if (current.next) {
        if (current.kind === 'name') onNameMove?.(current.next.nameOffset!)
        else onMove(current.next.position)
      }
      if (!current.moved && event.pointerType === 'touch') {
        const previous = lastTap.current, time = Date.now()
        if (previous && previous.kind === current.kind && time - previous.time <= 350 && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= 24) {
          event.preventDefault()
          onEdit?.(); lastTap.current = null
        } else lastTap.current = { kind: current.kind, time, x: event.clientX, y: event.clientY }
      }
    }
    cancel()
  }
  function select() {
    if (enabled && !blockedRef.current && !suppressClick.current) onSelect()
    suppressClick.current = false
  }
  function edit(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation()
    if (enabled && !blockedRef.current && !suppressClick.current) { lastTap.current = null; onEdit?.() }
  }
  const interactive = enabled && !blocked
  return <div className={`board-pin ${styles.base}`} data-element-id={element.id} data-selected={selected} data-grouped={grouped} style={{ position: 'absolute', left: position.x, top: position.y, width: box.width, height: box.height, transform: 'translate(-50%, -50%)', pointerEvents: interactive ? 'auto' : 'none', opacity: opacity !== undefined && opacity < 1 ? opacity : undefined }}>
    <button type="button" className="board-pin-visual" aria-label={`Seleccionar ${element.name}`} aria-pressed={selected} disabled={!interactive}
      style={{ width: box.width, height: box.height, opacity: element.visual.opacity }} onPointerDown={event => start(event, 'move')} onPointerMove={move} onPointerUp={finish}
      onPointerCancel={() => { lastTap.current = null; cancel() }} onLostPointerCapture={cancel} onClick={select} onDoubleClick={edit}>
      {visual.type === 'asset' ? <img src={ICON_CATALOG[visual.assetId].path} alt={ICON_CATALOG[visual.assetId].name} draggable={false}
        style={{ width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'center', transform: pinTransform(visual) }} /> :
        <span className="board-pin-emoji" aria-hidden="true" style={{ display: 'block', fontSize: pinTextFontSize(visual.value) * visual.scale, lineHeight: `${64 * visual.scale}px`, transform: pinTransform(visual) }}>{visual.value}</span>}
    </button>
    {!element.nameHidden && <Popover open={colorsOpen && interactive} onOpenChange={setColorsOpen}>
      <PopoverAnchor asChild><button type="button" className={`board-pin-name ${styles.name}`} aria-label={`Mover nombre de ${element.name}`}
        aria-haspopup="dialog" aria-expanded={colorsOpen && interactive} disabled={!interactive} style={{ ...pinNameStyle(nameElement), opacity: element.visual.opacity }}
        onPointerDown={event => start(event, 'name')} onPointerMove={move} onPointerUp={finish}
        onPointerCancel={() => { lastTap.current = null; cancel() }} onLostPointerCapture={cancel} onClick={select}
        onDoubleClick={edit}
        onKeyDown={event => { if ((event.key === 'Enter' || event.key === ' ') && interactive && !blockedRef.current) { event.preventDefault(); event.stopPropagation(); setColorsOpen(true) } }}>
        {pinNameLines(element.name).join('\n')}
      </button></PopoverAnchor>
      <PopoverContent className={`pin-name-palette ${styles.palette}`} aria-label="Colores del nombre" onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()} onCloseAutoFocus={event => event.preventDefault()}>
        {(Object.entries(PIN_NAME_COLORS) as [PinNameColor, typeof PIN_NAME_COLORS[PinNameColor]][]).map(([color, theme]) =>
          <Button key={color} className={styles.paletteOption} aria-label={theme.label} aria-pressed={(element.nameColor ?? 'dark') === color}
            style={{ backgroundColor: theme.backgroundColor, color: theme.color }} onClick={event => {
              event.stopPropagation()
              if (!enabled || blockedRef.current) return
              onNameColor?.(color); setColorsOpen(false)
            }}>{theme.label}</Button>)}
      </PopoverContent>
    </Popover>}
  </div>
}

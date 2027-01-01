import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Stage, Layer, Rect, Image, Line, Circle, Group, Shape } from 'react-konva'
import { flushSync } from 'react-dom'
import type Konva from 'konva'
import type { CSSProperties, PointerEvent, RefObject } from 'react'
import type { BoardStroke, DrawingShape, Position } from '../../domain/document/types'
import type { DocumentStore } from '../document/documentStore'
import type { DocumentCommand } from '../../domain/document/documentCommand'
import { replaceBoard } from '../document/documentEdits'
import { useDocumentStore } from '../document/documentStore'
import type { BoardImageSession } from './useBoardImage'
import type { BoardAction } from './boardTypes'
import { boardReducer, createBoardState } from './boardReducer'
import { INPUT_BUDGETS, STROKE_LIMIT_DETAIL, STROKE_LIMIT_ERROR } from '../../domain/input/inputBudgets'
import { BOARD_ZOOM_MAX, BOARD_ZOOM_MIN, boardDelta, getBoardBounds, toBoardPosition } from './boardViewport'
import { REAL_SIZE_METERS_PER_UNIT, boardMeters, formatGridValue, gridEdgeInset, gridLayout, snapToGrid } from './boardGrid'
import { GRID_UNITS } from '../settings/drawingPreferences'
import { initialPinSize, pinRanges } from '../settings/pinPreferences'
import { useBoardViewportGestures } from './useBoardViewportGestures'
import { moveBoardImage, resizeBoardImage } from './boardImageGeometry'
import type { BoardImageLayout } from './boardImageGeometry'
import { drawingHistory, recordDrawingEdit, replayDrawingEdit } from '../drawing/drawingHistory'
import { createDraftStore } from '../drawing/draftStore'
import { HeldPanel } from '../drawing/HeldPanel'
import { useMoving } from '../drawing/useMoving'
import { createGuideStore } from '../drawing/guideStore'
import { figureData } from '../drawing/figureData'
import { createPointStore } from '../drawing/penPoints'
import { ExportTools, ImportExportTools, DrawingToolbar, type DrawingTool, type ExportOptions } from '../drawing/DrawingToolbar'
import { ObjectTools } from '../drawing/ObjectTools'
import { InfoTools } from '../drawing/InfoTools'
import { PinNameField } from '../elements/PinEditor'
import { boardSvg, canPickLocation, canvasMeasure, chooseSaveTarget, exportName, openExport, pictureToPng, pinIcons, saveExport, type SaveTarget } from './boardExport'
import { DrawingPanel } from '../drawing/DrawingPanel'
import { DrawingTools } from '../drawing/DrawingTools'
import { NodeTypeTools } from '../drawing/NodeTypeTools'
import { LineStyleLists } from '../drawing/ShapeStyleEditor'
import type { Layers } from '../drawing/GroupTree'
import { isLocked, stacked, unlockedOf, withoutLocked } from '../drawing/drawingOrder'
import { SelectionEditor } from '../drawing/SelectionEditor'
import { ScaleFrame } from '../drawing/SelectionBox'
import { DrawingImages, type ImageActions, type ImageMode } from '../drawing/DrawingImages'
import { InkSurface, type UnplugAt } from '../drawing/InkSurface'
import { inkAt, inkReferences, replaceInk } from '../drawing/inkGeometry'
import { ShapeSurface } from '../drawing/ShapeSurface'
import { canvasColorVars } from '../drawing/canvasColors'
import { figureName } from '../drawing/shapeLinks'
import { syncFigures } from '../drawing/shapeRing'
import { turnedPin } from '../elements/pinLook'
import { distance, drawingMembers, groupVisible, objectOpacity, placePoints, setAnchored, ghostOpacity, type Projection } from '../drawing/shapeGeometry'
import { useDrawingSelection } from '../drawing/useDrawingSelection'
import { useBaseTool, useDrawingTools } from '../drawing/useDrawingTools'
import drawingStyles from '../drawing/drawing.module.css'
import { Button } from '@/components/ui/button'
import { DrawingCursor } from '@/components/DrawingCursor'
import { QuickNote } from './QuickNote'
import { findQuickNotePlacement, getQuickNoteObstacles } from './findQuickNotePlacement'
import { noteFromCorner } from './noteGeometry'
import { BoardPin } from '../elements/BoardPin'
import { BoardPinFrame, type BoardPinChange } from '../elements/BoardPinFrame'
import { boardPinScale, pinCorners, pinShape, withPinUnit } from '../elements/pinSize'
import { getPinBox } from '../elements/iconCatalog'
import { updateElement } from '../elements/elementCommands'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { useSettings } from '../settings/useSettings'
import { planeArea, type Ruler } from '../drawing/measure'
import { describeFigure } from '../drawing/figureMeasure'
import { useModuleZoom } from '../../layout/ModuleZoomContext'
import { hasNavigation, readNavigation, writeNavigation } from '../../layout/navigationStorage'
import { notify, toast } from '@/components/ui/sonner'
import { editNotice } from '@/features/notices/editProblem'
import { textoNotificacion } from '@/features/notices/notificaciones'
import styles from './board.module.css'
import { Textarea } from '@/components/ui/textarea'
import noteStyles from './QuickNote.module.css'
import { tokenColor } from '@/styles/tokenColors'

// Pen width is in screen pixels; old eraser strokes keep their board width.
// Mesh lines in one path (a dense mesh has hundreds of them).
function GridLines({ columns, rows, size, width, color, crisp }: { columns: number[]; rows: number[]; size: { width: number; height: number }; width: number; color: string
  crisp: (value: number, width: number) => number }) {
  if (!columns.length && !rows.length) return null
  return <Shape listening={false} stroke={color} strokeWidth={width} sceneFunc={(context, shape) => {
    context.beginPath()
    for (const x of columns) { context.moveTo(crisp(x, width), 0); context.lineTo(crisp(x, width), size.height) }
    for (const y of rows) { context.moveTo(0, crisp(y, width)); context.lineTo(size.width, crisp(y, width)) }
    context.strokeShape(shape)
  }} />
}
function Stroke({ stroke, scale, ghost = false, shown = 1 }: { stroke: BoardStroke; scale: number; ghost?: boolean; shown?: number }) {
  const operation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over'
  const color = stroke.color ?? tokenColor('--color-default-stroke')
  const width = stroke.tool === 'eraser' ? stroke.width : stroke.width / (stroke.anchor ? 1 : scale)
  const shape = stroke.points.length === 1
    ? <Circle x={stroke.points[0]!.x} y={stroke.points[0]!.y} radius={width / 2} fill={color} opacity={(ghost ? ghostOpacity : 1) * (stroke.strokeOpacity ?? 1) * shown} globalCompositeOperation={operation} listening={false} />
    : <Line points={stroke.points.flatMap(point => [point.x, point.y])} stroke={color} strokeWidth={width}
      lineCap="round" lineJoin="round" opacity={(ghost ? ghostOpacity : 1) * (stroke.strokeOpacity ?? 1) * shown} globalCompositeOperation={operation} listening={false} />
  return stroke.anchor ? <Group x={stroke.anchor.x} y={stroke.anchor.y} scaleX={1 / scale} scaleY={1 / scale} listening={false}>{shape}</Group> : shape
}

// Board units ↔ screen px of the canvas at this zoom and offset.
function boardProjection(scale: number, offsetX: number, offsetY: number, meters: number): Projection {
  return {
    screen: p => ({ x: p.x * scale + offsetX, y: p.y * scale + offsetY }),
    world: p => ({ x: (p.x - offsetX) / scale, y: (p.y - offsetY) / scale }),
    pixelsPerUnit: () => scale / meters,
  }
}

export function BoardModule({ store, imageSession, imageInputRef, selectionReset = 0 }: {
  selectionReset?: number; store: DocumentStore; imageSession: BoardImageSession
  imageInputRef: RefObject<HTMLInputElement | null>
}) {
  const { document, documentGeneration } = useDocumentStore(store)
  const dismissImageError = imageSession.dismissError
  const noticeId = 'board-image-' + documentGeneration
  const shownRevision = useRef<number | null>(null)
  useEffect(() => {
    if (imageSession.error && shownRevision.current !== imageSession.noticeRevision) {
      shownRevision.current = imageSession.noticeRevision
      notify('boardImage', { detalle: imageSession.error.message, ampliado: imageSession.error.detail ?? '' }, { id: noticeId })
    }
  }, [imageSession.error, imageSession.noticeRevision, noticeId])
  useEffect(() => () => { dismissImageError(); toast.dismiss(noticeId) }, [dismissImageError, noticeId])
  const { blocked, blockedRef } = useViewportInteraction()
  const [state, setState] = useState(() => createBoardState(document.board))
  // Geometría column: where the Regla shows its measure and buttons.
  // Desconectar: the ink surface on top asks the figure surface for the unified point under the pointer.
  const unplugAt = useRef<UnplugAt | null>(null)
  const setUnplugAt = useCallback((unplug: UnplugAt | null) => { unplugAt.current = unplug }, [])
  const interaction = useRef(state)
  const [color, setColor] = useState(() => tokenColor('--color-default-stroke')), [width, setWidth] = useState(4), [opacity, setOpacity] = useState(1)
  const [focusNote, setFocusNote] = useState<string | null>(null), [newLabel, setNewLabel] = useState<string | null>(null)
  const workspace = useRef<HTMLDivElement>(null)
  const tools = useDrawingTools(workspace), baseTool = useBaseTool(state.mode)
  const imageActions = useRef<ImageActions>(null)
  const [imageMode, setImageMode] = useState<ImageMode>('move')
  // Recortar ends when another object is chosen.
  const [croppedId, setCroppedId] = useState<string | null>(null)
  if (imageMode === 'crop' && croppedId !== tools.selected) setImageMode('move')
  const toolbar = useRef<HTMLDivElement>(null), noteMeasure = useRef<HTMLDivElement>(null)
  // The tool in use, in the bar or in the column; with its group closed, the bar's cursor.
  function focusTool() {
    const bar = toolbar.current
    ;(bar?.closest('.board-module')?.querySelector<HTMLButtonElement>('[data-board-mode][aria-pressed="true"]') ?? bar?.querySelector<HTMLButtonElement>('[data-board-mode]'))?.focus()
  }
  const area = useRef<HTMLDivElement>(null), surface = useRef<HTMLDivElement>(null)
  const [inkPreview, setInkPreview] = useState<BoardStroke[] | null>(null)
  // What is being moved, turned or edited, drawn faded under its new version.
  const [ghost, setGhost] = useState<string[]>([])
  // Where the selected pins go while the selection group moves or turns.
  const [moving, setMoving] = useState<Map<string, Position> | null>(null)
  // A pin sized or turned with its frame, and whether a pin or its name is being dragged (the frame hides then).
  const [pinEdit, setPinEdit] = useState<(BoardPinChange & { id: string }) | null>(null)
  const [pinDragging, setPinDragging] = useState(false)
  // «Imán a la malla» button of the toolbar (Pizarra only).
  const [gridSnap, setGridSnap] = useState(false)
  const pointer = useRef<number | null>(null)
  const emptyPointer = useRef<{ id: number; x: number; y: number } | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  // The module zoom sizes the interface; the canvas keeps its own zoom (wheel, Ctrl +/−, pinch).
  const { scale, navigationKey, fitContentRef } = useModuleZoom()
  const canvasKey = navigationKey ? navigationKey + '.canvas' : undefined
  const [view, setView] = useState(() => readNavigation(canvasKey))
  const viewMoving = useMoving(view)
  // A Pizarra opened for the first time in this session shows 0,0 in the middle of the canvas.
  const centred = useRef(hasNavigation(canvasKey))
  useEffect(() => { writeNavigation(canvasKey, view) }, [canvasKey, view])
  // Canvas area already seen, in board units: the navigation limits keep it reachable.
  const [explored, setExplored] = useState({ left: 0, top: 0, right: 0, bottom: 0 })
  const previousSize = useRef({ width: 0, height: 0 })
  const stages = useRef<(Konva.Stage | null)[]>([])
  const [imagePreview, setImagePreview] = useState<{ image: typeof imageSession.image; layout: BoardImageLayout } | null>(null)
  if (blocked && imagePreview) setImagePreview(null)
  const imageGesture = useRef<{ id: number; origin: Position; initial: BoardImageLayout; result: BoardImageLayout; image: typeof imageSession.image; view: typeof view; size: typeof size; rect: DOMRect } | null>(null)
  const cancelImage = useCallback(() => { imageGesture.current = null; setImagePreview(null) }, [])
  const imageLayout = imagePreview?.image === imageSession.image && !blocked && !imageSession.busy ? imagePreview?.layout ?? imageSession.layout : imageSession.layout
  const imageBounds = imageSession.image && imageLayout ? { right: Math.max(0, imageLayout.x + imageLayout.width), bottom: Math.max(0, imageLayout.y + imageLayout.height) } : { right: 0, bottom: 0 }
  // Scale 1:N from Configuración (real size at 1:1); it replaces the old per-document calibration.
  const { boardScale, boardUnit, pins: { board: pinPreferences } } = useSettings().settings.drawing
  const ranges = pinRanges(pinPreferences)
  // The Pizarra's one unit (mm, cm or m) for the mesh, the ruler, the unit button and pin sizes.
  const unitMetres = GRID_UNITS[boardUnit]
  // Kept while nothing changes, so the canvas layers worked out once per change (points, ends) are not redone at each pointer move.
  const scaledBoard = useMemo(() => ({ ...document.board, metersPerUnit: REAL_SIZE_METERS_PER_UNIT * boardScale }), [document.board, boardScale])
  const objectBounds = getBoardBounds({ width: 0, height: 0 }, scaledBoard, document.elements)
  const actualBounds = { ...objectBounds, right: Math.max(objectBounds.right, imageBounds.right), bottom: Math.max(objectBounds.bottom, imageBounds.bottom) }
  useLayoutEffect(() => {
    if (!fitContentRef) return
    const fitContent = () => {
      // A margin all round, so nothing touches the edges; never bigger than the screen (a far object would make it unmanageable).
      const margin = 20
      setView(previous => ({ ...previous, offsetX: margin - actualBounds.left * view.scale, offsetY: margin - actualBounds.top * view.scale }))
      return { width: Math.min(window.innerWidth - 20, Math.max(320, (actualBounds.right - actualBounds.left) * view.scale + 2 * margin, toolbar.current?.scrollWidth ?? 0)),
        height: Math.min(window.innerHeight - 80, Math.max(220, (actualBounds.bottom - actualBounds.top) * view.scale + 2 * margin) + (toolbar.current?.offsetHeight ?? 0)) }
    }
    fitContentRef.current = fitContent
    return () => { if (fitContentRef.current === fitContent) fitContentRef.current = null }
  }, [fitContentRef, actualBounds.left, actualBounds.top, actualBounds.right, actualBounds.bottom, view.scale])
  const contentBounds = { ...actualBounds, right: Math.max(size.width, actualBounds.right), bottom: Math.max(size.height, actualBounds.bottom) }
  const bounds = { left: Math.min(contentBounds.left, explored.left), top: Math.min(contentBounds.top, explored.top),
    right: Math.max(contentBounds.right, explored.right), bottom: Math.max(contentBounds.bottom, explored.bottom) }
  if (bounds.left < explored.left || bounds.top < explored.top || bounds.right > explored.right || bounds.bottom > explored.bottom) setExplored(bounds)
  const navigate = useCallback((next: typeof view) => {
    setView(next)
    setExplored(previous => ({ left: Math.min(previous.left, -next.offsetX / next.scale), top: Math.min(previous.top, -next.offsetY / next.scale),
      right: Math.max(previous.right, (size.width - next.offsetX) / next.scale), bottom: Math.max(previous.bottom, (size.height - next.offsetY) / next.scale) }))
  }, [size])
  const navigation = useBoardViewportGestures(view, size, bounds, navigate, surface, state.mode === 'pan')
  useLayoutEffect(() => {
    if (centred.current || !size.width || !size.height) return
    centred.current = true
    navigate({ scale: view.scale, offsetX: size.width / 2, offsetY: size.height / 2 })
  }, [size, view.scale, navigate])
  useLayoutEffect(() => {
    if (!area.current) return
    const node = area.current
    // While a left handle of this window is held (and a moment after, while the grid settles), the window
    // grows from the left: the drawing keeps its place on screen and more canvas appears on the left.
    const item = node.closest('.react-grid-item')
    let fromLeft = false, release: ReturnType<typeof setTimeout> | undefined
    function down(event: Event) {
      const target = event.target instanceof Element ? event.target : null
      clearTimeout(release)
      fromLeft = !!target && !!item?.contains(target) && !!target.closest('.react-resizable-handle-sw,.react-resizable-handle-w,.react-resizable-handle-nw')
    }
    function up() { if (fromLeft) release = setTimeout(() => { fromLeft = false }, 300) }
    function measure(sync = false) {
      const previous = previousSize.current, next = { width: node.clientWidth, height: node.clientHeight }
      if (!next.width || !next.height || (previous.width === next.width && previous.height === next.height)) return
      const update = () => {
        if (fromLeft && previous.width && next.width !== previous.width) setView(view => ({ ...view, offsetX: view.offsetX + next.width - previous.width }))
        setSize(next)
      }
      previousSize.current = next
      if (!sync) { update(); return }
      // Size and offset reach the screen in the same frame as the new window size, so the canvas does not shake.
      flushSync(update)
      for (const stage of stages.current) stage?.draw()
    }
    measure()
    const page = node.ownerDocument
    page.addEventListener('pointerdown', down, true)
    page.addEventListener('pointerup', up, true)
    page.addEventListener('pointercancel', up, true)
    const stop = () => { clearTimeout(release); page.removeEventListener('pointerdown', down, true); page.removeEventListener('pointerup', up, true); page.removeEventListener('pointercancel', up, true) }
    if (typeof ResizeObserver === 'undefined') return stop
    const observer = new ResizeObserver(() => measure(true))
    observer.observe(node)
    return () => { observer.disconnect(); stop() }
  }, [store])
  const apply = useCallback((command: DocumentCommand, merge?: string) => {
    if (store.getSnapshot().documentGeneration !== documentGeneration) return false
    try {
      if (!recordDrawingEdit(store, 'board', command, merge)) {
        notify('boardEdit', editNotice(store.getSnapshot().fileMessage, textoNotificacion('boardEditFailed'))); return false
      }
      return true
    } catch (error) { notify('boardEdit', editNotice(error, textoNotificacion('boardEditFailed'))); return false }
  }, [store, documentGeneration])
  const dispatch = useCallback((action: BoardAction) => {
    if (store.getSnapshot().documentGeneration !== documentGeneration) return false
    const board = store.getSnapshot().document.board
    if (action.type === 'point' && (interaction.current.draft?.points.length ?? 0) >= INPUT_BUDGETS.strokePoints) {
      notify('boardPoints', { detalle: STROKE_LIMIT_ERROR, ampliado: STROKE_LIMIT_DETAIL })
      action = { type: 'cancel' }
    }
    const next = boardReducer({ ...interaction.current, board }, action)
    if (next.board !== board && !apply(document => replaceBoard(document, next.board))) return false
    interaction.current = next
    setState(next)
    return true
  }, [store, documentGeneration, apply])
  // The Pizarra keeps its own pin selection, apart from Elementos, Dotaciones and Información (the Plano shares theirs).
  const [selectedId, onSelect] = useState<string | null>(null)
  const [resetSeen, setResetSeen] = useState(selectionReset)
  if (resetSeen !== selectionReset) { setResetSeen(selectionReset); onSelect(null) }
  useEffect(() => { dispatch({ type: 'select-note', id: null }) }, [selectionReset, dispatch])
  useEffect(() => {
    // The external viewport gesture cancels the stroke and pending empty selection.
    if (blocked) { pointer.current = null; emptyPointer.current = null; imageGesture.current = null; dispatch({ type: 'cancel' }) }
  }, [blocked, dispatch])
  function point(event: PointerEvent, clamp = false) {
    const rect = surface.current?.getBoundingClientRect()
    if (!rect?.width) return null
    const position = { x: clamp ? Math.max(rect.left, Math.min(rect.right, event.clientX)) : event.clientX,
      y: clamp ? Math.max(rect.top, Math.min(rect.bottom, event.clientY)) : event.clientY }
    return toBoardPosition(position, rect, view, size)
  }
  function start(event: PointerEvent<HTMLDivElement>) {
    if (blockedRef.current || !event.isPrimary || event.button !== 0) return
    const position = point(event)
    if (!position) return
    const mode = interaction.current.mode
    if (mode === 'image' && imageSession.image && imageSession.layout && !imageSession.busy) {
      if (event.target instanceof Element && event.target.closest('[data-image-move]')) {
        event.preventDefault()
        emptyPointer.current = null
        imageGesture.current = { id: event.pointerId, origin: { x: event.clientX, y: event.clientY }, initial: imageSession.layout,
          result: imageSession.layout, image: imageSession.image, view, size, rect: event.currentTarget.getBoundingClientRect() }
        event.currentTarget.setPointerCapture?.(event.pointerId)
        return
      }
    }
    const overObject = [...event.currentTarget.querySelectorAll('.board-pin,.quick-note')].some(node => {
      const rect = node.getBoundingClientRect()
      return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom
    })
    emptyPointer.current = overObject ? null : { id: event.pointerId, x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    if (mode !== 'pen') return
    event.preventDefault()
    pointer.current = event.pointerId
    dispatch({ type: 'start', id: crypto.randomUUID(), point: position, color, width, opacity })
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    const gesture = imageGesture.current
    if (gesture?.id === event.pointerId) {
      if (!blockedRef.current && gesture.image === imageSession.image && !imageSession.busy) imageSession.updateLayout(gesture.result)
      cancelImage()
      return
    }
    const empty = emptyPointer.current
    emptyPointer.current = null
    if (pointer.current === event.pointerId) {
      pointer.current = null
      dispatch(blockedRef.current ? { type: 'cancel' } : { type: 'finish', place: tools.fixed ? stroke => setAnchored(stroke, true, projection) : undefined })
    }
    if (empty?.id === event.pointerId && !blockedRef.current && Math.hypot(event.clientX - empty.x, event.clientY - empty.y) <= 4) {
      if (interaction.current.mode === 'image') dispatch({ type: 'mode', mode: 'select' })
      tools.select(null); dispatch({ type: 'select-note', id: null }); onSelect?.(null)
    }
  }
  // The note button arms the note tool; the next click places the note there.
  function addNote(at?: Position, box?: { width: number; height: number }) {
    if (blockedRef.current || !size.width || !size.height) return
    const current = store.getSnapshot().document
    const rect = surface.current?.getBoundingClientRect()
    if (!rect?.width || !rect.height) return
    const clips = [surface.current?.closest('.module-content'), surface.current?.closest('[data-testid="mobile-viewport"]')]
      .flatMap(node => node ? [node.getBoundingClientRect()] : [])
    const left = Math.max(0, rect.left, ...clips.map(clip => clip.left)), top = Math.max(0, rect.top, ...clips.map(clip => clip.top))
    const right = Math.min(window.innerWidth, rect.right, ...clips.map(clip => clip.right)), bottom = Math.min(window.innerHeight, rect.bottom, ...clips.map(clip => clip.bottom))
    const visible = { x: ((left - rect.left) * size.width / rect.width - view.offsetX) / view.scale,
      y: ((top - rect.top) * size.height / rect.height - view.offsetY) / view.scale,
      width: Math.max(0, right - left) * size.width / rect.width / view.scale, height: Math.max(0, bottom - top) * size.height / rect.height / view.scale }
    const occupied = getQuickNoteObstacles(current.board, current.elements, element => {
      const name = surface.current?.querySelector(`[data-element-id="${element.id}"] .board-pin-name`)
      return rect?.width ? (name?.getBoundingClientRect().width ?? 0) * size.width / rect.width / view.scale : 0
    })
    // Room for big letters from the start: the text fits itself to the note (Angie, 14-12).
    // Dragged, it takes the box's size (at least 40 × 30).
    const dimensions = box ? { width: Math.max(40, box.width), height: Math.max(30, box.height) } : { width: 180, height: Math.max(90, noteMeasure.current?.offsetHeight || 0) }
    // A click puts the note's top left corner there (Angie, 14-12).
    const position = at ? noteFromCorner(at, dimensions) : findQuickNotePlacement(visible, dimensions, occupied).position
    const id = crypto.randomUUID()
    pointer.current = null; emptyPointer.current = null
    if (!dispatch({ type: 'add-note', note: { id, title: '', text: '', scale: 1, position, ...dimensions } })) return
    onSelect?.(null); setFocusNote(id)
  }
  const history = drawingHistory(store, 'board')
  function replay(direction: 'undo' | 'redo') {
    if (blockedRef.current) return
    pointer.current = null
    dispatch({ type: 'cancel' })
    try {
      if (drawingHistory(store, 'board')[direction].length && !replayDrawingEdit(store, 'board', direction)) {
        notify('boardEdit', editNotice(store.getSnapshot().fileMessage, textoNotificacion('editRestoreFailed')))
      }
    }
    catch (error) { notify('boardEdit', editNotice(error, textoNotificacion('editRestoreFailed'))) }
  }
  useEffect(() => {
    function cancelDrawing(event: KeyboardEvent) {
      if (event.key === 'Escape' && pointer.current !== null) {
        pointer.current = null
        dispatch({ type: 'cancel' })
      }
    }
    window.addEventListener('keydown', cancelDrawing)
    return () => window.removeEventListener('keydown', cancelDrawing)
  }, [dispatch])
  // A slider of Edición shows its figures before they are saved.
  const [shapeDraft, setShapeDraft] = useState<DrawingShape[] | null>(null)
  // A text label shows what is being typed in its field (Angie, 1-1); only on the canvas, the editor keeps the saved one.
  const [labelDraft, setLabelDraft] = useState<{ id: string; text: string } | null>(null)
  // An opacity slider of Grupos shows its change before it is saved.
  const [layerDraft, setLayerDraft] = useState<Layers | null>(null)
  // The figure being drawn, measured live in Edición.
  const [draftStore] = useState(createDraftStore), [pointStore] = useState(createPointStore), [guideStore] = useState(createGuideStore)
  const board = useMemo(() => { const drafted = shapeDraft ? { ...scaledBoard, shapes: shapeDraft } : scaledBoard; return layerDraft ? { ...drafted, ...layerDraft } : drafted }, [scaledBoard, shapeDraft, layerDraft])
  const typed = useMemo(() => labelDraft ? { ...board, labels: board.labels?.map(l => l.id === labelDraft.id ? { ...l, text: labelDraft.text } : l) } : board, [board, labelDraft])
  const projection = boardProjection(view.scale, view.offsetX, view.offsetY, boardMeters(board))
  // Unified points of figures follow the one that moved (shapeLinks).
  const patchBoard = (d: typeof document, patch: Partial<typeof board>) => replaceBoard(d, { ...d.board, ...patch,
    ...(patch.shapes ? { shapes: syncFigures(patch.shapes, d.board.shapes ?? [], projection) } : {}) })
  const change = (patch: Partial<typeof board>) => !blockedRef.current && apply(d => patchBoard(d, patch))
  function activate(mode: DrawingTool) {
    cancelImage(); pointer.current = null; emptyPointer.current = null
    setInkPreview(null); dispatch({ type: 'mode', mode })
  }
  function selectDrawing(id: string | null) {
    tools.select(id); onSelect?.(null); dispatch({ type: 'select-note', id: null })
  }

  const elementIds = new Set(document.elements.map(e => e.id))
  const shownPins = stacked(document.elements.filter(e => e.position && e.pinVisible && groupVisible(board, e.id)), board.stack, e => e.id)
  const pins = document.elements.filter(e => e.position)
  const placed = new Map(pins.map(e => [e.id, e.pinVisible]))
  function place(id: string, position: Position) {
    if (blockedRef.current) return
    // A pin added to the Pizarra (not moved) takes the size of Configuración > Pizarra.
    const element = document.elements.find(e => e.id === id)
    const visual = element && !element.position ? { visual: { ...element.visual, ...initialPinSize(pinPreferences) } } : {}
    if (apply(d => updateElement(d, id, { position, ...visual }))) {
      onSelect?.(id); activate('select')
    }
  }

  const pick = state.mode === 'place' && selectedId ? (p: Position) => place(selectedId, p)
    : state.mode === 'note' ? (p: Position) => addNote(p) : undefined
  // Nota rápida (Angie, 14-12): also by dragging its box, from any corner.
  const pickBox = state.mode === 'note' ? (a: Position, b: Position) => addNote({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }, { width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }) : undefined
  // Outline of each shown pin on screen, as BoardPin draws it (centred on its position).
  const pinOutlines = (surfaceProjection: Projection) => shownPins.map(e => {
    const at = surfaceProjection.screen(e.position!), box = getPinBox(pinShape(e.visual, boardPinScale(e.visual, boardMeters(board), view.scale, scale) * view.scale))
    return { id: e.id, at, points: pinCorners(at, box) }
  })
  // Selection, Supr/Esc/Ctrl+Z, colour, width, unit and transforms, as in the Plano (useDrawingSelection).
  const {
    selection, chooseMany: selectDrawings, choosePin, removeSelection, eraseObjects, chooseTool, selectionKeys,
    shownFixed, shownColor, shownWidth, shownOpacity, restyle, chooseUnit, moveSelection, rotateSelection, flipChosen, turnChosen, arrange, arrangeBeside, lock, clipboard,
  } = useDrawingSelection<BoardStroke>({
    pointStore, objects: board, tools, mode: state.mode, patch: patch => doc => patchBoard(doc, patch), apply, blocked: () => blockedRef.current,
    projection: () => projection, ink: stroke => stroke, withInk: (_stroke, ink) => ink as BoardStroke, styled: stroke => stroke.tool === 'pen',
    elementIds, selectedId, onSelect: id => onSelect?.(id), clearOther: () => dispatch({ type: 'select-note', id: null }),
    pins: shownPins.map(e => ({ id: e.id, at: e.position!, fixed: e.visual.unit === 'screen' })), pinOutlines, notes: () => document.board.quickNotes.map(note => note.id),
    retirePin: id => doc => updateElement(doc, id, { position: null }),
    placePin: (id, at) => doc => updateElement(doc, id, { position: at }),
    pinLook: (id, change) => doc => { const e = doc.elements.find(item => item.id === id)!; return updateElement(doc, id, { visual: turnedPin(e.visual, change) }) },
    pinUnit: (id, fixed) => doc => {
      const e = doc.elements.find(item => item.id === id)!
      return updateElement(doc, id, { visual: withPinUnit(e.visual, fixed ? 'screen' : 'world', view.scale / boardMeters(board), scale, { range: ranges, shown: null, step: unitMetres }) })
    },
    color, width, opacity, setColor, setWidth, setOpacity, canReplay: direction => !!history[direction].length, replay, activate,
    name: 'board', blankStroke: (id, color, width) => ({ id, tool: 'pen', color, width, points: [] }), viewCenter: () => ({ x: size.width / 2, y: size.height / 2 }),
  })
  // A pin selected on its own is sized and turned with its frame (not while it or its name is dragged).
  const framedOne = state.mode === 'select' && !blocked && !pinDragging && selection.length === 1 ? shownPins.find(e => e.id === selection[0]) : undefined
  const framedPin = framedOne && { ...framedOne, position: framedOne.position! }
  const placeInk = (stroke: BoardStroke, points: Position[]) => placePoints(stroke, points, projection)
  const editPin = document.elements.find(e => e.id === selectedId)
  const image = imageSession.image
  const ink = board.strokes.filter(s => s.tool === 'pen' && groupVisible(board, s.id)).map(s => ({ id: s.id, points: s.points, anchor: s.anchor, rotation: s.rotation, width: s.width, color: s.color ?? undefined }))
  const inkMode = state.mode
  // Configuración > Pizarra: opacity of the selection mark and background colour (user preferences).
  const settings = useSettings().settings, { selectionOpacity: { board: selectionOpacity }, boardBackground, boardGrid } = settings.drawing
  // Mesh at the board's scale: lines, axes through 0,0 and the window corners that lie in their own quadrant.
  const { axes: gridAxes, text: gridText } = boardGrid, cadences = [boardGrid.cadence, boardGrid.cadence2]
  const grid = (boardGrid.visible || gridAxes.visible || gridText.visible) && size.width && size.height
    ? gridLayout(view, size, boardMeters(board), boardGrid.spacing, gridEdgeInset(gridText.size), cadences) : null
  // Imán a la malla: new and dragged points go to the mesh lines as drawn (cadence and density included) within 8 px.
  const snapLines = gridSnap && size.width && size.height ? gridLayout(view, size, boardMeters(board), boardGrid.spacing, 0, cadences) : null
  const pullToGrid = snapLines ? (p: Position) => snapToGrid(p, snapLines) : undefined
  const gridGap = snapLines && snapLines.columns.length > 1 && snapLines.rows.length > 1
    ? { x: snapLines.columns[1]! - snapLines.columns[0]!, y: snapLines.rows[1]! - snapLines.rows[0]! } : null
  const gridColor = boardGrid.color ?? tokenColor('--color-board-grid'), majorColors = cadences.map(c => c.color ?? gridColor), axisColor = gridAxes.color ?? tokenColor('--color-board-grid-axis')
  const gridUnits = { x: unitMetres, y: unitMetres }
  // Exportar: the drawing at zoom 100 %, all of it or the selection, as SVG or PNG (×2).
  const chosenIds = [...selection, tools.selected, state.selectedNoteId].filter((id): id is string => Boolean(id))
  async function exportBoard({ format, selection: onlySelection, background: fondo }: ExportOptions, target: SaveTarget | null) {
    const background = fondo !== 'none', withGrid = fondo === 'grid'
    try {
      const root = getComputedStyle(window.document.documentElement)
      const family = root.getPropertyValue('--font-interface').trim() || 'sans-serif'
      const noteText = noteMeasure.current?.querySelector('textarea')
      const only = onlySelection ? chosenIds : null
      const elements = document.elements.filter(e => !only || only.includes(e.id))
      const picture = boardSvg({ board, elements, only, ruler, background: background ? boardBackground ?? tokenColor('--color-default-board-background') : null,
        grid: withGrid ? { spacing: boardGrid.spacing, color: gridColor, opacity: boardGrid.opacity / 100, width: boardGrid.width,
          cadences: cadences.map((c, i) => ({ ...c, color: majorColors[i]!, opacity: c.opacity / 100 })),
          axes: gridAxes.visible ? { color: axisColor, opacity: gridAxes.opacity / 100, width: gridAxes.width } : null } : null,
        colors: { stroke: tokenColor('--color-default-stroke'), label: tokenColor('--color-text'), labelOutline: tokenColor('--color-field'),
          note: { start: tokenColor('--color-quick-note-start'), end: tokenColor('--color-quick-note-end'), edge: tokenColor('--color-quick-note-edge'), text: tokenColor('--color-quick-note-text') } },
        fonts: { family, label: parseFloat(root.getPropertyValue('--control-font-size')) || 13, note: noteText ? parseFloat(getComputedStyle(noteText).fontSize) || 13 : 13 },
        measure: canvasMeasure(), icons: await pinIcons(elements) })
      if (!picture) { notify(onlySelection ? 'exportSelectionEmpty' : 'boardExportEmpty', {}); return }
      const name = exportName(document.document.title, format)
      const blob = format === 'svg' ? new Blob([picture.svg], { type: 'image/svg+xml' }) : await pictureToPng(picture, family)
      const nombre = await saveExport(blob, name, target)
      notify('boardExported', { nombre, hora: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) }, { action: { label: 'Abrir archivo', onClick: () => openExport(blob) } })
    } catch (error) { console.error('Exportar Pizarra', error); notify('boardExportFailed', {}) }
  }
  // Odd widths sit on half pixels so 1 px lines stay sharp.
  const crisp = (value: number, width: number) => Math.round(value) + (width % 2 ? .5 : 0)
  // Regla: lengths at the 1:N scale of Configuración; no bearing on the Pizarra.
  const ruler: Ruler = { length: (a, b) => distance(a, b) * (boardMeters(board)), units: settings.formats.units,
    format: meters => (meters / unitMetres).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' ' + boardUnit,
    area: points => planeArea(points) * boardMeters(board) ** 2,
    formatArea: squareMeters => (squareMeters / unitMetres ** 2).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' ' + boardUnit + '²',
    unit: { name: boardUnit, size: unitMetres },
    // As the mesh corners write them (Y upwards).
    place: p => formatGridValue(p.x * boardMeters(board), unitMetres) + ', ' + formatGridValue(-p.y * boardMeters(board), unitMetres) + ' ' + boardUnit }
  const committed = !blocked && (state.mode === 'eraser' || state.mode === 'select' || state.mode === 'unplug') ? inkPreview ?? board.strokes : board.strokes
  const strokes = state.draft && !blocked ? [...committed, state.draft] : committed
  const chosenShapes = (board.shapes ?? []).filter(s => tools.selection.includes(s.id))
  return <div className={`board-module ${styles.base}`} data-mode={state.mode} onKeyDown={selectionKeys} style={{ '--selection-opacity': selectionOpacity / 100, ...canvasColorVars(settings.drawing.canvas) } as CSSProperties}>
    <div className="module-zoom-scope" style={{ '--module-zoom': scale } as CSSProperties}><DrawingToolbar module="board" worldUnit={boardUnit} fixed={shownFixed} onFixed={chooseUnit} toolbarRef={toolbar} mode={state.mode} gridSnap={gridSnap} onGridSnap={setGridSnap} panels={tools.panels} toggle={tools.toggle} toggleColumn={tools.toggleColumn} onMode={chooseTool}
      canUndo={!!history.undo.length} canRedo={!!history.redo.length} replay={replay}
      zoom={{ scale: view.scale, min: BOARD_ZOOM_MIN, max: BOARD_ZOOM_MAX, logarithmic: true, onChange: next => navigation.zoomBy(next / view.scale) }} blocked={blocked} /></div>
    <input ref={imageInputRef} hidden type="file" accept="image/png,image/jpeg" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void imageSession.load(file) }} />
    <div className={drawingStyles.workspace} ref={workspace}>
    {/* Double click no longer opens Edición (Angie, 14-12): Editar is in the right-click menu. */}
    <div ref={area} className="board-area">
      <div ref={noteMeasure} className={`quick-note-measure ${noteStyles.base} ${noteStyles.measurement}`} aria-hidden="true">
        <div className="quick-note-header" /><Textarea rows={1} className="quick-note-text" tabIndex={-1} readOnly />
      </div>
      <div ref={surface} className="board-surface" data-testid="board-surface" data-image-width={image?.width ?? 0} data-image-height={image?.height ?? 0}
        data-image-x={imageLayout?.x ?? 0} data-image-y={imageLayout?.y ?? 0} data-image-display-width={imageLayout?.width ?? 0} data-image-display-height={imageLayout?.height ?? 0}
        data-content-width={actualBounds.right} data-content-height={actualBounds.bottom} data-extent-width={bounds.right} data-extent-height={bounds.bottom} data-scale={view.scale} data-offset-x={view.offsetX} data-offset-y={view.offsetY} data-viewport-width={size.width} data-viewport-height={size.height}
        {...navigation.handlers}
        onPointerDown={start} onPointerMove={event => {
          const gesture = imageGesture.current
          if (gesture?.id === event.pointerId) {
            if (blockedRef.current || gesture.image !== imageSession.image || imageSession.busy) { cancelImage(); return }
            const delta = boardDelta({ x: event.clientX - gesture.origin.x, y: event.clientY - gesture.origin.y }, gesture.rect, gesture.view, gesture.size)
            gesture.result = moveBoardImage(gesture.initial, delta)
            setImagePreview({ image: gesture.image, layout: gesture.result })
            return
          }
          const empty = emptyPointer.current
          if (empty?.id === event.pointerId && Math.hypot(event.clientX - empty.x, event.clientY - empty.y) > 4) emptyPointer.current = null
          if (blockedRef.current || pointer.current !== event.pointerId) return
          const position = point(event, true)
          if (position) dispatch({ type: 'point', point: position })
        }} onPointerUp={finish} onPointerCancel={() => { cancelImage(); pointer.current = null; emptyPointer.current = null; dispatch({ type: 'cancel' }) }}
        onLostPointerCapture={() => { cancelImage(); pointer.current = null; emptyPointer.current = null; dispatch({ type: 'cancel' }) }}>
        {!blocked && state.mode === 'pen' && <DrawingCursor diameter={width}
          color={state.mode === 'pen' ? color : undefined} exclude=".board-pin,.quick-note" />}
        <Stage ref={stage => { stages.current[0] = stage }} width={size.width} height={size.height} listening={false}>
          <Layer listening={false}>
            <Rect width={size.width} height={size.height} fill={boardBackground ?? tokenColor('--color-default-board-background')} />
            <Group x={view.offsetX} y={view.offsetY} scaleX={view.scale} scaleY={view.scale}>
              {image && imageLayout && <Image image={image.image} {...imageLayout} />}
            </Group>
            {grid && <Group listening={false}>
              {boardGrid.visible && <Group opacity={boardGrid.opacity / 100}>
                <GridLines columns={grid.columns} rows={grid.rows} size={size} width={boardGrid.width} color={gridColor} crisp={crisp} />
              </Group>}
              {/* Remarcar: each line of the cadence over the mesh, with its own colour and opacity. */}
              {boardGrid.visible && grid.marked.map((marked, i) => <Group key={i} opacity={cadences[i]!.opacity / 100}>
                <GridLines columns={marked.columns} rows={marked.rows} size={size} width={boardGrid.width} color={majorColors[i]!} crisp={crisp} />
              </Group>)}
              <Group opacity={gridAxes.opacity / 100}>
                {gridAxes.visible && grid.axisX !== null && <Line points={[crisp(grid.axisX, gridAxes.width), 0, crisp(grid.axisX, gridAxes.width), size.height]} stroke={axisColor} strokeWidth={gridAxes.width} />}
                {gridAxes.visible && grid.axisY !== null && <Line points={[0, crisp(grid.axisY, gridAxes.width), size.width, crisp(grid.axisY, gridAxes.width)]} stroke={axisColor} strokeWidth={gridAxes.width} />}
                {/* Corner crossings go with the coordinates, drawn like the axes. */}
                {gridText.visible && [...new Set(grid.corners.map(c => c.x))].map(x => <Line key={'ex' + x} points={[crisp(x, gridAxes.width), 0, crisp(x, gridAxes.width), size.height]} stroke={axisColor} strokeWidth={gridAxes.width} />)}
                {gridText.visible && [...new Set(grid.corners.map(c => c.y))].map(y => <Line key={'ey' + y} points={[0, crisp(y, gridAxes.width), size.width, crisp(y, gridAxes.width)]} stroke={axisColor} strokeWidth={gridAxes.width} />)}
              </Group>
            </Group>}
          </Layer>
        </Stage>
        {grid && gridText.visible && <div className={drawingStyles.gridCorners} aria-hidden="true"
          style={{ '--grid-text-color': gridText.color ?? 'var(--color-board-grid-text)', '--grid-text-size': gridText.size + 'px', opacity: gridText.opacity / 100 } as CSSProperties}>
          {/* Each corner's coordinates sit in the small square between its crossing and the window corner. */}
          {grid.corners.map(c => <span key={c.corner} data-corner={c.corner} style={{ left: c.corner.endsWith('right') ? size.width : 0, top: c.corner.startsWith('bottom') ? size.height : 0 }}>
            <span>{formatGridValue(c.at.x, gridUnits.x)}</span><span>{formatGridValue(c.at.y, gridUnits.y)}</span></span>)}
          {gridAxes.visible && grid.axisY !== null && <span data-axis="x" style={{ left: size.width, top: grid.axisY }}>X</span>}
          {gridAxes.visible && grid.axisX !== null && <span data-axis="y" style={{ left: grid.axisX, top: 0 }}>Y</span>}
          {gridAxes.visible && grid.axisX !== null && grid.axisY !== null && <span data-axis="origin" style={{ left: grid.axisX, top: grid.axisY }}>0.0</span>}
        </div>}
        <DrawingImages images={board.images ?? []} layers={board} actions={imageActions} projection={projection} mode={imageMode} enabled={!blocked && state.mode === 'select'}
          selected={tools.selected} select={id => { selectDrawing(id); activate('select') }} save={images => change({ images })} warn={(message, detail = '') => notify('boardImage', { detalle: message, ampliado: detail })} />
        <Stage ref={stage => { stages.current[1] = stage }} className={drawingStyles.boardInk} width={size.width} height={size.height} listening={false}>
          <Layer listening={false} x={view.offsetX} y={view.offsetY} scaleX={view.scale} scaleY={view.scale}>{strokes.filter(stroke => groupVisible(board, stroke.id)).map(stroke => <Stroke key={stroke.id} stroke={stroke} scale={view.scale} ghost={ghost.includes(stroke.id)} shown={objectOpacity(board, stroke.id)} />)}</Layer>
        </Stage>
        {!blocked && (inkMode === 'select' || inkMode === 'eraser' || inkMode === 'unplug') && <InkSurface key={'ink-' + inkMode} mode={inkMode} eraserWidth={width} pointStore={pointStore} unplug={(client, apply) => unplugAt.current?.(client, apply) ?? null}
          paths={unlockedOf(board.locked, ink)} objects={withoutLocked(board)} projection={projection} selected={tools.selected} select={selectDrawing} selection={selection} selectMany={selectDrawings} rotate={rotateSelection} onGhost={setGhost}
          // Conexión (Angie, 14-12): the piece being pulled off a figure shows while it is dragged, not only once let go.
          preview={changes => { setInkPreview(replaceInk(board.strokes, changes, placeInk)); if (inkMode === 'unplug') setShapeDraft(inkReferences(scaledBoard, changes, projection).shapes ?? null) }}
          clear={() => { setInkPreview(null); if (inkMode === 'unplug') setShapeDraft(null) }}
          removeSelection={removeSelection} pins={pinOutlines}
          commit={(changes, delta, gone = []) => { const patch = { strokes: replaceInk(board.strokes, changes, placeInk), ...inkReferences(scaledBoard, changes, projection, delta) }
            if (gone.length) eraseObjects(patch, gone); else change(patch); if (inkMode === 'unplug') { setInkPreview(null); setShapeDraft(null) } }} />}
        <ShapeSurface onUnplug={setUnplugAt} suspended={blocked} key={'shape-' + state.mode} mode={state.mode} onDraft={draftStore.set} pointStore={pointStore} guideStore={guideStore}
          color={color} width={width} opacity={opacity} fixed={tools.fixed} objects={typed} projection={projection} ink={ink} selection={selection} selectMany={selectDrawings} pins={pinOutlines} previewPins={setMoving} moveSelection={moveSelection} rotateSelection={rotateSelection} onGhost={setGhost}
          ownerVisible={id => placed.get(id) !== false}
          anchorAt={p => pins.findLast(e => e.pinVisible && groupVisible(board, e.id) && distance(projection.screen(e.position!), projection.screen(p)) < 12)?.id ?? inkAt(ink, projection, p)}
          selected={tools.selected} select={selectDrawing} change={change} pick={pick} pickBox={pickBox} ruler={ruler} flip={flipChosen} remove={removeSelection} arrange={arrange} lock={lock} clipboard={clipboard} openEdit={() => tools.show('geometry')} gridSnap={pullToGrid} gridGap={gridGap} onLabel={id => { tools.show('geometry'); setNewLabel(id); chooseTool('select') }} warn={(message, detail = '') => notify('boardPoints', { detalle: message, ampliado: detail })} />
        {/* Imagen de fondo (Angie, 24-12): the frame of any selected object, Ctrl to keep its proportions. */}
        {image && imageLayout && state.mode === 'image' && !blocked && !imageSession.busy && (() => {
          const from = (layout: BoardImageLayout) => ({ left: view.offsetX + layout.x * view.scale, top: view.offsetY + layout.y * view.scale,
            right: view.offsetX + (layout.x + layout.width) * view.scale, bottom: view.offsetY + (layout.y + layout.height) * view.scale })
          const frame = from(imageLayout)
          const to = (next: typeof frame) => resizeBoardImage(imageSession.layout ?? imageLayout, { x: (next.left - view.offsetX) / view.scale, y: (next.top - view.offsetY) / view.scale,
            width: (next.right - next.left) / view.scale, height: (next.bottom - next.top) / view.scale })
          return <svg className="board-image-editor">
            <rect data-image-move aria-label="Mover imagen de fondo" x={frame.left} y={frame.top} width={frame.right - frame.left} height={frame.bottom - frame.top} fill="transparent" />
            <ScaleFrame frame={frame} padding={0} shiftCorner="ratio" onScale={next => setImagePreview(next && { image: imageSession.image, layout: to(next) })}
              onCommit={next => { if (!blockedRef.current) imageSession.updateLayout(to(next)) }} />
          </svg>
        })()}
        <div className="board-notes board-pins" style={{ transform: `translate(${view.offsetX}px, ${view.offsetY}px) scale(${view.scale})` }}>
          {document.elements.filter(element => element.pinVisible && groupVisible(board, element.id)).map(element =>
            <BoardPin key={element.id} element={moving?.has(element.id) ? { ...element, position: moving.get(element.id)! }
              : pinEdit?.id === element.id ? { ...element, visual: pinEdit.visual, position: pinEdit.position } : element} opacity={objectOpacity(board, element.id)} onGesture={setPinDragging} surface={surface} view={view} viewportSize={size}
              metersPerUnit={boardMeters(board)} zoom={scale} selected={selection.includes(element.id)} grouped={selection.length > 1} enabled={state.mode === 'select' && !isLocked(board.locked, element.id)}
              onSelect={options => choosePin(element.id, options)}
              onMove={position => { if (!blockedRef.current) apply(document => updateElement(document, element.id, { position })) }}
              onNameMove={nameOffset => { if (!blockedRef.current) apply(document => updateElement(document, element.id, { nameOffset })) }}
              onNameColor={nameColor => { if (!blockedRef.current) apply(document => updateElement(document, element.id, { nameColor })) }} />)}
        </div>
        {framedPin && <BoardPinFrame key={framedPin.id} element={framedPin} shown={pinEdit} projection={projection} viewScale={view.scale} metersPerUnit={boardMeters(board)} zoom={scale} ranges={ranges}
          onPreview={change => setPinEdit(change && { ...change, id: framedPin.id })}
          onCommit={({ visual, position }) => { setPinEdit(null); if (!blockedRef.current) apply(document => updateElement(document, framedPin.id, { visual, position })) }} />}
        <div className="board-notes" style={{ transform: `translate(${view.offsetX}px, ${view.offsetY}px) scale(${view.scale})` }}>
          {stacked(document.board.quickNotes.filter(note => groupVisible(board, note.id)), board.stack, note => note.id).map(note => <QuickNote key={note.id} note={note} opacity={objectOpacity(board, note.id)} surface={surface} view={view} viewportSize={size} focusBody={focusNote === note.id} selected={state.selectedNoteId === note.id} enabled={state.mode === 'select' && !isLocked(board.locked, note.id)}
            onSelect={() => { tools.select(null); onSelect?.(null); dispatch({ type: 'select-note', id: note.id }) }} onMove={position => dispatch({ type: 'move-note', id: note.id, position })}
            onResize={size => dispatch({ type: 'resize-note', id: note.id, size })}
            initialDraft={store.getQuickNoteDraft(note.id, documentGeneration)} onDraftChange={text => store.setQuickNoteDraft(note.id, text, documentGeneration)}
            onEdit={patch => dispatch({ type: 'edit-note', id: note.id, ...patch })} onDelete={() => {
              if (!dispatch({ type: 'delete-note', id: note.id })) return false
              focusTool(); return true
            }} />)}
        </div>
      </div>
    </div>
    {tools.panels.length > 0 && <HeldPanel hold={viewMoving}><DrawingPanel editTitle={figureName(board.shapes ?? [], selection)} close={tools.hide} container={workspace} width={tools.panelWidth} setWidth={tools.setPanelWidth} panels={tools.panels} blocked={blocked}
      elements={document.elements} placed={placed} selection={tools.selection.length ? tools.selection : selectedId ? [selectedId] : []} select={id => { tools.select(null); onSelect?.(id) }} choose={selectDrawings}
      placing={state.mode === 'place'} cancelPlace={() => activate('select')}
      place={(id, client) => {
        onSelect?.(id)
        if (!client) { dispatch({ type: 'mode', mode: 'place' }); return }
        const rect = surface.current?.getBoundingClientRect(), position = rect && toBoardPosition(client, rect, view, size)
        if (position) place(id, position)
      }}
      retire={id => apply(d => updateElement(d, id, { position: null }))}
      groups={board.groups ?? []} layers={board} saveLayers={patch => change(patch)} previewLayers={setLayerDraft} locked={board.locked} lock={lock} arrange={arrange} noteId={state.selectedNoteId} arrangeBeside={arrangeBeside}
      members={[...drawingMembers(board), ...stacked(pins, board.stack, e => e.id).map(e => ({ id: e.id, name: e.name, kind: 'pin' as const }))]}
      editor={<><SelectionEditor surface="board" ink={{ color: shownColor, width: shownWidth, opacity: shownOpacity, restyle }} selection={tools.selection} key={tools.selection.join() || (state.selectedNoteId ?? selectedId)} objects={board} selected={tools.selected ?? state.selectedNoteId} focusText={!!newLabel && newLabel === tools.selected} textFocused={() => setNewLabel(null)} pin={editPin}
        change={change} previewShapes={setShapeDraft} previewLabel={setLabelDraft} clear={() => selectDrawing(null)} flip={flipChosen} turn={turnChosen}
        crop={{ active: imageMode === 'crop', toggle: () => { activate('select'); setCroppedId(tools.selected); setImageMode(value => value === 'crop' ? 'move' : 'crop') } }}
        updatePin={patch => !!editPin && apply(d => updateElement(d, editPin.id, patch))} />
        {image && <><Button onClick={() => dispatch({ type: 'mode', mode: 'image' })}>Mover imagen de fondo</Button><Button onClick={imageSession.clear}>Retirar imagen de fondo</Button></>}</>}
      pinName={pin => <PinNameField pin={pin} disabled={blocked} updatePin={patch => apply(d => updateElement(d, pin.id, patch))}
        previewPin={patch => { if (!blockedRef.current) store.applyDocumentCommand(d => updateElement(d, pin.id, patch)) }} />}
      tools={<DrawingTools mode={state.mode} base={baseTool} onMode={chooseTool} blocked={blocked}
        nodes={<NodeTypeTools shapes={board.shapes ?? []} chosen={chosenShapes} pointStore={pointStore} change={shapes => change({ shapes })} blocked={blocked} />}
        lines={<LineStyleLists shapes={board.shapes ?? []} chosen={chosenShapes} change={shapes => change({ shapes })} blocked={blocked} />}
        color={shownColor} onColor={color => restyle({ color })} width={shownWidth} onWidth={width => restyle({ width })} opacity={shownOpacity} onOpacity={strokeOpacity => restyle({ strokeOpacity })} />}
      geometry={<ObjectTools mode={state.mode} onMode={chooseTool} blocked={blocked} onAddNote={() => dispatch({ type: 'mode', mode: state.mode === 'note' ? 'select' : 'note' })} />}
      info={<InfoTools shapes={board.shapes ?? []} selected={tools.selected} draftStore={draftStore}
        measure={s => describeFigure(s, projection, ruler)} data={s => figureData(s, projection, ruler)} guides={guideStore} />}
      exporting={<ImportExportTools blocked={blocked} onImage={file => imageActions.current?.insert(file)}
        exporting={<ExportTools blocked={blocked} canExportSelection={chosenIds.length > 0} pickTarget={canPickLocation() ? format => chooseSaveTarget(exportName(document.document.title, format)).catch(error => {
            console.error('Guardar en', error); notify('saveTargetFailed', {}); return null }) : undefined}
          onExport={(options, target) => { void exportBoard(options, target) }} />} />}
      src={null} /></HeldPanel>}
    </div>
  </div>
}

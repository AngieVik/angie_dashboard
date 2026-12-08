import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useSettings } from '../settings/useSettings'
import { geographicBearing, type Ruler } from '../drawing/measure'
import { figureName, syncLinks } from '../drawing/shapeLinks'
import { geographicDistance } from '../map/gpxMetrics'
import { decimalYear, magneticDeclination } from '../coordinates/magneticDeclination'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

import { toast } from '@/components/ui/sonner'
import type { AngieDocument, GeographicPosition, PlanPin, PlanStroke, Position } from '../../domain/document/types'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { copyText } from '../../platform/clipboard'
import type { GeographicCoordinate } from '../coordinates/coordinateTypes'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { MapModule } from '../map/MapModule'
import type { MapColumn, MapNotice } from '../map/MapModule'
import type { DocumentCommand } from '../../domain/document/documentCommand'
import { PlanDrawing } from './PlanDrawing'
import { PlanPins } from './PlanPins'
import { AnnotationTools, DrawingToolbar, type DrawingTool } from '../drawing/DrawingToolbar'
import { DrawingPanel } from '../drawing/DrawingPanel'
import { SelectionEditor } from '../drawing/SelectionEditor'
import { ImageTools, type ImageMode, type ImageActions } from '../drawing/DrawingImages'
import { useDrawingTools } from '../drawing/useDrawingTools'
import { drawingMembers, groupVisible, isFixed, offset, setAnchored, translated, turn, turned, turnedShape, flipped, flippedShape, mirror, withUnit, selectionCenter, type Projection } from '../drawing/shapeGeometry'
import { fromPlanInk, planInk } from './planInk'
import { PlanShapes, type PlanSurfaceActions } from './PlanShapes'
import { PlanNotes } from './PlanNotes'
import drawingStyles from '../drawing/drawing.module.css'
import { applyDocumentCommands, commandResult } from '@/domain/document/documentCommand'
import { drawingHistory, recordDrawingEdit, replayDrawingEdit } from '../drawing/drawingHistory'
import type { PlanMode } from './planTypes'
import { updateElement } from '../elements/elementCommands'
import { pinCorners, pinScreenScale, pinShape, withPinUnit } from '../elements/pinSize'
import { getPinBox } from '../elements/iconCatalog'
import { getPinAnchorPoint } from '../elements/pinPresentation'
import { MAX_MAP_LATITUDE } from '../map/mapNavigation'
import { useModuleZoom } from '@/layout/ModuleZoomContext'
import { removeDrawingObjects } from '@/domain/document/drawingReferences'
import { addPlanStroke, placePlanPin, removePlanPin, togglePlanPin } from './planCommands'
import styles from './plan.module.css'
import { tokenColor } from '@/styles/tokenColors'

const EMPTY_PINS: PlanPin[] = []
const EMPTY_STROKES: PlanStroke[] = []
const EMPTY_PLAN = { pins: EMPTY_PINS, strokes: EMPTY_STROKES }
export function PlanModule({ navigationKey, store, selectedId, onSelect, onCoordinateSelect, onEditElement, onNoticesChange }: {
  navigationKey: string
  store: DocumentStore
  selectedId: string | null
  onSelect: (id: string | null) => void
  onCoordinateSelect?: (point: GeographicCoordinate) => void
  onEditElement: (id: string) => void
  onNoticesChange: (source: 'map' | 'plan', notice: MapNotice | null) => void
}) {
  const { document, documentGeneration } = useDocumentStore(store)
  const { blocked, blockedRef } = useViewportInteraction()
  const [mode, setMode] = useState<PlanMode>('select')
  const [color, setColor] = useState(() => tokenColor('--color-default-stroke'))
  const [width, setWidth] = useState(3), [newLabel, setNewLabel] = useState<string | null>(null)
  const tools = useDrawingTools()
  const workspace = useRef<HTMLDivElement>(null), canvas = useRef<PlanSurfaceActions>(null), notes = useRef<{ add: (at?: Position) => void }>(null)
  const [srcPanel, setSrcPanel] = useState<HTMLElement | null>(null)
  const [markersPanel, setMarkersPanel] = useState<HTMLElement | null>(null), [gpxPanel, setGpxPanel] = useState<HTMLElement | null>(null)
  const { show: showPanel, hide: hidePanel } = tools
  const column = useMemo<MapColumn>(() => ({ markers: markersPanel, gpx: gpxPanel, show: showPanel, close: hidePanel }), [markersPanel, gpxPanel, showPanel, hidePanel])
  const imageActions = useRef<ImageActions>(null), [imageMode, setImageMode] = useState<ImageMode>('move')
  const plan: NonNullable<typeof document.plan> = document.plan ?? EMPTY_PLAN
  const visiblePins = useMemo(() => plan.pins.filter(pin => groupVisible(plan, pin.elementId)), [plan])
  const [inkPreview, setInkPreview] = useState<PlanStroke[] | null>(null)
  // What is being moved, turned or edited, drawn faded under its new version.
  const [ghost, setGhost] = useState<string[]>([])
  const visibleStrokes = useMemo(() => ((!blocked && (mode === 'eraser' || mode === 'select') && inkPreview) || plan.strokes).filter(s => groupVisible(plan, s.id)), [plan, blocked, mode, inkPreview])
  const history = drawingHistory(store, 'plan')
  const noticeId = navigationKey + '-plan-notice'
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; toast.dismiss(noticeId) }
  }, [noticeId])
  const pins = document.plan?.pins ?? EMPTY_PINS
  // Where the selected pins go while the selection group moves or turns.
  const [moving, setMoving] = useState<Map<string, GeographicPosition> | null>(null)
  const previewPins = useCallback((next: Map<string, Position> | null) =>
    setMoving(next && new Map([...next].map(([id, p]) => [id, { latitude: p.y, longitude: p.x }]))), [])
  const { scale: moduleZoom } = useModuleZoom()
  const selected = document.elements.find(element => element.id === selectedId)
  const pin = pins.find(pin => pin.elementId.toLowerCase() === selectedId?.toLowerCase())
  function apply(update: DocumentCommand) {
    const snapshot = store.getSnapshot()
    if (blockedRef.current || !snapshot.ready || snapshot.replacing || snapshot.documentGeneration !== documentGeneration) return false
    try {
      const accepted = recordDrawingEdit(store, 'plan', update)
      if (!accepted) toast.error(store.getSnapshot().fileMessage ?? 'No se pudo actualizar el plano.', { notice: 'planEdit', id: noticeId })
      return accepted
    }
    catch (failure) { toast.error(failure instanceof Error ? failure.message : 'No se pudo actualizar el plano.', { notice: 'planEdit', id: noticeId }); return false }
  }
  function replay(direction: 'undo' | 'redo') {
    if (blockedRef.current) return
    try { replayDrawingEdit(store, 'plan', direction) }
    catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo restaurar la edición.', { notice: 'planEdit', id: noticeId }) }
  }
  function activate(next: DrawingTool | 'note') {
    if (blockedRef.current) return
    setInkPreview(null); setMode(next)
  }
  // Unified points of figures follow the one that moved (shapeLinks).
  const planPatch = (patch: Partial<typeof plan>) => (d: AngieDocument) => commandResult(d, { ...d, plan: { ...d.plan ?? EMPTY_PLAN, ...patch,
    ...(patch.shapes ? { shapes: syncLinks(patch.shapes, d.plan?.shapes ?? []) } : {}) } })
  function change(patch: Partial<typeof plan>) { return apply(planPatch(patch)) }
  function selectObject(id: string | null) { tools.select(id); onSelect(null) }
  // One selection for pins, figures and strokes. A single pin is the app's selected element (Edición shows it);
  // several objects, pins among them, are the tools' selection.
  const elementIds = new Set(document.elements.map(e => e.id))
  const shownPins = new Set(visiblePins.filter(p => p.visible).map(p => p.elementId))
  const selection = tools.selection.length ? tools.selection : selectedId && shownPins.has(selectedId) ? [selectedId] : []
  const selectedPins = visiblePins.filter(p => p.visible && selection.includes(p.elementId))
  function chooseMany(ids: string[]) {
    const unique = [...new Set(ids)]
    if (unique.length === 1 && elementIds.has(unique[0]!)) { tools.select(null); onSelect(unique[0]!); return }
    tools.selectMany(unique); onSelect(null)
  }
  function choosePin(id: string, { additive = false, moved = false } = {}) {
    if (additive && !moved) chooseMany(selection.includes(id) ? selection.filter(key => key !== id) : [...selection, id])
    // Dragging a pin of a group keeps the group.
    else if (!moved || !selection.includes(id) || selection.length === 1) { tools.select(null); onSelect(id) }
  }
  // Supr removes the selected figures and strokes and retires the selected pins; the eraser button asks first. Esc deselects.
  function removeSelection() {
    const drawn = new Set(selection.filter(id => !elementIds.has(id)))
    if (apply(d => applyDocumentCommands(d, [planPatch(removeDrawingObjects(plan, drawn)), ...selectedPins.map(pin => (doc: AngieDocument) => removePlanPin(doc, pin.elementId))]))) selectObject(null)
  }
  function chooseTool(next: DrawingTool) {
    if (next !== 'eraser' || !selection.length) { activate(next); return }
    const count = selection.length
    toast.warning(count === 1 ? '¿Eliminar el objeto seleccionado?' : `¿Eliminar ${count} objetos seleccionados?`, { id: noticeId + '-remove', requiredAction: true,
      action: { label: 'Eliminar', onClick: removeSelection }, cancel: { label: 'Cancelar', onClick: () => { selectObject(null); activate('eraser') } } })
  }
  // Ctrl+Z undoes and Ctrl+Y or Ctrl+Mayús+Z redoes, except while typing.
  function selectionKeys(event: React.KeyboardEvent) {
    if ((event.target as Element).closest('input,textarea,[contenteditable="true"]')) return
    const key = event.key.toLowerCase()
    const z = key === 'z' || event.code === 'KeyZ', y = key === 'y' || event.code === 'KeyY'
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (z || y)) {
      event.preventDefault()
      const direction = y || event.shiftKey ? 'redo' : 'undo'
      if (history[direction].length) replay(direction)
      return
    }
    if (!selection.length) return
    if (event.key === 'Delete') { event.preventDefault(); removeSelection() }
    if (event.key === 'Escape') selectObject(null)
  }

  // The unit buttons show and convert the selected figures and strokes (none pressed when they differ);
  // with nothing selected they show and change the user's choice.
  const chosen = mode === 'select' ? selection : (mode === 'polyline' || mode === 'circle') && tools.selected ? [tools.selected] : []
  const chosenShapes = plan.shapes?.filter(s => chosen.includes(s.id)) ?? []
  const chosenStrokes = mode === 'select' ? plan.strokes.filter(s => chosen.includes(s.id)) : []
  // The selected pins placed on the Plano share the unit button.
  const chosenPins = mode !== 'select' ? [] : pins.filter(pin => selection.includes(pin.elementId))
    .flatMap(pin => document.elements.filter(e => e.id === pin.elementId).map(element => ({ element, pin })))
  const units = [...chosenShapes.map(isFixed), ...chosenStrokes.map(s => Boolean(s.anchor)), ...chosenPins.map(({ element }) => element.visual.unit === 'screen')]
  const shownFixed = !units.length ? tools.fixed : units.every(Boolean) ? true : units.some(Boolean) ? null : false
  // Colour and width restyle the selected figures and strokes. They show the values of a single selected object;
  // with several, the toolbar keeps its own values.
  const chosenDrawn = [...chosenShapes, ...chosenStrokes]
  const first = chosenDrawn.length === 1 ? chosenDrawn[0] : undefined
  const shownColor = first?.color ?? color
  const shownWidth = first?.width ?? width
  function restyle(patch: { color: string } | { width: number }) {
    if ('color' in patch) setColor(patch.color); else setWidth(patch.width)
    if (chosenDrawn.length) change({ shapes: plan.shapes?.map(s => chosenShapes.includes(s) ? { ...s, ...patch } : s),
      strokes: plan.strokes.map(s => chosenStrokes.includes(s) ? { ...s, ...patch } : s) })
  }
  function chooseUnit(fixed: boolean) {
    const projection = canvas.current?.projection()
    if (!units.length) { tools.setFixed(fixed); return }
    if (!projection) return
    // One undo step for the figures and the pins; each pin keeps the size it shows at its own place on the map.
    apply(d => applyDocumentCommands(d, [
      ...(chosenShapes.length || chosenStrokes.length ? [(doc: typeof d) => commandResult(doc, { ...doc, plan: { ...doc.plan ?? EMPTY_PLAN,
        shapes: plan.shapes?.map(s => chosenShapes.includes(s) ? withUnit(s, fixed, projection) : s),
        strokes: plan.strokes.map(s => chosenStrokes.includes(s) ? fromPlanInk(s, setAnchored(planInk(s), fixed, projection)) : s) } })] : []),
      ...chosenPins.map(({ element, pin }) => (doc: typeof d) => updateElement(doc, element.id, { visual: withPinUnit(element.visual, fixed ? 'screen' : 'world',
        projection.pixelsPerUnit({ x: pin.longitude, y: pin.latitude }), moduleZoom) }))]))
  }
  // Free rotation around a screen point; labels stuck to a turned object go round with it.
  // Mirrors the selection across the x axis (upside down) or the y axis (sideways) of its box.
  // Figures, strokes and their labels change in one step with the selected pins; each pin's anchor goes
  // where its screen point goes (the icon keeps its own turn), and its labels follow it.
  function transformSelection(patch: (ids: Set<string>, projection: Projection) => Partial<typeof plan>, move: (p: Position) => Position) {
    const projection = canvas.current?.projection(), ids = new Set(selection.filter(id => !elementIds.has(id)))
    if (!projection) return
    apply(d => applyDocumentCommands(d, [planPatch(patch(ids, projection)), ...selectedPins.map(pin => (doc: AngieDocument) => {
      const p = projection.world(move(projection.screen({ x: pin.longitude, y: pin.latitude })))
      return placePlanPin(doc, pin.elementId, { latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, p.y)), longitude: p.x })
    })]))
  }
  function flipSelection(axis: 'x' | 'y', center: Position) {
    transformSelection((ids, projection) => ({ shapes: plan.shapes?.map(s => ids.has(s.id) ? flippedShape(s, center, axis, projection) : s),
      strokes: plan.strokes.map(s => ids.has(s.id) ? fromPlanInk(s, flipped(planInk(s), center, axis, projection)) : s),
      labels: plan.labels?.map(l => l.owner && ids.has(l.owner) ? { ...l, point: projection.world(mirror(projection.screen(l.point), center, axis)) } : l) }),
    p => mirror(p, center, axis))
  }
  // Edición's flip buttons mirror the selection across the axes of its mark.
  function flipChosen(axis: 'x' | 'y') {
    const projection = canvas.current?.projection(), ids = new Set(selection)
    if (!projection) return
    const c = selectionCenter(plan.shapes?.filter(s => ids.has(s.id)) ?? [], plan.strokes.filter(s => ids.has(s.id)).map(planInk),
      pinOutlines(projection).filter(pin => ids.has(pin.id)).map(pin => pin.points), projection)
    if (c) flipSelection(axis, c)
  }
  function rotateSelection(center: Position, deg: number) {
    transformSelection((ids, projection) => ({ shapes: plan.shapes?.map(s => ids.has(s.id) ? turnedShape(s, center, deg, projection) : s),
      strokes: plan.strokes.map(s => ids.has(s.id) ? fromPlanInk(s, turned(planInk(s), center, deg, projection)) : s),
      labels: plan.labels?.map(l => l.owner && ids.has(l.owner) ? { ...l, point: projection.world(turn(projection.screen(l.point), center, deg)) } : l) }),
    p => turn(p, center, deg))
  }
  function moveSelection(delta: Position) {
    transformSelection((ids, projection) => ({ shapes: plan.shapes?.map(s => ids.has(s.id) ? translated(s, delta, projection) : s),
      strokes: plan.strokes.map(s => ids.has(s.id) ? fromPlanInk(s, translated(planInk(s), delta, projection)) : s),
      labels: plan.labels?.map(l => l.owner && ids.has(l.owner) ? { ...l, point: projection.world(offset(projection.screen(l.point), delta.x, delta.y)) } : l) }),
    p => offset(p, delta.x, delta.y))
  }
  // Outline of each shown pin on screen, as PlanPins draws it.
  function pinOutlines(projection: Projection) {
    return visiblePins.filter(pin => pin.visible).flatMap(pin => document.elements.filter(e => e.id === pin.elementId).map(element => {
      const world = { x: pin.longitude, y: pin.latitude }, at = projection.screen(world)
      const shape = pinShape(element.visual, pinScreenScale(element.visual, projection.pixelsPerUnit(world), moduleZoom))
      return { id: element.id, at, points: pinCorners(at, getPinBox(shape), getPinAnchorPoint(shape, element.pinAnchor)) }
    }))
  }
  const placed = new Map(plan.pins.map(p => [p.elementId, p.visible]))
  const settings = useSettings().settings, selectionOpacity = settings.drawing.selectionOpacity.plan
  // Regla: distance on the sphere and bearing from geographic north, or from magnetic north (WMM) when Configuración says so.
  const magnetic = settings.drawing.planBearing === 'magnetic'
  const ruler: Ruler = { units: settings.formats.units, magnetic,
    length: (a, b) => geographicDistance({ latitude: a.y, longitude: a.x }, { latitude: b.y, longitude: b.x }),
    bearing: (a, b) => geographicBearing(a, b) - (magnetic ? magneticDeclination(a.y, a.x, decimalYear(new Date())) : 0) }
  return <div className={`plan-module ${styles.base}`} data-mode={mode} onKeyDown={selectionKeys} style={{ '--selection-opacity': selectionOpacity / 100 } as CSSProperties}>
    <DrawingToolbar module="plan" mode={mode} fixed={shownFixed} onFixed={chooseUnit} connect={tools.connect} onConnect={tools.setConnect} panels={tools.panels} toggle={tools.toggle} closeColumn={tools.hideAll} onMode={chooseTool} replay={replay}
      canUndo={!!history.undo.length} canRedo={!!history.redo.length} color={shownColor} width={shownWidth} blocked={blocked} onWidth={width => restyle({ width })} onColor={color => restyle({ color })} />
    <div className={drawingStyles.workspace} ref={workspace}>
    <div className={styles.mapArea}>
    <MapModule srcPanel={srcPanel} column={column} toolMode={mode} markersInteractive={mode === 'select'} navigationKey={'plan.' + navigationKey} store={store} onCoordinateSelect={onCoordinateSelect} onNoticesChange={onNoticesChange} noticeSource="plan" overlay={<>
      <PlanPins navigationKey={navigationKey} elements={document.elements} pins={visiblePins} mode={mode} selected={selection} moving={moving}
        onSelect={choosePin} onEdit={onEditElement} onMove={(id, point) => apply(document => placePlanPin(document, id, point))}
        onNameMove={(id, nameOffset) => apply(document => updateElement(document, id, { nameOffset }))}
        onSize={(id, size) => apply(document => {
          const element = document.elements.find(element => element.id === id)
          if (!element) throw new Error('El recurso ya no existe.')
          return updateElement(document, id, { visual: { ...element.visual, size } })
        })} />
      <PlanShapes previewInk={setInkPreview} saveInk={change} objects={plan} suspended={blocked} mode={mode} actions={canvas}
        imageMode={imageMode} imageActions={imageActions} saveImages={images => change({ images })} selectImage={id => { selectObject(id); activate('select') }}
        color={color} width={width} fixed={tools.fixed} selected={tools.selected} select={selectObject}
        selection={selection} selectMany={chooseMany} pins={pinOutlines} previewPins={previewPins} moveSelection={moveSelection} rotateSelection={rotateSelection} onGhost={setGhost} faded={ghost}
        pick={mode === 'note' ? (_, at) => { notes.current?.add(at); setMode('select') } : undefined}
        change={change} ruler={ruler} connect={tools.connect} flip={flipChosen} remove={removeSelection} onLabel={id => { tools.show('edit'); setNewLabel(id) }} warn={message => toast.error(message, { notice: 'planInput', id: noticeId })} />
      <PlanNotes notes={plan.quickNotes ?? []} enabled={!blocked && mode === 'select'} store={store} generation={documentGeneration} actions={notes}
        selected={tools.selected} select={selectObject} activate={() => activate('select')} save={update => apply(d => {
          const current = d.plan ?? EMPTY_PLAN
          return commandResult(d, { ...d, plan: { ...current, quickNotes: update(d.plan?.quickNotes ?? []) } })
        })} />
      <PlanDrawing navigationKey={navigationKey} mode={mode} color={color} width={width} fixed={tools.fixed} strokes={visibleStrokes} faded={ghost} placeId={selected?.id ?? null}
        onReject={message => toast.error(message, { notice: 'planInput', id: noticeId })}
        onStroke={stroke => apply(document => addPlanStroke(document, stroke))}
        onPlace={(id, point) => { if (apply(document => placePlanPin(document, id, point))) { setMode('select'); onCoordinateSelect?.(point) } }} />
    </>} />
    </div>
    {tools.panels.length > 0 && <DrawingPanel editTitle={figureName(plan.shapes ?? [], selection)} minimum={227} close={tools.hide} container={workspace} width={tools.panelWidth} setWidth={tools.setPanelWidth} panels={tools.panels} blocked={blocked}
      elements={document.elements} selection={tools.selection.length ? tools.selection : selectedId ? [selectedId] : []} placed={placed} select={id => { tools.select(null); onSelect(id) }} choose={chooseMany}
      placing={mode === 'place'} cancelPlace={() => setMode('select')}
      place={(id, client) => {
        onSelect(id)
        if (!client) { setMode('place'); return }
        const point = canvas.current?.drop(client)
        if (point && apply(d => placePlanPin(d, id, { latitude: point.y, longitude: point.x }))) setMode('select')
      }} center={id => { const p = pins.find(p => p.elementId === id); if (p) canvas.current?.center({ x: p.longitude, y: p.latitude }) }}
      pins={(ids, visible) => apply(d => applyDocumentCommands(d, ids.filter(id => visible === null || placed.get(id) !== visible).map(id =>
        doc => visible === null ? removePlanPin(doc, id) : togglePlanPin(doc, id))))}
      groups={plan.groups ?? []} saveGroups={groups => change({ groups })} fit={ids => canvas.current?.fit(ids)}
      members={[...document.elements.filter(e => placed.has(e.id)).map(e => ({ id: e.id, name: e.name })), ...drawingMembers(plan)]}
      editor={<><SelectionEditor selection={tools.selection} key={tools.selection.join() || selectedId} objects={plan} selected={tools.selected} focusText={!!newLabel && newLabel === tools.selected} textFocused={() => setNewLabel(null)} pin={selected} clear={() => selectObject(null)}
        change={change} flip={flipChosen}
        editPin={() => selected && onEditElement(selected.id)} updatePin={patch => !!selected && apply(d => updateElement(d, selected.id, patch))}
        previewPin={patch => { if (selected && !blockedRef.current) store.applyDocumentCommand(d => updateElement(d, selected.id, patch)) }}
        removePin={pin ? () => { if (apply(d => removePlanPin(d, pin.elementId))) selectObject(null) } : undefined} />
        <ImageTools selected={!!plan.images?.some(i => i.id === tools.selected)} mode={imageMode}
        setMode={value => { activate('select'); setImageMode(value) }} remove={() => change({ images: plan.images?.filter(i => i.id !== tools.selected) })} /></>}
      annotations={<AnnotationTools mode={mode} onMode={chooseTool} blocked={blocked} onImage={file => imageActions.current?.insert(file)}
        onAddNote={() => activate(mode === 'note' ? 'select' : 'note')} />}
      src={null} srcSection={setSrcPanel} markersSection={setMarkersPanel} gpxSection={setGpxPanel} />}
    </div>
    {selected && <div className="plan-selection" aria-label="Recurso seleccionado">
      <strong>{selected.name}</strong>
      <span className="technical-data">{pin ? `${pin.latitude.toFixed(6)}, ${pin.longitude.toFixed(6)}` : 'Sin ubicación'}</span>
      {selected.isUnit && <span>{selected.operational.status === 'Personalizada' ? selected.operational.notes || 'Personalizada' : selected.operational.status ?? 'Sin estado'}</span>}
      <Button aria-label="Copiar coordenadas del recurso" disabled={blocked || !pin} onClick={async () => {
        if (!pin || blockedRef.current) return
        const copied = await copyText(`${pin.latitude.toFixed(6)}, ${pin.longitude.toFixed(6)}`)
        if (!mounted.current || store.getSnapshot().documentGeneration !== documentGeneration) return
        if (!copied) toast.error('No se pudieron copiar las coordenadas.', { notice: 'planCopy', id: noticeId })
      }}><Copy aria-hidden="true" /></Button>
    </div>}
  </div>
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useSettings } from '../settings/useSettings'
import { geographicArea, geographicBearing, type Ruler } from '../drawing/measure'
import { describeFigure } from '../drawing/figureMeasure'
import { figureName, syncLinks } from '../drawing/shapeLinks'
import { syncFigures } from '../drawing/shapeRing'
import { geographicDistance } from '../map/gpxMetrics'
import { decimalYear, magneticDeclination } from '../coordinates/magneticDeclination'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

import { toast } from '@/components/ui/sonner'
import type { AngieDocument, DrawingShape, GeographicPosition, PlanPin, PlanStroke, Position } from '../../domain/document/types'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { copyText } from '../../platform/clipboard'
import type { GeographicCoordinate } from '../coordinates/coordinateTypes'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { MapModule } from '../map/MapModule'
import type { MapColumn, MapMenuItem, MapNotice } from '../map/MapModule'
import type { DocumentCommand } from '../../domain/document/documentCommand'
import { PlanDrawing } from './PlanDrawing'
import { PlanPins } from './PlanPins'
import { createDraftStore } from '../drawing/draftStore'
import { createPointStore } from '../drawing/penPoints'
import { AnnotationTools, GeometryTools, DrawingToolbar, type DrawingTool } from '../drawing/DrawingToolbar'
import { DrawingPanel } from '../drawing/DrawingPanel'
import { SelectionEditor } from '../drawing/SelectionEditor'
import { stacked } from '../drawing/drawingOrder'
import { ImageTools, type ImageMode, type ImageActions } from '../drawing/DrawingImages'
import { useDrawingTools } from '../drawing/useDrawingTools'
import { drawingMembers, groupVisible, type Projection } from '../drawing/shapeGeometry'
import { useDrawingSelection } from '../drawing/useDrawingSelection'
import { fromPlanInk, planInk } from './planInk'
import { PlanShapes, type PlanSurfaceActions } from './PlanShapes'
import { PlanNotes } from './PlanNotes'
import drawingStyles from '../drawing/drawing.module.css'
import { applyDocumentCommands, commandResult } from '@/domain/document/documentCommand'
import { drawingHistory, recordDrawingEdit, replayDrawingEdit } from '../drawing/drawingHistory'
import type { PlanMode } from './planTypes'
import { pinCorners, pinScreenScale, pinShape, withPinUnit } from '../elements/pinSize'
import { getPinBox } from '../elements/iconCatalog'
import { getPinAnchorPoint } from '../elements/pinPresentation'
import { MAX_MAP_LATITUDE } from '../map/mapNavigation'
import { useModuleZoom } from '@/layout/ModuleZoomContext'
import { addPlanStroke, placePlanPin, removePlanPin, togglePlanPin, updatePlanPin } from './planCommands'
import { withPinLook } from '../elements/pinLook'
import { initialPinSize, pinRanges } from '../settings/pinPreferences'
import { canvasColorVars } from '../drawing/canvasColors'
import styles from './plan.module.css'
import { tokenColor } from '@/styles/tokenColors'

const EMPTY_PINS: PlanPin[] = []
const EMPTY_STROKES: PlanStroke[] = []
const EMPTY_PLAN = { pins: EMPTY_PINS, strokes: EMPTY_STROKES }
export function PlanModule({ navigationKey, store, selectedId, onSelect, onCoordinateSelect, onNoticesChange }: {
  navigationKey: string
  store: DocumentStore
  selectedId: string | null
  onSelect: (id: string | null) => void
  onCoordinateSelect?: (point: GeographicCoordinate) => void
  onNoticesChange: (source: 'map' | 'plan', notice: MapNotice | null) => void
}) {
  const { document, documentGeneration } = useDocumentStore(store)
  const { blocked, blockedRef } = useViewportInteraction()
  const [mode, setMode] = useState<PlanMode>('select')
  const [color, setColor] = useState(() => tokenColor('--color-default-stroke'))
  const [width, setWidth] = useState(3), [opacity, setOpacity] = useState(1), [newLabel, setNewLabel] = useState<string | null>(null)
  const workspace = useRef<HTMLDivElement>(null)
  const tools = useDrawingTools(workspace)
  const mapItems: { current: ((client: { clientX: number; clientY: number }) => MapMenuItem[]) | null } = useRef(null)
  const canvas = useRef<PlanSurfaceActions>(null), notes = useRef<{ add: (at?: Position) => void }>(null)
  const [srcPanel, setSrcPanel] = useState<HTMLElement | null>(null)
  // Geometría column: where the Regla shows its measure and buttons.
  const [rulerSlot, setRulerSlot] = useState<HTMLElement | null>(null)
  const [markersPanel, setMarkersPanel] = useState<HTMLElement | null>(null), [gpxPanel, setGpxPanel] = useState<HTMLElement | null>(null)
  const { show: showPanel, hide: hidePanel } = tools
  const column = useMemo<MapColumn>(() => ({ markers: markersPanel, gpx: gpxPanel, show: showPanel, close: hidePanel }), [markersPanel, gpxPanel, showPanel, hidePanel])
  const imageActions = useRef<ImageActions>(null), [imageMode, setImageMode] = useState<ImageMode>('move')
  // A slider of Edición shows its figures before they are saved.
  const [shapeDraft, setShapeDraft] = useState<DrawingShape[] | null>(null)
  // The figure being drawn, measured live in Edición.
  const [draftStore] = useState(createDraftStore), [pointStore] = useState(createPointStore)
  const savedPlan: NonNullable<typeof document.plan> = document.plan ?? EMPTY_PLAN
  const plan = useMemo(() => shapeDraft ? { ...savedPlan, shapes: shapeDraft } : savedPlan, [shapeDraft, savedPlan])
  const visiblePins = useMemo(() => stacked(plan.pins.filter(pin => groupVisible(plan, pin.elementId)), plan.stack, pin => pin.elementId), [plan])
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
  // Pins of the Plano: size of a new one and the limits (Configuración > Plano).
  const pinPreferences = useSettings().settings.drawing.pins.plan
  const pinLimits = useMemo(() => ({ range: pinRanges(pinPreferences), shown: pinPreferences.shown }), [pinPreferences])
  const newPin = initialPinSize(pinPreferences)
  // Elements as the Plano shows them: each placed pin with its own look (size, turn, flip, name, anchor).
  const planElements = useMemo(() => {
    const looks = new Map(plan.pins.map(pin => [pin.elementId, pin.look]))
    return document.elements.map(element => withPinLook(element, looks.get(element.id)))
  }, [document.elements, plan.pins])
  const selected = planElements.find(element => element.id === selectedId)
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
  const synced = (next: NonNullable<typeof plan.shapes>, before: NonNullable<typeof plan.shapes>) => {
    const projection = canvas.current?.projection()
    return projection ? syncFigures(next, before, projection) : syncLinks(next, before)
  }
  const planPatch = (patch: Partial<typeof plan>) => (d: AngieDocument) => commandResult(d, { ...d, plan: { ...d.plan ?? EMPTY_PLAN, ...patch,
    ...(patch.shapes ? { shapes: synced(patch.shapes, d.plan?.shapes ?? []) } : {}) } })
  function change(patch: Partial<typeof plan>) { return apply(planPatch(patch)) }
  function selectObject(id: string | null) { tools.select(id); onSelect(null) }
  const elementIds = new Set(document.elements.map(e => e.id))

  // Outline of each shown pin on screen, as PlanPins draws it.
  function pinOutlines(projection: Projection) {
    return visiblePins.filter(pin => pin.visible).flatMap(pin => planElements.filter(e => e.id === pin.elementId).map(element => {
      const world = { x: pin.longitude, y: pin.latitude }, at = projection.screen(world)
      const shape = pinShape(element.visual, pinScreenScale(element.visual, projection.pixelsPerUnit(world), moduleZoom, pinPreferences.shown))
      return { id: element.id, at, points: pinCorners(at, getPinBox(shape), getPinAnchorPoint(shape, element.pinAnchor)) }
    }))
  }
  // Selection, Supr/Esc/Ctrl+Z, colour, width, unit and transforms, as in the Pizarra (useDrawingSelection).
  const {
    selection, chooseMany, choosePin, removeSelection, chooseTool, selectionKeys,
    shownFixed, shownColor, shownWidth, shownOpacity, restyle, chooseUnit, moveSelection, rotateSelection, flipChosen, arrange, lock, clipboard,
  } = useDrawingSelection<PlanStroke>({
    objects: plan, tools, mode, patch: planPatch, apply, blocked: () => blockedRef.current,
    projection: () => canvas.current?.projection() ?? null, ink: planInk, withInk: fromPlanInk, styled: () => true,
    elementIds, selectedId, onSelect,
    pins: visiblePins.filter(pin => pin.visible && elementIds.has(pin.elementId)).map(pin => ({ id: pin.elementId, at: { x: pin.longitude, y: pin.latitude },
      fixed: planElements.find(e => e.id === pin.elementId)!.visual.unit === 'screen' })),
    pinOutlines, notes: () => (plan.quickNotes ?? []).map(note => note.id),
    retirePin: id => doc => removePlanPin(doc, id),
    placePin: (id, at) => doc => placePlanPin(doc, id, { latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, at.y)), longitude: at.x }, newPin),
    pinUnit: (id, fixed, projection) => doc => {
      const pin = doc.plan?.pins.find(p => p.elementId === id), element = withPinLook(doc.elements.find(e => e.id === id)!, pin?.look)
      const pixelsPerMetre = pin ? projection.pixelsPerUnit({ x: pin.longitude, y: pin.latitude }) : 1
      return updatePlanPin(doc, id, { visual: withPinUnit(element.visual, fixed ? 'screen' : 'world', pixelsPerMetre, moduleZoom, pinLimits) })
    },
    color, width, opacity, setColor, setWidth, setOpacity, canReplay: direction => !!history[direction].length, replay, activate,
    name: 'plan', blankStroke: (id, color, width) => ({ id, color, width, points: [] }), viewCenter: () => canvas.current?.viewCenter() ?? null,
  })
  const placed = new Map(plan.pins.map(p => [p.elementId, p.visible]))
  // Whether something is chosen once the clicks of a double click have chosen it.
  const chosen = useRef<() => boolean>(() => false)
  useEffect(() => { chosen.current = () => selection.length > 0 })
  const settings = useSettings().settings, selectionOpacity = settings.drawing.selectionOpacity.plan
  // Regla: distance on the sphere and bearing from geographic north, or from magnetic north (WMM) when Configuración says so.
  const magnetic = settings.drawing.planBearing === 'magnetic'
  const ruler: Ruler = { units: settings.formats.units, magnetic, area: geographicArea,
    length: (a, b) => geographicDistance({ latitude: a.y, longitude: a.x }, { latitude: b.y, longitude: b.x }),
    bearing: (a, b) => geographicBearing(a, b) - (magnetic ? magneticDeclination(a.y, a.x, decimalYear(new Date())) : 0) }
  return <div className={`plan-module ${styles.base}`} data-mode={mode} onKeyDown={selectionKeys} style={{ '--selection-opacity': selectionOpacity / 100, ...canvasColorVars(settings.drawing.canvas) } as CSSProperties}>
    <DrawingToolbar module="plan" mode={mode} fixed={shownFixed} onFixed={chooseUnit} panels={tools.panels} toggle={tools.toggle} toggleColumn={tools.toggleColumn} onMode={chooseTool} replay={replay}
      canUndo={!!history.undo.length} canRedo={!!history.redo.length} color={shownColor} width={shownWidth} opacity={shownOpacity} blocked={blocked} onWidth={width => restyle({ width })} onColor={color => restyle({ color })} onOpacity={strokeOpacity => restyle({ strokeOpacity })} />
    <div className={drawingStyles.workspace} ref={workspace}>
    {/* Double click on a figure (or anything chosen on the map) opens its Edición, as in the Pizarra. */}
    <div className={styles.mapArea} onDoubleClick={event => {
      const target = event.target as Element
      // Mayús + double click chooses every node of a figure (Plumín): it does not open Edición.
      if (blockedRef.current || event.shiftKey || target.closest('input, textarea, button')) return
      // A marker opens its list (Marcadores); a figure, pin or anything chosen, its Edición (with any tool, as in the Pizarra).
      if (target.closest('.map-marker')) { tools.show('markers'); return }
      requestAnimationFrame(() => { if (chosen.current()) tools.show('edit') })
    }}>
    <MapModule contextItems={mapItems} srcPanel={srcPanel} column={column} toolMode={mode} markersInteractive={mode === 'select'} navigationKey={'plan.' + navigationKey} store={store} onCoordinateSelect={onCoordinateSelect} onNoticesChange={onNoticesChange} noticeSource="plan" claimsClick={() => chosen.current()} overlay={<>
      <PlanPins navigationKey={navigationKey} elements={planElements} pins={visiblePins} locked={plan.locked} mode={mode} selected={selection} moving={moving}
        onSelect={choosePin} onEdit={id => { if (!blockedRef.current) { choosePin(id); tools.show('edit') } }} onMove={(id, point) => apply(document => placePlanPin(document, id, point, newPin))}
        onNameMove={(id, nameOffset) => apply(document => updatePlanPin(document, id, { nameOffset }))}
        onTransform={(id, size, rotation) => apply(document => {
          const element = planElements.find(element => element.id === id)
          if (!element) throw new Error('El recurso ya no existe.')
          return updatePlanPin(document, id, { visual: { ...element.visual, size, rotation } })
        })}
        limits={pinLimits}
        onAnchor={(id, pinAnchor, point) => apply(document => applyDocumentCommands(document, [
          doc => updatePlanPin(doc, id, { pinAnchor }), doc => placePlanPin(doc, id, point)]))} />
      <PlanShapes emptyItems={client => mapItems.current?.(client) ?? []} rulerSlot={tools.panels.includes('geometry') ? rulerSlot : null} onDraft={draftStore.set} pointStore={pointStore} previewInk={setInkPreview} saveInk={change} objects={plan} suspended={blocked} mode={mode} actions={canvas}
        imageMode={imageMode} imageActions={imageActions} saveImages={images => change({ images })} selectImage={id => { selectObject(id); activate('select') }}
        color={color} width={width} opacity={opacity} fixed={tools.fixed} selected={tools.selected} select={selectObject}
        selection={selection} selectMany={chooseMany} pins={pinOutlines} previewPins={previewPins} moveSelection={moveSelection} rotateSelection={rotateSelection} onGhost={setGhost} faded={ghost}
        pick={mode === 'note' ? (_, at) => { notes.current?.add(at); setMode('select') } : undefined}
        change={change} ruler={ruler} flip={flipChosen} remove={removeSelection} arrange={arrange} lock={lock} clipboard={clipboard} openEdit={() => tools.show('edit')} onLabel={id => { tools.show('edit'); setNewLabel(id); chooseTool('select') }} warn={message => toast.error(message, { notice: 'planInput', id: noticeId })} />
      <PlanNotes notes={stacked(plan.quickNotes ?? [], plan.stack, note => note.id)} locked={plan.locked} enabled={!blocked && mode === 'select'} store={store} generation={documentGeneration} actions={notes}
        selected={tools.selected} select={selectObject} activate={() => activate('select')} save={update => apply(d => {
          const current = d.plan ?? EMPTY_PLAN
          return commandResult(d, { ...d, plan: { ...current, quickNotes: update(d.plan?.quickNotes ?? []) } })
        })} />
      <PlanDrawing navigationKey={navigationKey} mode={mode} color={color} width={width} opacity={opacity} fixed={tools.fixed} strokes={visibleStrokes} faded={ghost} placeId={selected?.id ?? null}
        onReject={message => toast.error(message, { notice: 'planInput', id: noticeId })}
        onStroke={stroke => apply(document => addPlanStroke(document, stroke))}
        onPlace={(id, point) => { if (apply(document => placePlanPin(document, id, point, newPin))) { setMode('select'); onCoordinateSelect?.(point) } }} />
    </>} />
    </div>
    {tools.panels.length > 0 && <DrawingPanel editTitle={figureName(plan.shapes ?? [], selection)} close={tools.hide} container={workspace} width={tools.panelWidth} setWidth={tools.setPanelWidth} panels={tools.panels} blocked={blocked}
      elements={document.elements} selection={tools.selection.length ? tools.selection : selectedId ? [selectedId] : []} placed={placed} select={id => { tools.select(null); onSelect(id) }} choose={chooseMany}
      placing={mode === 'place'} cancelPlace={() => setMode('select')}
      place={(id, client) => {
        onSelect(id)
        if (!client) { setMode('place'); return }
        const point = canvas.current?.drop(client)
        if (point && apply(d => placePlanPin(d, id, { latitude: point.y, longitude: point.x }, newPin))) setMode('select')
      }} center={id => { const p = pins.find(p => p.elementId === id); if (p) canvas.current?.center({ x: p.longitude, y: p.latitude }) }}
      pins={(ids, visible) => apply(d => applyDocumentCommands(d, ids.filter(id => visible === null || placed.get(id) !== visible).map(id =>
        doc => visible === null ? removePlanPin(doc, id) : togglePlanPin(doc, id))))}
      groups={plan.groups ?? []} saveGroups={groups => change({ groups })} fit={ids => canvas.current?.fit(ids)} locked={plan.locked} lock={lock}
      members={[...document.elements.filter(e => placed.has(e.id)).map(e => ({ id: e.id, name: e.name })), ...drawingMembers(plan)]}
      editor={<><SelectionEditor draftStore={draftStore} pointStore={pointStore} ink={{ color: shownColor, width: shownWidth, opacity: shownOpacity, restyle }} selection={tools.selection} key={tools.selection.join() || selectedId} objects={plan} selected={tools.selected} focusText={!!newLabel && newLabel === tools.selected} textFocused={() => setNewLabel(null)} pin={selected} clear={() => selectObject(null)}
        change={change} previewShapes={setShapeDraft} measure={s => { const p = canvas.current?.projection(); return p ? describeFigure(s, p, ruler) : null }} flip={flipChosen} arrange={arrange} lock={lock} pinRanges={pinLimits.range}
        pinInformation updatePin={patch => !!selected && apply(d => updatePlanPin(d, selected.id, patch))}
        previewPin={patch => { if (selected && !blockedRef.current) store.applyDocumentCommand(d => updatePlanPin(d, selected.id, patch)) }}
        removePin={pin ? () => { if (apply(d => removePlanPin(d, pin.elementId))) selectObject(null) } : undefined} />
        <ImageTools selected={!!plan.images?.some(i => i.id === tools.selected)} mode={imageMode}
        setMode={value => { activate('select'); setImageMode(value) }} remove={() => change({ images: plan.images?.filter(i => i.id !== tools.selected) })} /></>}
      annotations={<AnnotationTools mode={mode} onMode={chooseTool} blocked={blocked} onImage={file => imageActions.current?.insert(file)}
        onAddNote={() => activate(mode === 'note' ? 'select' : 'note')}
        pins={{ open: tools.panels.includes('resources'), toggle: () => tools.toggle('resources') }} />}
      geometry={<GeometryTools mode={mode} onMode={chooseTool} blocked={blocked} rulerSlot={setRulerSlot} />}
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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useSettings } from '../settings/useSettings'
import { geographicArea, geographicBearing, type Ruler } from '../drawing/measure'
import { describeFigure } from '../drawing/figureMeasure'
import { figureName, syncLinks } from '../drawing/shapeLinks'
import { syncFigures } from '../drawing/shapeRing'
import { geographicDistance } from '../map/gpxMetrics'
import { decimalYear, magneticDeclination } from '../coordinates/magneticDeclination'

import { notify, toast } from '@/components/ui/sonner'
import { editNotice } from '@/features/notices/editProblem'
import { textoNotificacion } from '@/features/notices/notificaciones'
import type { AngieDocument, DrawingShape, GeographicPosition, PlanPin, PlanStroke, Position } from '../../domain/document/types'
import { useViewportInteraction } from '../../layout/ViewportContext'
import { copyText } from '../../platform/clipboard'
import type { GeographicCoordinate } from '../coordinates/coordinateTypes'
import type { DocumentStore } from '../document/documentStore'
import { useDocumentStore } from '../document/documentStore'
import { MapModule } from '../map/MapModule'
import type { MapColumn, MapMenuItem, MapNotice, TrackHistory } from '../map/MapModule'
import type { DocumentCommand } from '../../domain/document/documentCommand'
import { PlanDrawing } from './PlanDrawing'
import { PlanPinCard } from './PlanPinCard'
import { PlanPins } from './PlanPins'
import { createDraftStore } from '../drawing/draftStore'
import { createGuideStore } from '../drawing/guideStore'
import { figureData } from '../drawing/figureData'
import { createPointStore } from '../drawing/penPoints'
import { ExportTools, ImportExportTools, DrawingToolbar, type DrawingTool, type ExportOptions } from '../drawing/DrawingToolbar'
import { boardSvg, canPickLocation, canvasMeasure, chooseSaveTarget, exportName, openExport, pictureToPng, pinIcons, saveExport, type SaveTarget } from '../board/boardExport'
import { planPicture } from './planExport'
import { ObjectTools } from '../drawing/ObjectTools'
import { InfoTools } from '../drawing/InfoTools'
import { PinNameField } from '../elements/PinEditor'
import { DrawingPanel } from '../drawing/DrawingPanel'
import { DrawingTools } from '../drawing/DrawingTools'
import { NodeTypeTools } from '../drawing/NodeTypeTools'
import { LineStyleLists } from '../drawing/ShapeStyleEditor'
import type { Layers } from '../drawing/GroupTree'
import { SelectionEditor } from '../drawing/SelectionEditor'
import { stacked } from '../drawing/drawingOrder'
import type { ImageMode, ImageActions } from '../drawing/DrawingImages'
import { useBaseTool, useDrawingTools } from '../drawing/useDrawingTools'
import { drawingMembers, groupVisible, objectOpacity, type Projection } from '../drawing/shapeGeometry'
import { useDrawingSelection } from '../drawing/useDrawingSelection'
import { fromPlanInk, planInk } from './planInk'
import { PlanShapes, type PlanSurfaceActions } from './PlanShapes'
import { PlanNotes } from './PlanNotes'
import drawingStyles from '../drawing/drawing.module.css'
import { applyDocumentCommands, commandResult, EditError } from '@/domain/document/documentCommand'
import { drawingHistory, recordDrawingEdit, replayDrawingEdit } from '../drawing/drawingHistory'
import type { PlanMode } from './planTypes'
import { pinCorners, pinScreenScale, pinShape, withPinUnit } from '../elements/pinSize'
import { getPinBox } from '../elements/iconCatalog'
import { getPinAnchorPoint } from '../elements/pinPresentation'
import { MAX_MAP_LATITUDE } from '../map/mapNavigation'
import { useModuleZoom } from '@/layout/ModuleZoomContext'
import { addPlanStroke, placePlanPin, removePlanPin, updatePlanPin } from './planCommands'
import { turnedPin, withPinLook } from '../elements/pinLook'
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
  const tools = useDrawingTools(workspace), baseTool = useBaseTool(mode)
  const mapItems: { current: ((client: { clientX: number; clientY: number }) => MapMenuItem[]) | null } = useRef(null)
  const canvas = useRef<PlanSurfaceActions>(null), notes = useRef<{ add: (at?: Position, box?: { width: number; height: number }) => void }>(null)
  const [srcPanel, setSrcPanel] = useState<HTMLElement | null>(null)
  // Geometría column: where the Regla shows its measure and buttons.
  const [markersPanel, setMarkersPanel] = useState<HTMLElement | null>(null), [gpxPanel, setGpxPanel] = useState<HTMLElement | null>(null)
  const { show: showPanel, hide: hidePanel } = tools
  // «Importar y exportar» (24-12): the map puts Importar GPX and Exportar GPX there.
  const [gpxImport, setGpxImport] = useState<HTMLElement | null>(null), [gpxExport, setGpxExport] = useState<HTMLElement | null>(null)
  const [profileHost, setProfileHost] = useState<HTMLElement | null>(null)
  const column = useMemo<MapColumn>(() => ({ markers: markersPanel, gpx: gpxPanel, gpxImport, gpxExport, profile: profileHost, show: showPanel, close: hidePanel }), [markersPanel, gpxPanel, gpxImport, gpxExport, profileHost, showPanel, hidePanel])
  const imageActions = useRef<ImageActions>(null), [imageMode, setImageMode] = useState<ImageMode>('move')
  // Recortar ends when another object is chosen.
  const [croppedId, setCroppedId] = useState<string | null>(null)
  if (imageMode === 'crop' && croppedId !== tools.selected) setImageMode('move')
  // A slider of Edición shows its figures before they are saved.
  const [shapeDraft, setShapeDraft] = useState<DrawingShape[] | null>(null)
  // A text label shows what is being typed in its field (Angie, 1-1); only on the canvas, the editor keeps the saved one.
  const [labelDraft, setLabelDraft] = useState<{ id: string; text: string } | null>(null)
  // An opacity slider of Grupos shows its change before it is saved.
  const [layerDraft, setLayerDraft] = useState<Layers | null>(null)
  // The figure being drawn, measured live in Edición.
  const [draftStore] = useState(createDraftStore), [pointStore] = useState(createPointStore), [guideStore] = useState(createGuideStore)
  const savedPlan: NonNullable<typeof document.plan> = document.plan ?? EMPTY_PLAN
  const plan = useMemo(() => { const drafted = shapeDraft ? { ...savedPlan, shapes: shapeDraft } : savedPlan; return layerDraft ? { ...drafted, ...layerDraft } : drafted }, [shapeDraft, savedPlan, layerDraft])
  const typed = useMemo(() => labelDraft ? { ...plan, labels: plan.labels?.map(l => l.id === labelDraft.id ? { ...l, text: labelDraft.text } : l) } : plan, [plan, labelDraft])
  const visiblePins = useMemo(() => stacked(plan.pins.filter(pin => groupVisible(plan, pin.elementId)), plan.stack, pin => pin.elementId), [plan])
  const [inkPreview, setInkPreview] = useState<PlanStroke[] | null>(null)
  // What is being moved, turned or edited, drawn faded under its new version.
  const [ghost, setGhost] = useState<string[]>([])
  const visibleStrokes = useMemo(() => ((!blocked && (mode === 'eraser' || mode === 'select' || mode === 'unplug') && inkPreview) || plan.strokes).filter(s => groupVisible(plan, s.id))
    // Opacity from the Grupos panel, only to draw them.
    .map(s => { const shown = objectOpacity(plan, s.id); return shown < 1 ? { ...s, strokeOpacity: (s.strokeOpacity ?? 1) * shown } : s }), [plan, blocked, mode, inkPreview])
  const history = drawingHistory(store, 'plan')
  const [located, setLocated] = useState(false), location = { shown: located, show: setLocated }
  const [trackHistory, setTrackHistory] = useState<TrackHistory | null>(null)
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
  // As drawn: with the opacity chosen in the Grupos panel (the editor keeps the pin's own).
  const shownElements = useMemo(() => planElements.map(element => {
    const shown = objectOpacity(plan, element.id)
    return shown < 1 ? { ...element, visual: { ...element.visual, opacity: (element.visual.opacity ?? 1) * shown } } : element
  }), [planElements, plan])
  const selected = planElements.find(element => element.id === selectedId)
  const pin = pins.find(pin => pin.elementId.toLowerCase() === selectedId?.toLowerCase())
  function apply(update: DocumentCommand, merge?: string) {
    const snapshot = store.getSnapshot()
    if (blockedRef.current || !snapshot.ready || snapshot.replacing || snapshot.documentGeneration !== documentGeneration) return false
    try {
      const accepted = recordDrawingEdit(store, 'plan', update, merge)
      if (!accepted) notify('planEdit', editNotice(store.getSnapshot().fileMessage, textoNotificacion('planEditFailed')), { id: noticeId })
      return accepted
    }
    catch (failure) { notify('planEdit', editNotice(failure, textoNotificacion('planEditFailed')), { id: noticeId }); return false }
  }
  function replay(direction: 'undo' | 'redo') {
    if (blockedRef.current) return
    // While a track is drawn or edited, Deshacer and Rehacer act on it (like Ctrl+Z and Ctrl+Y there).
    if (trackHistory) { trackHistory.replay(direction); return }
    try {
      if (drawingHistory(store, 'plan')[direction].length && !replayDrawingEdit(store, 'plan', direction)) {
        notify('planEdit', editNotice(store.getSnapshot().fileMessage, textoNotificacion('editRestoreFailed')), { id: noticeId })
      }
    }
    catch (error) { notify('planEdit', editNotice(error, textoNotificacion('editRestoreFailed')), { id: noticeId }) }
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
    selection, chooseMany, choosePin, removeSelection, eraseObjects, chooseTool, selectionKeys,
    shownFixed, shownColor, shownWidth, shownOpacity, restyle, chooseUnit, moveSelection, rotateSelection, flipChosen, turnChosen, arrange, arrangeBeside, lock, clipboard,
  } = useDrawingSelection<PlanStroke>({
    pointStore, objects: plan, tools, mode, patch: planPatch, apply, blocked: () => blockedRef.current,
    projection: () => canvas.current?.projection() ?? null, ink: planInk, withInk: fromPlanInk, styled: () => true,
    elementIds, selectedId, onSelect,
    pins: visiblePins.filter(pin => pin.visible && elementIds.has(pin.elementId)).map(pin => ({ id: pin.elementId, at: { x: pin.longitude, y: pin.latitude },
      fixed: planElements.find(e => e.id === pin.elementId)!.visual.unit === 'screen' })),
    pinOutlines, notes: () => (plan.quickNotes ?? []).map(note => note.id),
    retirePin: id => doc => removePlanPin(doc, id),
    placePin: (id, at) => doc => placePlanPin(doc, id, { latitude: Math.max(-MAX_MAP_LATITUDE, Math.min(MAX_MAP_LATITUDE, at.y)), longitude: at.x }, newPin),
    pinLook: (id, change) => doc => updatePlanPin(doc, id, { visual: turnedPin(withPinLook(doc.elements.find(e => e.id === id)!, doc.plan?.pins.find(p => p.elementId === id)?.look).visual, change) }),
    pinUnit: (id, fixed, projection) => doc => {
      const pin = doc.plan?.pins.find(p => p.elementId === id), element = withPinLook(doc.elements.find(e => e.id === id)!, pin?.look)
      const pixelsPerMetre = pin ? projection.pixelsPerUnit({ x: pin.longitude, y: pin.latitude }) : 1
      return updatePlanPin(doc, id, { visual: withPinUnit(element.visual, fixed ? 'screen' : 'world', pixelsPerMetre, moduleZoom, pinLimits) })
    },
    color, width, opacity, setColor, setWidth, setOpacity, canReplay: direction => !!history[direction].length, replay, activate,
    name: 'plan', blankStroke: (id, color, width) => ({ id, color, width, points: [] }), viewCenter: () => canvas.current?.viewCenter() ?? null,
  })
  const placed = new Map(plan.pins.map(p => [p.elementId, p.visible]))
  // Whether something is chosen (a click on the map then only clears it).
  const chosen = useRef<() => boolean>(() => false)
  useEffect(() => { chosen.current = () => selection.length > 0 || !!tools.selected })
  // The press clears the selection before the map gets its click: what was chosen is read when the button goes down.
  const chosenAtPress = useRef(false)
  const settings = useSettings().settings, selectionOpacity = settings.drawing.selectionOpacity.plan
  // Regla: distance on the sphere and bearing from geographic north, or from magnetic north (WMM) when Configuración says so.
  const magnetic = settings.drawing.planBearing === 'magnetic'
  const ruler: Ruler = { units: settings.formats.units, magnetic, area: geographicArea, place: p => p.y.toFixed(6) + ', ' + p.x.toFixed(6),
    length: (a, b) => geographicDistance({ latitude: a.y, longitude: a.x }, { latitude: b.y, longitude: b.x }),
    bearing: (a, b) => geographicBearing(a, b) - (magnetic ? magneticDeclination(a.y, a.x, decimalYear(new Date())) : 0) }
  // Exportar (Angie, 14-12): the drawing over the map as the view shows it now, without the map (its tiles cannot go into a file yet).
  const chosenIds = [...selection, tools.selected].filter((id): id is string => Boolean(id))
  const exportTitle = document.document.title + ' Plano'
  async function exportPlan({ format, selection: onlySelection }: ExportOptions, target: SaveTarget | null) {
    try {
      const projection = canvas.current?.projection()
      if (!projection) throw new Error('El mapa aún no está listo.')
      const root = getComputedStyle(window.document.documentElement)
      const family = root.getPropertyValue('--font-interface').trim() || 'sans-serif'
      const flat = planPicture(plan, shownElements, projection, ruler,
        (element, pin) => pinScreenScale(element.visual, projection.pixelsPerUnit({ x: pin.longitude, y: pin.latitude }), moduleZoom, pinPreferences.shown))
      const picture = boardSvg({ ...flat, only: onlySelection ? chosenIds : null, background: null, grid: null,
        colors: { stroke: tokenColor('--color-default-stroke'), label: tokenColor('--color-text'), labelOutline: tokenColor('--color-field'),
          note: { start: tokenColor('--color-quick-note-start'), end: tokenColor('--color-quick-note-end'), edge: tokenColor('--color-quick-note-edge'), text: tokenColor('--color-quick-note-text') } },
        fonts: { family, label: parseFloat(root.getPropertyValue('--control-font-size')) || 13, note: 13 },
        measure: canvasMeasure(), icons: await pinIcons(flat.elements) })
      if (!picture) { notify(onlySelection ? 'exportSelectionEmpty' : 'planExportEmpty', {}, { id: noticeId }); return }
      const name = exportName(exportTitle, format)
      const blob = format === 'svg' ? new Blob([picture.svg], { type: 'image/svg+xml' }) : await pictureToPng(picture, family)
      const nombre = await saveExport(blob, name, target)
      notify('planExported', { nombre, hora: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) }, { id: noticeId, action: { label: 'Abrir archivo', onClick: () => openExport(blob) } })
    } catch (error) { console.error('Exportar Plano', error); notify('planExportFailed', {}, { id: noticeId }) }
  }
  const pinText = (at: GeographicCoordinate) => `${at.latitude.toFixed(6)}, ${at.longitude.toFixed(6)}`
  async function copyPin(at: GeographicCoordinate) {
    if (blockedRef.current) return
    const copied = await copyText(pinText(at))
    if (!mounted.current || store.getSnapshot().documentGeneration !== documentGeneration) return
    if (!copied) notify('planCopy', {}, { id: noticeId })
  }
  const chosenShapes = (plan.shapes ?? []).filter(s => tools.selection.includes(s.id))
  return <div className={`plan-module ${styles.base}`} data-mode={mode} onKeyDown={selectionKeys} style={{ '--selection-opacity': selectionOpacity / 100, ...canvasColorVars(settings.drawing.canvas) } as CSSProperties}>
    <DrawingToolbar module="plan" fixed={shownFixed} onFixed={chooseUnit} location={location} mode={mode} panels={tools.panels} toggle={tools.toggle} toggleColumn={tools.toggleColumn} onMode={chooseTool} replay={replay}
      canUndo={trackHistory ? trackHistory.canUndo : !!history.undo.length} canRedo={trackHistory ? trackHistory.canRedo : !!history.redo.length} blocked={blocked} />
    <div className={drawingStyles.workspace} ref={workspace}>
    {/* Double click no longer opens Edición (Angie, 14-12); on a marker it still opens its list (Marcadores). */}
    <div className={styles.mapArea} onPointerDownCapture={() => { chosenAtPress.current = chosen.current() }} onDoubleClick={event => {
      const target = event.target as Element
      if (blockedRef.current || event.shiftKey || target.closest('input, textarea, button')) return
      if (target.closest('.map-marker')) tools.show('markers')
    }}>
    <MapModule location={location} contextItems={mapItems} srcPanel={srcPanel} column={column} toolMode={mode} onToolMode={previous => setMode(previous as PlanMode)} markersInteractive={mode === 'select'} navigationKey={'plan.' + navigationKey} store={store} onCoordinateSelect={onCoordinateSelect} onNoticesChange={onNoticesChange} noticeSource="plan" onTrackHistory={setTrackHistory} claimsClick={() => mode === 'select' || chosenAtPress.current || chosen.current()} overlay={<>
      <PlanPins navigationKey={navigationKey} elements={shownElements} pins={visiblePins} locked={plan.locked} mode={mode} selected={selection} moving={moving}
        onSelect={choosePin} onMove={(id, point) => apply(document => placePlanPin(document, id, point, newPin))}
        onNameMove={(id, nameOffset) => apply(document => updatePlanPin(document, id, { nameOffset }))}
        onTransform={(id, size, rotation) => apply(document => {
          const element = planElements.find(element => element.id === id)
          if (!element) throw new EditError('El elemento ya no existe.', true)
          return updatePlanPin(document, id, { visual: { ...element.visual, size, rotation } })
        })}
        limits={pinLimits}
        onAnchor={(id, pinAnchor, point) => apply(document => applyDocumentCommands(document, [
          doc => updatePlanPin(doc, id, { pinAnchor }), doc => placePlanPin(doc, id, point)]))} />
      <PlanShapes emptyItems={client => mapItems.current?.(client) ?? []} onDraft={draftStore.set} pointStore={pointStore} guideStore={guideStore} previewInk={setInkPreview} saved={savedPlan} previewShapes={setShapeDraft} saveInk={(patch, gone) => gone?.length ? eraseObjects(patch, gone) : change(patch)} objects={typed} suspended={blocked || trackHistory !== null} mode={mode} actions={canvas}
        imageMode={imageMode} imageActions={imageActions} saveImages={images => change({ images })} selectImage={id => { selectObject(id); activate('select') }}
        color={color} width={width} opacity={opacity} fixed={tools.fixed} selected={tools.selected} select={selectObject}
        selection={selection} selectMany={chooseMany} pins={pinOutlines} previewPins={previewPins} moveSelection={moveSelection} rotateSelection={rotateSelection} onGhost={setGhost} faded={ghost}
        pick={mode === 'note' ? (_, at) => { notes.current?.add(at); setMode('select') } : undefined}
        pickBox={mode === 'note' ? (_a, _b, a, b) => { notes.current?.add({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }, { width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }); setMode('select') } : undefined}
        change={change} ruler={ruler} flip={flipChosen} remove={removeSelection} arrange={arrange} lock={lock} clipboard={clipboard} openEdit={() => tools.show('geometry')} onLabel={id => { tools.show('geometry'); setNewLabel(id); chooseTool('select') }} warn={(message, detail = '') => notify('planInput', { detalle: message, ampliado: detail }, { id: noticeId })} />
      <PlanNotes notes={stacked((plan.quickNotes ?? []).filter(note => groupVisible(plan, note.id)), plan.stack, note => note.id)} opacity={id => objectOpacity(plan, id)} locked={plan.locked} enabled={!blocked && mode === 'select'} store={store} generation={documentGeneration} actions={notes}
        selected={tools.selected} select={selectObject} activate={() => activate('select')} save={update => apply(d => {
          const current = d.plan ?? EMPTY_PLAN
          return commandResult(d, { ...d, plan: { ...current, quickNotes: update(d.plan?.quickNotes ?? []) } })
        })} />
      <PlanDrawing navigationKey={navigationKey} mode={mode} color={color} width={width} opacity={opacity} fixed={tools.fixed} strokes={visibleStrokes} faded={ghost} placeId={selected?.id ?? null}
        onReject={(message, detail) => notify('planInput', { detalle: message, ampliado: detail }, { id: noticeId })}
        onStroke={stroke => apply(document => addPlanStroke(document, stroke))}
        onPlace={(id, point) => { if (apply(document => placePlanPin(document, id, point, newPin))) { setMode('select'); onCoordinateSelect?.(point) } }} />
      {/* With the Selector and one pin chosen (Angie, 30-12): its name, coordinates and state next to it. */}
      {selected && pin && mode === 'select' && selection.length < 2 && <PlanPinCard element={selected} coordinates={pinText(pin)} disabled={blocked} onCopy={() => { void copyPin(pin) }} />}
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
      }}
      retire={id => apply(d => removePlanPin(d, id))}
      groups={plan.groups ?? []} layers={plan} saveLayers={patch => change(patch)} previewLayers={setLayerDraft} locked={plan.locked} lock={lock} arrange={arrange} arrangeBeside={arrangeBeside}
      members={[...drawingMembers(plan), ...stacked(document.elements.filter(e => placed.has(e.id)), plan.stack, e => e.id).map(e => ({ id: e.id, name: e.name, kind: 'pin' as const }))]}
      editor={<><SelectionEditor surface="plan" ink={{ color: shownColor, width: shownWidth, opacity: shownOpacity, restyle }} selection={tools.selection} key={tools.selection.join() || selectedId} objects={plan} selected={tools.selected} focusText={!!newLabel && newLabel === tools.selected} textFocused={() => setNewLabel(null)} pin={selected} clear={() => selectObject(null)}
        change={change} previewShapes={setShapeDraft} previewLabel={setLabelDraft} flip={flipChosen} turn={turnChosen}
        crop={{ active: imageMode === 'crop', toggle: () => { activate('select'); setCroppedId(tools.selected); setImageMode(value => value === 'crop' ? 'move' : 'crop') } }}
        updatePin={patch => !!selected && apply(d => updatePlanPin(d, selected.id, patch))} /></>}
      pinName={element => { const pin = planElements.find(item => item.id === element.id) ?? element
        return <PinNameField pin={pin} disabled={blocked} fixedLook={!placed.has(pin.id)} updatePin={patch => apply(d => updatePlanPin(d, pin.id, patch))}
          previewPin={patch => { if (!blockedRef.current && placed.has(pin.id)) store.applyDocumentCommand(d => updatePlanPin(d, pin.id, patch)) }} /> }}
      tools={<DrawingTools mode={mode} base={baseTool} onMode={chooseTool} blocked={blocked}
        nodes={<NodeTypeTools shapes={plan.shapes ?? []} chosen={chosenShapes} pointStore={pointStore} change={shapes => change({ shapes })} blocked={blocked} />}
        lines={<LineStyleLists shapes={plan.shapes ?? []} chosen={chosenShapes} change={shapes => change({ shapes })} blocked={blocked} />}
        color={shownColor} onColor={color => restyle({ color })} width={shownWidth} onWidth={width => restyle({ width })} opacity={shownOpacity} onOpacity={strokeOpacity => restyle({ strokeOpacity })} />}
      geometry={<ObjectTools mode={mode} onMode={chooseTool} blocked={blocked} onAddNote={() => activate(mode === 'note' ? 'select' : 'note')} />}
      info={<InfoTools shapes={plan.shapes ?? []} selected={tools.selected} draftStore={draftStore}
        measure={s => { const p = canvas.current?.projection(); return p ? describeFigure(s, p, ruler) : null }}
        data={s => { const p = canvas.current?.projection(); return p ? figureData(s, p, ruler) : null }} guides={guideStore} />}
      exporting={<ImportExportTools blocked={blocked} onImage={file => imageActions.current?.insert(file)} gpxImport={setGpxImport}
        exporting={<ExportTools gpxExport={setGpxExport} blocked={blocked} canExportSelection={chosenIds.length > 0} backgrounds={['none']}
          pickTarget={canPickLocation() ? format => chooseSaveTarget(exportName(exportTitle, format)).catch(error => {
            console.error('Guardar en', error); notify('saveTargetFailed', {}, { id: noticeId }); return null }) : undefined}
          onExport={(options, target) => { void exportPlan(options, target) }} />} />}
      src={null} srcSection={setSrcPanel} markersSection={setMarkersPanel} gpxSection={setGpxPanel} />}
    </div>
    {/* Perfil GPX across the whole module, under the map and its column (Angie, 24-12). */}
    <div className="plan-profile" ref={setProfileHost} />
  </div>
}

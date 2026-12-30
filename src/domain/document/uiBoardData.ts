import { createEmptyDocument } from './defaultDocument'
import { numberDrawings } from './drawingNumbers'
import { pinLookOf } from './pinLook'
import type { AngieDocument, BoardStroke, DocumentElement, DocumentModuleId, DrawingGroup, DrawingLabel, DrawingObjects, DrawingShape, MapMarker,
  DrawingImage, MapGpxReference, PinLook, PlanPin, PlanStroke, Position, QuickNote, ReferencedBoardImage, TimelineEntry, UIBoardData, UIBoardDrawing, UIBoardImage, UIBoardPin, UIBoardQuickNote } from './types'
import { DEFAULT_PIN_SIZE } from './types'

// Only compare allowlisted projections, never the working document (which also
// owns geometry/resources). Shared immutable branches need no traversal.
function samePortableValue(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  const a = left as Record<string, unknown>, b = right as Record<string, unknown>
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && samePortableValue(a[key], b[key]))
}

function captureItems<Source, Value>(items: Source[], previous: Source[] | undefined, captured: Value[] | undefined, project: (item: Source) => Value): Value[] {
  if (items === previous && captured) return captured
  const next = items.map((item, index) => {
    if (captured && previous?.[index] === item) return captured[index]!
    const value = project(item)
    return captured && samePortableValue(value, captured[index]) ? captured[index]! : value
  })
  return captured && next.length === captured.length && next.every((item, index) => item === captured[index]) ? captured : next
}

const DRAWING_KEYS = ['images', 'backgroundImage', 'strokes', 'shapes', 'labels', 'groups', 'locked', 'hidden', 'opacities', 'names', 'numbers', 'stack', 'pins'] as const
function sameDrawing(left: Partial<Record<typeof DRAWING_KEYS[number], unknown>> | undefined, right: typeof left): boolean {
  return left === right || !!left && !!right && DRAWING_KEYS.every(key => left[key] === right[key])
}

export function sameUIBoardContent(left: UIBoardData, right: UIBoardData): boolean {
  return left.document.title === right.document.title && left.elements === right.elements && left.notebook === right.notebook
    && left.timeline === right.timeline && left.quickNotes === right.quickNotes && left.planQuickNotes === right.planQuickNotes && left.openModules === right.openModules
    && sameDrawing(left.board, right.board) && sameDrawing(left.plan, right.plan) && left.map?.markers === right.map?.markers && left.map?.gpx === right.map?.gpx
}

// Optional fields are copied only when present, so absent ones stay absent in the file.
function optional<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>
}
const copyPosition = (p: Position): Position => ({ x: p.x, y: p.y })
const copyGeo = (p: { latitude: number; longitude: number }) => ({ latitude: p.latitude, longitude: p.longitude })
function copyShape(shape: DrawingShape): DrawingShape {
  return { id: shape.id, kind: shape.kind, points: shape.points.map(copyPosition), color: shape.color, width: shape.width, unit: shape.unit,
    ...optional({ anchor: shape.anchor && copyPosition(shape.anchor), radii: shape.radii && copyPosition(shape.radii), rotation: shape.rotation,
      nodes: shape.nodes && [...shape.nodes], ring: shape.ring && [...shape.ring], marks: shape.marks && [...shape.marks], contacts: shape.contacts?.map(c => ({ node: c.node, angle: c.angle })), compound: shape.compound,
      fill: shape.fill, fillOpacity: shape.fillOpacity, strokeOpacity: shape.strokeOpacity, dash: shape.dash, arrows: shape.arrows, marker: shape.marker, ruler: shape.ruler }) }
}
function copyBoardStroke(stroke: BoardStroke): BoardStroke {
  const common = { id: stroke.id, width: stroke.width, points: stroke.points.map(copyPosition),
    ...optional({ anchor: stroke.anchor && copyPosition(stroke.anchor), rotation: stroke.rotation, strokeOpacity: stroke.strokeOpacity }) }
  return stroke.tool === 'pen' ? { ...common, tool: 'pen', color: stroke.color } : { ...common, tool: 'eraser', color: null }
}
function copyPlanStroke(stroke: PlanStroke): PlanStroke {
  const common = { id: stroke.id, color: stroke.color, width: stroke.width, ...optional({ rotation: stroke.rotation, strokeOpacity: stroke.strokeOpacity }) }
  return stroke.anchor ? { ...common, anchor: copyGeo(stroke.anchor), points: stroke.points.map(copyPosition) } : { ...common, points: stroke.points.map(copyGeo) }
}
const copyLabel = (label: DrawingLabel): DrawingLabel => ({ id: label.id, text: label.text, point: copyPosition(label.point),
  ...optional({ owner: label.owner, size: label.size, color: label.color, background: label.background, backgroundOpacity: label.backgroundOpacity, measure: label.measure, angle: label.angle, angleOuter: label.angleOuter, along: label.along, shift: label.shift && copyPosition(label.shift) }) })
const copyGroup = (group: DrawingGroup): DrawingGroup => ({ id: group.id, name: group.name, visible: group.visible, members: [...group.members], ...optional({ opacity: group.opacity }) })
const copyLook = (look: PinLook): PinLook => ({ size: look.size, unit: look.unit, ...optional({ rotation: look.rotation, flipX: look.flipX, opacity: look.opacity,
  nameFontSize: look.nameFontSize, nameHidden: look.nameHidden, nameOffset: look.nameOffset && copyPosition(look.nameOffset),
  anchor: look.anchor && (typeof look.anchor === 'string' ? look.anchor : copyPosition(look.anchor)) }) })
const copyPlanPin = (pin: PlanPin): PlanPin => ({ elementId: pin.elementId, visible: pin.visible, ...copyGeo(pin), ...optional({ look: pin.look && copyLook(pin.look) }) })
const copyMarker = (marker: MapMarker): MapMarker => ({ id: marker.id, name: marker.name, ...copyGeo(marker), color: marker.color,
  ...optional({ labelVisible: marker.labelVisible }) })
const copyNote = (note: QuickNote): UIBoardQuickNote => ({ id: note.id, title: note.title, text: note.text, scale: note.scale,
  position: copyPosition(note.position), width: note.width, height: note.height })
const copyImage = (image: DrawingImage & { source: { resourceId: string } }): UIBoardImage => ({ id: image.id, name: image.source.name, resourceId: image.source.resourceId,
  corners: [copyPosition(image.corners[0]), copyPosition(image.corners[1])], rotation: image.rotation, flipX: image.flipX, flipY: image.flipY,
  crop: { left: image.crop.left, top: image.crop.top, right: image.crop.right, bottom: image.crop.bottom } })
const copyBackground = (image: ReferencedBoardImage): ReferencedBoardImage => ({ resourceId: image.resourceId,
  layout: { x: image.layout.x, y: image.layout.y, width: image.layout.width, height: image.layout.height } })
const copyGpx = (gpx: MapGpxReference): MapGpxReference => ({ id: gpx.id, name: gpx.name, size: gpx.size, lastModified: gpx.lastModified, fingerprint: gpx.fingerprint,
  visible: gpx.visible, color: gpx.color, kilometers: gpx.kilometers, kilometerInterval: gpx.kilometerInterval,
  ...(gpx.width !== undefined ? { width: gpx.width } : {}), ...(gpx.opacity !== undefined ? { opacity: gpx.opacity } : {}) })
/** Solo las imágenes con original identificado se pueden guardar (17-12). */
const savedImages = (images: DrawingImage[] | undefined) => images?.filter((image): image is DrawingImage & { source: { resourceId: string } } => Boolean(image.source.resourceId))
function copyPin(element: DocumentElement): UIBoardPin {
  const anchor = element.pinAnchor
  return { position: element.position && copyPosition(element.position), visible: element.pinVisible, size: element.visual.size, unit: element.visual.unit,
    ...optional({ rotation: element.visual.rotation, flipX: element.visual.flipX, opacity: element.visual.opacity, nameFontSize: element.nameFontSize, nameHidden: element.nameHidden,
      nameOffset: element.nameOffset && copyPosition(element.nameOffset), nameColor: element.nameColor,
      anchor: anchor && (typeof anchor === 'string' ? anchor : copyPosition(anchor)) }) }
}

type DrawingSource<Stroke> = DrawingObjects & { strokes?: Stroke[]; pins?: PlanPin[]; backgroundImage?: ReferencedBoardImage }
type Captured<Stroke> = UIBoardDrawing<Stroke> & { pins?: PlanPin[]; backgroundImage?: ReferencedBoardImage }
// Each list keeps its captured copy while unchanged; empty lists are left out of the file.
function captureDrawing<Stroke>(current: DrawingSource<Stroke> | undefined, previous: DrawingSource<Stroke> | undefined, captured: Captured<Stroke> | undefined,
  copyStroke: (stroke: Stroke) => Stroke): Captured<Stroke> | undefined {
  const images = savedImages(current?.images), previousImages = savedImages(previous?.images)
  const lists = {
    images: images?.length ? captureItems(images, current?.images === previous?.images ? previousImages : undefined, captured?.images, copyImage) : undefined,
    backgroundImage: current?.backgroundImage ? (captured?.backgroundImage && samePortableValue(copyBackground(current.backgroundImage), captured.backgroundImage)
      ? captured.backgroundImage : copyBackground(current.backgroundImage)) : undefined,
    strokes: current?.strokes?.length ? captureItems(current.strokes, previous?.strokes, captured?.strokes, copyStroke) : undefined,
    shapes: current?.shapes?.length ? captureItems(current.shapes, previous?.shapes, captured?.shapes, copyShape) : undefined,
    labels: current?.labels?.length ? captureItems(current.labels, previous?.labels, captured?.labels, copyLabel) : undefined,
    groups: current?.groups?.length ? captureItems(current.groups, previous?.groups, captured?.groups, copyGroup) : undefined,
    locked: current?.locked?.length ? captureItems(current.locked, previous?.locked, captured?.locked, id => id) : undefined,
    hidden: current?.hidden?.length ? captureItems(current.hidden, previous?.hidden, captured?.hidden, id => id) : undefined,
    opacities: current?.opacities?.length ? captureItems(current.opacities, previous?.opacities, captured?.opacities, item => ({ id: item.id, opacity: item.opacity })) : undefined,
    names: current?.names?.length ? captureItems(current.names, previous?.names, captured?.names, item => ({ id: item.id, name: item.name })) : undefined,
    numbers: current?.numbers?.length ? captureItems(current.numbers, previous?.numbers, captured?.numbers, item => ({ id: item.id, number: item.number })) : undefined,
    stack: current?.stack?.length ? captureItems(current.stack, previous?.stack, captured?.stack, id => id) : undefined,
    pins: current?.pins?.length ? captureItems(current.pins, previous?.pins, captured?.pins, copyPlanPin) : undefined,
  }
  const result = optional(lists)
  if (!Object.keys(result).length) return undefined
  return captured && sameDrawing(result, captured) ? captured : result
}

function copyTimeline(entry: TimelineEntry): TimelineEntry {
  const revisions = entry.revisions.map(revision => revision.kind === 'text'
    ? { id: revision.id, kind: revision.kind, recordedAt: revision.recordedAt, text: revision.text }
    : { id: revision.id, kind: revision.kind, recordedAt: revision.recordedAt })
  const common = { id: entry.id, occurredAt: entry.occurredAt, revisions }
  return entry.type === 'manual' ? { ...common, type: 'manual', text: entry.text } : {
    ...common, type: 'status-change', unitId: entry.unitId, unitName: entry.unitName,
    previousStatus: entry.previousStatus, nextStatus: entry.nextStatus,
    ...(entry.customLabel === undefined ? {} : { customLabel: entry.customLabel }),
    ...(entry.customColor === undefined ? {} : { customColor: entry.customColor }),
  }
}

// Explicit allowlist: new UI state cannot silently become portable data.
export function captureUIBoard(document: AngieDocument, openModules: readonly DocumentModuleId[], previous?: { document: AngieDocument; data: UIBoardData }): UIBoardData {
  const source = previous?.document, data = previous?.data
  return {
    format: 'angie-uiboard',
    document: { id: document.document.id, title: document.document.title, createdAt: document.document.createdAt, updatedAt: document.document.updatedAt },
    elements: captureItems(document.elements, source?.elements, data?.elements, element => {
      const common = { id: element.id, name: element.name, information: element.information,
        icon: element.visual.type === 'asset' ? { type: 'asset' as const, assetId: element.visual.assetId } : { type: 'emoji' as const, value: element.visual.value },
        pin: copyPin(element) }
      return element.isUnit ? { ...common, isUnit: true, operational: {
        status: element.operational.status, currentEntryId: element.operational.currentEntryId,
        notes: element.operational.notes, tags: [...element.operational.tags],
        ...(element.operational.notesColor === undefined ? {} : { notesColor: element.operational.notesColor }),
      } } : { ...common, isUnit: false, operational: null }
    }),
    notebook: captureItems(document.notebook, source?.notebook, data?.notebook, block => block.type === 'note'
      ? { id: block.id, type: block.type, title: block.title, text: block.text }
      : { id: block.id, type: block.type, title: block.title, items: block.items.map(item => ({ id: item.id, text: item.text, checked: item.checked })) }),
    timeline: captureItems(document.timeline, source?.timeline, data?.timeline, copyTimeline),
    quickNotes: captureItems(document.board.quickNotes, source?.board.quickNotes, data?.quickNotes, copyNote),
    ...(document.plan?.quickNotes?.length ? { planQuickNotes: captureItems(document.plan.quickNotes, source?.plan?.quickNotes, data?.planQuickNotes, copyNote) } : {}),
    ...optional({ board: captureDrawing(document.board, source?.board, data?.board, copyBoardStroke),
      plan: captureDrawing(document.plan, source?.plan, data?.plan, copyPlanStroke) }),
    ...(document.map?.markers.length || document.map?.gpx.length ? { map: {
      markers: captureItems(document.map.markers, source?.map?.markers, data?.map?.markers, copyMarker),
      ...(document.map.gpx.length ? { gpx: captureItems(document.map.gpx, source?.map?.gpx, data?.map?.gpx, copyGpx) } : {}) } } : {}),
    openModules: data && samePortableValue(openModules, data.openModules) ? data.openModules : [...openModules],
  }
}

// References to objects that are not in the file (images, removed pins) are dropped instead of rejecting it.
function restoreDrawing<Stroke extends { id: string }>(data: UIBoardDrawing<Stroke> | undefined, known: Set<string>, notes: UIBoardData['quickNotes']) {
  const strokes = structuredClone(data?.strokes ?? []), shapes = structuredClone(data?.shapes ?? []), labels = structuredClone(data?.labels ?? [])
  const images: DrawingImage[] = (data?.images ?? []).map(image => ({ id: image.id, source: { name: image.name, resourceId: image.resourceId },
    corners: [{ ...image.corners[0] }, { ...image.corners[1] }], rotation: image.rotation, flipX: image.flipX, flipY: image.flipY, crop: { ...image.crop } }))
  for (const item of [...strokes, ...shapes, ...labels, ...images]) known.add(item.id)
  for (const shape of shapes) if (shape.nodes && shape.nodes.length !== shape.points.length) delete shape.nodes
  for (const shape of shapes) if (shape.ring && !shape.radii) delete shape.ring
  for (const shape of shapes) if (shape.marks && !shape.radii) delete shape.marks
  for (const shape of shapes) if (shape.contacts && !shape.radii) delete shape.contacts
  for (const label of labels) if (label.owner && !known.has(label.owner)) delete label.owner
  const groups = (data?.groups ?? []).map(group => ({ ...group, members: group.members.filter(id => known.has(id)) }))
  for (const note of notes) known.add(note.id)
  const locked = [...new Set(data?.locked ?? [])].filter(id => known.has(id)), stack = [...new Set(data?.stack ?? [])].filter(id => known.has(id))
  const hidden = [...new Set(data?.hidden ?? [])].filter(id => known.has(id)), opacities = (data?.opacities ?? []).filter(item => known.has(item.id)).map(item => ({ ...item }))
  const names = (data?.names ?? []).filter(item => known.has(item.id) && item.name.trim()).map(item => ({ ...item }))
  const numbers = (data?.numbers ?? []).map(item => ({ ...item }))
  return { strokes, ...(images.length ? { images } : {}), ...(shapes.length ? { shapes } : {}), ...(labels.length ? { labels } : {}), ...(groups.length ? { groups } : {}), ...(locked.length ? { locked } : {}),
    ...(hidden.length ? { hidden } : {}), ...(opacities.length ? { opacities } : {}), ...(names.length ? { names } : {}), ...(numbers.length ? { numbers } : {}), ...(stack.length ? { stack } : {}) }
}

export function openUIBoard(data: UIBoardData): AngieDocument {
  const document = createEmptyDocument(data.document.title)
  document.document = { ...data.document }
  document.elements = data.elements.map(element => {
    const pin = element.pin
    const common = { id: element.id, name: element.name, information: element.information,
      visual: { ...element.icon, ...(pin ? { size: pin.size, unit: pin.unit, ...optional({ rotation: pin.rotation, flipX: pin.flipX, opacity: pin.opacity }) } : DEFAULT_PIN_SIZE) },
      position: pin?.position ? { ...pin.position } : null, pinVisible: true,
      ...(pin ? optional({ nameFontSize: pin.nameFontSize, nameHidden: pin.nameHidden, nameOffset: pin.nameOffset && { ...pin.nameOffset },
        nameColor: pin.nameColor, pinAnchor: pin.anchor && (typeof pin.anchor === 'string' ? pin.anchor : { ...pin.anchor }) }) : {}) }
    return element.isUnit ? { ...common, isUnit: true, operational: structuredClone(element.operational) }
      : { ...common, isUnit: false, operational: null }
  })
  document.notebook = structuredClone(data.notebook)
  document.timeline = structuredClone(data.timeline)
  const restoreNotes = (notes: UIBoardData['quickNotes']): QuickNote[] => notes.map((note, index) => note.position
    ? { id: note.id, title: note.title, text: note.text, scale: note.scale ?? 1, width: note.width ?? 180, height: note.height ?? 64, position: { ...note.position } }
    : { id: note.id, title: note.title, text: note.text, scale: 1, width: 180, height: 64,
      position: { x: 110 + index % 4 * 200, y: 60 + Math.floor(index / 4) * 84 } })
  const elements = new Set(document.elements.map(element => element.id))
  document.board = { ...document.board, ...restoreDrawing(data.board, new Set(elements), data.quickNotes), quickNotes: restoreNotes(data.quickNotes),
    ...(data.board?.backgroundImage ? { backgroundImage: copyBackground(data.board.backgroundImage) } : {}) }
  // Pins hidden with the eye that Elementos and Dotaciones had until 30-12: they stay hidden through Grupos, whose eye shows them again.
  const hiddenPins = data.elements.filter(element => element.pin?.position && !element.pin.visible).map(element => element.id)
  if (hiddenPins.length) document.board.hidden = [...new Set([...document.board.hidden ?? [], ...hiddenPins])]
  if (data.planQuickNotes?.length || data.plan) {
    // A pin saved before the Plano kept its own look starts with the element's.
    const pins = (data.plan?.pins ?? []).filter(pin => elements.has(pin.elementId))
      .map(pin => ({ ...structuredClone(pin), look: pin.look ? structuredClone(pin.look) : pinLookOf(document.elements.find(element => element.id === pin.elementId)!) }))
    document.plan = { ...restoreDrawing(data.plan, new Set(elements), data.planQuickNotes ?? []), pins, quickNotes: restoreNotes(data.planQuickNotes ?? []) }
  }
  if (data.map?.markers.length || data.map?.gpx?.length) document.map = { markers: structuredClone(data.map.markers), gpx: structuredClone(data.map.gpx ?? []) }
  return numberDrawings(document)
}

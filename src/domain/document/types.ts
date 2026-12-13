export const DOCUMENT_STATUSES = [
  'Disponible', 'Activada', 'Aproximandose', 'Interviniendo',
  'Trasladando', 'Transfiriendo', 'Operativa', 'Inoperativa',
] as const

export type OperationalStatus = typeof DOCUMENT_STATUSES[number] | 'Personalizada'
export type AssetId =
  | 'ambulance' | 'pathfinder' | 'quad' | 'doctor' | 'nurse'
  | 'checkpoint' | 'hydration' | 'start' | 'finish' | 'warning' | 'pushpin'
  | 'refreshment' | 'firstAid' | 'tent' | 'communications' | 'roadClosure' | 'timing'
  | 'aed' | 'backpack' | 'noEntry' | 'commandPost' | 'meetingPoint'
export type DocumentModuleId = 'board' | 'elements' | 'dotations' | 'information' | 'operations' | 'coordinates' | 'map' | 'plan' | 'clock' | 'calculator' | 'notebook' | 'timeline' | 'reports' | 'calendar'

export interface Position { x: number; y: number }
export type PinNameColor = 'dark' | 'light' | 'yellow' | 'blue' | 'green' | 'red'
export type PinAnchor = 'top-left' | 'top' | 'top-right' | 'left' | 'center' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right' | Position
/** `opacity`: 0.1–1 of the pin's icon and name on its surface (missing = 1). */
interface PinTransform { rotation?: number; flipX?: boolean; opacity?: number }
type PinIcon = { type: 'asset'; assetId: AssetId } | { type: 'emoji'; value: string }
/** Like figures: `world` sizes are metres and follow the zoom; `screen` sizes are pixels that stay fixed. */
export type PinUnit = 'world' | 'screen'
/** `size` is the long side of the pin, in its unit. */
export type ElementVisual = PinTransform & PinIcon & { size: number; unit: PinUnit }
/** A pin drawn at one zoom: `scale` multiplies its base box (pixels or board units per base unit). */
export type PinShape = PinTransform & PinIcon & { scale: number }
/** Pins brought in without a size (UIBoard files keep only the icon). */
export const DEFAULT_PIN_SIZE = { size: 50, unit: 'world' } as const satisfies Pick<ElementVisual, 'size' | 'unit'>

export type BoardStroke = {
  id: string
  width: number
  points: Position[]
  /** Only in screen-pixel strokes: points are pixel offsets from this point. */
  anchor?: Position
  /** Clockwise turn in degrees on screen of the stroke's own axes (its selection frame). */
  rotation?: number
  /** Opacity of the line (0–1; without it, opaque). */
  strokeOpacity?: number
} & ({ tool: 'pen'; color: string } | { tool: 'eraser'; color: null })

export interface DrawingShape {
  id: string
  kind: 'line' | 'polygon' | 'rectangle' | 'ellipse' | 'curve'
  points: Position[]
  color: string
  width: number
  unit: 'world' | 'screen'
  /** Only in screen-pixel lines and polygons: points are pixel offsets from this point. */
  anchor?: Position
  radii?: Position
  /** Clockwise turn in degrees on screen of the figure's own axes (an ellipse's radii, the selection frame). */
  rotation?: number
  /** Lines and polygons in metres: per point, the id of the point it is unified with (null: on its own). Points with the
   * same id, in this or other figures, stay in one place and move together. */
  nodes?: (string | null)[]
  /** Circles: unified points that lie on the circumference (lines joined there keep their point on it when the circle changes). */
  ring?: string[]
  /** Circles: points made on the circumference, as angles in degrees in the circle's own axes (lines can join there). */
  marks?: number[]
  /** Circles touching other circles by the edge: the shared contact (`node`, the same id in both) at `angle` degrees in this
   * circle's own axes. When one of them changes, the other moves so the contact stays where both meet. */
  contacts?: { node: string; angle: number }[]
  /** Lines and polygons combined into one compound path: the same id in every figure of it (they are selected and moved as one). */
  compound?: string
  /** Polygons, rectangles and circles: fill colour (HEX of the user) and its opacity (0–1; without it, opaque). */
  fill?: string
  fillOpacity?: number
  /** Opacity of the line (0–1; without it, opaque). */
  strokeOpacity?: number
  /** Trazo: dashed or dotted (without it, continuous). */
  dash?: 'dash' | 'dot'
  /** Open lines: arrow heads at the first point, the last one or both. */
  arrows?: 'start' | 'end' | 'both'
}
// size is in screen pixels; colours are the user's HEX choice. Without them the label uses the theme.
export interface DrawingLabel { id: string; text: string; point: Position; owner?: string; size?: number; color?: string; background?: string }
export interface DrawingGroup { id: string; name: string; visible: boolean; members: string[] }
export interface DrawingImage {
  id: string; source: { name: string }; corners: [Position, Position]; rotation: number; flipX: boolean; flipY: boolean
  crop: { left: number; top: number; right: number; bottom: number }
}
export interface DrawingObjects {
  images?: DrawingImage[]
  shapes?: DrawingShape[]
  labels?: DrawingLabel[]
  groups?: DrawingGroup[]
  /** Locked objects of this surface (figures, strokes, labels, pins by element id, quick notes): drawn, but not selected or changed. */
  locked?: string[]
  /** Drawing order of this surface's pins (element ids) and quick notes, from bottom to top; those not listed go below. */
  stack?: string[]
}
export interface QuickNote { id: string; title: string; text: string; scale: number; position: Position; width: number; height: number }
export interface UnitOperational { status: OperationalStatus | null; currentEntryId: string | null; notes: string; notesColor?: string; tags: string[] }
export type DocumentElement = {
  id: string
  name: string
  visual: ElementVisual
  information: string
  position: Position | null
  nameFontSize?: number
  nameHidden?: boolean
  nameOffset?: Position
  nameColor?: PinNameColor
  pinAnchor?: PinAnchor
  pinVisible: boolean
  readonly isUnit: boolean
} & (
  | { readonly isUnit: true; operational: UnitOperational }
  | { readonly isUnit: false; operational: null }
)

export interface ChecklistItem { id: string; text: string; checked: boolean }
export type NotebookBlock =
  | { id: string; type: 'note'; title: string; text: string }
  | { id: string; type: 'checklist'; title: string; items: ChecklistItem[] }

export type TimelineRevision =
  | { id: string; kind: 'text'; recordedAt: string; text: string }
  | { id: string; kind: 'delete' | 'correction'; recordedAt: string }
export type TimelineEntry = { revisions: TimelineRevision[] } & (
  | { id: string; type: 'manual'; occurredAt: string; text: string }
  | {
    id: string
    type: 'status-change'
    occurredAt: string
    unitId: string
    unitName: string
    previousStatus: OperationalStatus | null
    nextStatus: OperationalStatus
    customLabel?: string
    customColor?: string
  }
)

export interface ModuleLayout { x: number; y: number; width: number; height: number; referenceSize: { width: number; height: number } }

/** Working state. Window geometry, images, GPX and other resources live only for the current session. */
export interface AngieDocument {
  document: { readonly id: string; title: string; readonly createdAt: string; updatedAt: string }
  board: DrawingObjects & { metersPerUnit?: number; strokes: BoardStroke[]; quickNotes: QuickNote[]; backgroundImage?: ReferencedBoardImage }
  elements: DocumentElement[]
  notebook: NotebookBlock[]
  timeline: TimelineEntry[]
  map?: MapDocument
  plan?: OperationalPlanDocument
}

export interface MapMarker { id: string; name: string; latitude: number; longitude: number; color: string
  /** Name label always shown; by default it only appears on hover. */
  labelVisible?: boolean }
export interface MapGpxReference {
  id: string
  name: string
  size: number
  lastModified: number
  fingerprint: string
  visible: boolean
  color: string
  kilometers: boolean
  kilometerInterval: 0.1 | 0.5 | 1 | 5 | 10
}
export interface MapOverlay {
  id: string; name: string; type: 'WMS' | 'XYZ' | 'WMTS' | 'GRID' | 'POINTS'; url: string
  layer?: string; matrix?: string; style?: string; format?: string; opacity: number; active: boolean
  minZoom?: number; attribution?: string; version?: string
}
export interface MapDocument { overlays?: MapOverlay[]; markers: MapMarker[]; gpx: MapGpxReference[] }
export interface GeographicPosition { latitude: number; longitude: number }
/** How a pin looks on one surface. Icon, name and name colour belong to the element; the Pizarra keeps its look on the
 * element itself, the Plano on its pin (without `look`, a pin saved before shows the element's). */
export interface PinLook {
  size: number; unit: PinUnit; rotation?: number; flipX?: boolean; opacity?: number
  nameFontSize?: number; nameHidden?: boolean; nameOffset?: Position; anchor?: PinAnchor
}
export interface PlanPin extends GeographicPosition { elementId: string; visible: boolean; look?: PinLook }
/** A screen-pixel stroke keeps its anchor on the map and its points as pixel offsets. */
export type PlanStroke = { id: string; color: string; width: number; rotation?: number; strokeOpacity?: number }
  & ({ anchor?: undefined; points: GeographicPosition[] } | { anchor: GeographicPosition; points: Position[] })
interface OperationalPlanDocument extends DrawingObjects { quickNotes?: QuickNote[]; pins: PlanPin[]; strokes: PlanStroke[] }
export interface ReferencedBoardImage { resourceId: string; layout: { x: number; y: number; width: number; height: number } }

type ElementIcon = { type: 'asset'; assetId: AssetId } | { type: 'emoji'; value: string }
/** The element's pin: its place on the Pizarra (null: not placed) and how it looks there and on the Plano. */
export interface UIBoardPin {
  position: Position | null; visible: boolean; size: number; unit: PinUnit; rotation?: number; flipX?: boolean; opacity?: number
  nameFontSize?: number; nameHidden?: boolean; nameOffset?: Position; nameColor?: PinNameColor; anchor?: PinAnchor
}
export type UIBoardElement = {
  id: string; name: string; icon: ElementIcon; information: string; pin?: UIBoardPin
} & ({ isUnit: true; operational: UnitOperational } | { isUnit: false; operational: null })
/** Notes saved before their place was kept have only their text and are laid out again. */
export type UIBoardQuickNote = Pick<QuickNote, 'id' | 'title' | 'text'> & Partial<Pick<QuickNote, 'scale' | 'position' | 'width' | 'height'>>
/** Drawn objects of the Pizarra or the Plano. Images are not kept (they are files of the session). */
export interface UIBoardDrawing<Stroke> { strokes?: Stroke[]; shapes?: DrawingShape[]; labels?: DrawingLabel[]; groups?: DrawingGroup[]; locked?: string[]; stack?: string[] }

/** The only file and recovery contract: drawings, pins, quick notes and markers, never images, GPX or other resources. */
export interface UIBoardData {
  format: 'angie-uiboard'
  document: AngieDocument['document']
  elements: UIBoardElement[]
  notebook: NotebookBlock[]
  timeline: TimelineEntry[]
  quickNotes: UIBoardQuickNote[]
  planQuickNotes?: UIBoardQuickNote[]
  board?: UIBoardDrawing<BoardStroke>
  plan?: UIBoardDrawing<PlanStroke> & { pins?: PlanPin[] }
  map?: { markers: MapMarker[] }
  openModules: DocumentModuleId[]
}

export interface ValidationIssue { path: string; message: string }
export type ValidationResult<T> =
  | { success: true; document: T }
  | { success: false; errors: ValidationIssue[] }

import { DRAWING_WIDTH_MAX } from '../drawing/shapeStyle'
import { moveDrawingLabels, removeDrawingReferences } from '@/domain/document/drawingReferences'
import { unwrapLongitude } from '../map/longitudeGeometry'
import type { AngieDocument, GeographicPosition, PinLook, PlanStroke } from '../../domain/document/types'
import { MAX_MAP_LATITUDE } from '../map/mapNavigation'
import { INPUT_BUDGETS, budgetIssue, InputBudgetError } from '../../domain/input/inputBudgets'
import { applyDocumentCommands, commandResult } from '../../domain/document/documentCommand'
import { patchedLook, pinLookOf, splitPinPatch } from '../elements/pinLook'
import { updateElement } from '../elements/elementCommands'
import type { ElementPatch } from '../elements/elementTypes'
import { clampPinSize, PIN_SIZE_BOUNDS } from '../elements/pinSize'

function position(point: GeographicPosition): GeographicPosition {
  if (![point.latitude, point.longitude].every(Number.isFinite) || Math.abs(point.latitude) > MAX_MAP_LATITUDE || Math.abs(point.longitude) > 180) {
    throw new Error('La ubicación queda fuera de los límites del mapa.')
  }
  return { latitude: point.latitude, longitude: point.longitude }
}

/** `initial`: size of a pin that is new on the Plano (Configuración > Plano); an existing one keeps its own. */
export function placePlanPin(document: AngieDocument, elementId: string, point: GeographicPosition, initial?: Pick<PinLook, 'size' | 'unit'>) {
  const element = document.elements.find(element => element.id.toLowerCase() === elementId.toLowerCase())
  if (!element) throw new Error('El recurso ya no existe.')
  const location = position(point)
  const plan = document.plan ?? { pins: [], strokes: [] }
  const pin = plan.pins.find(pin => pin.elementId.toLowerCase() === element.id.toLowerCase())
  if (pin?.visible && pin.latitude === location.latitude && pin.longitude === location.longitude) return commandResult(document, document)
  // A pin keeps its own look when it moves; a new one starts with the element's (the Pizarra's).
  const nextPin = { ...pin, elementId: element.id, ...location, visible: true, look: pin?.look ?? { ...pinLookOf(element), ...initial } }
  const moved = pin ? moveDrawingLabels(plan, element.id, unwrapLongitude(location.longitude, pin.longitude) - pin.longitude, location.latitude - pin.latitude) : plan
  return commandResult(document, { ...document, plan: { ...moved, pins: pin ? plan.pins.map(item => item === pin ? nextPin : item) : [...plan.pins, nextPin] } })
}

export function removePlanPin(document: AngieDocument, elementId: string) {
  const plan = document.plan
  const pins = plan?.pins.filter(pin => pin.elementId.toLowerCase() !== elementId.toLowerCase())
  return commandResult(document, plan && pins && pins.length !== plan.pins.length ? { ...document, plan: { ...removeDrawingReferences(plan, new Set([elementId])), pins } } : document)
}

export function togglePlanPin(document: AngieDocument, elementId: string) {
  const pin = document.plan?.pins.find(pin => pin.elementId.toLowerCase() === elementId.toLowerCase())
  return commandResult(document, pin ? { ...document, plan: { ...document.plan!, pins: document.plan!.pins.map(item => item === pin ? { ...pin, visible: !pin.visible } : item) } } : document)
}

export function addPlanStroke(document: AngieDocument, stroke: PlanStroke) {
  if (stroke.points.length > INPUT_BUDGETS.strokePoints) throw new InputBudgetError(budgetIssue(`plan.strokes[${document.plan?.strokes.length ?? 0}].points`, INPUT_BUDGETS.strokePoints, 'puntos'))
  if (!/^#[0-9A-F]{6}$/.test(stroke.color) || !Number.isFinite(stroke.width) || stroke.width < 1 || stroke.width > DRAWING_WIDTH_MAX || stroke.points.length < 2) {
    throw new Error('El trazo no tiene un color, grosor o número de puntos válido.')
  }
  let next: PlanStroke
  if (stroke.anchor) {
    if (!stroke.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) throw new Error('El trazo no tiene puntos válidos.')
    next = { ...stroke, anchor: position(stroke.anchor), points: stroke.points.map(p => ({ x: p.x, y: p.y })) }
  } else next = { ...stroke, points: stroke.points.map(position) }
  const plan = document.plan ?? { pins: [], strokes: [] }
  return commandResult(document, { ...document, plan: { ...plan, strokes: [...plan.strokes, next] } })
}

/** Changes a pin on the Plano: its look stays on the pin (size, turn, flip, name size, place and anchor), the rest is the element's. */
export function updatePlanPin(document: AngieDocument, elementId: string, patch: ElementPatch) {
  const { look, element: shared } = splitPinPatch(patch)
  return applyDocumentCommands(document, [
    ...(Object.keys(look).length ? [(doc: AngieDocument) => {
      const element = doc.elements.find(item => item.id.toLowerCase() === elementId.toLowerCase())
      const pin = doc.plan?.pins.find(item => item.elementId.toLowerCase() === elementId.toLowerCase())
      if (!element || !pin) throw new Error('El recurso ya no existe.')
      const next = patchedLook(pin.look ?? pinLookOf(element), look)
      if (!Number.isFinite(next.size) || (next.rotation !== undefined && !(next.rotation >= 0 && next.rotation <= 360))) throw new Error('El aspecto del pin no es válido.')
      next.size = clampPinSize(next.unit, next.size, PIN_SIZE_BOUNDS[next.unit])
      return commandResult(doc, { ...doc, plan: { ...doc.plan!, pins: doc.plan!.pins.map(item => item === pin ? { ...pin, look: next } : item) } })
    }] : []),
    ...(Object.keys(shared).length ? [(doc: AngieDocument) => updateElement(doc, elementId, shared)] : []),
  ])
}

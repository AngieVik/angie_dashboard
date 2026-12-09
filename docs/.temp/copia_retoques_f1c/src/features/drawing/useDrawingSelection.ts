import type { KeyboardEvent } from 'react'
import { toast } from '@/components/ui/sonner'
import { applyDocumentCommands, type DocumentCommand } from '@/domain/document/documentCommand'
import { removeDrawingObjects } from '@/domain/document/drawingReferences'
import type { DrawingObjects, DrawingShape, Position } from '@/domain/document/types'
import type { DrawingTool } from './DrawingToolbar'
import { flipped, flippedShape, isFixed, mirror, offset, selectionCenter, setAnchored, translated, turn, turned, turnedShape, withUnit,
  type Placed, type Projection } from './shapeGeometry'
import type { useDrawingTools } from './useDrawingTools'
import { isLocked, reorder, withLock, type OrderMove } from './drawingOrder'
import { copyObjects, drawingClipboard, nextPaste, pasteObjects, setDrawingClipboard, type DrawingClip } from './drawingClipboard'

/** A pin shown on the surface: where it is (in the surface's coordinates) and whether its size is in screen px. */
export interface SelectionPin { id: string; at: Position; fixed: boolean }
type Stroke = { id: string; color?: string | null; width: number }
type Objects<S extends Stroke> = DrawingObjects & { strokes: S[] }

/** What Pizarra and Plano tell the shared selection about themselves. */
export interface DrawingSelectionSurface<S extends Stroke> {
  objects: Objects<S>
  tools: ReturnType<typeof useDrawingTools>
  mode: string
  /** Document command for a change of the surface's objects (unified points follow). */
  patch: (patch: Partial<Objects<S>>) => DocumentCommand
  apply: (command: DocumentCommand) => boolean
  blocked: () => boolean
  /** Screen ↔ surface coordinates; the Plano has none until its map is ready. */
  projection: () => Projection | null
  /** A stroke as the drawing geometry sees it, and back. */
  ink: (stroke: S) => Placed
  withInk: (stroke: S, ink: Placed) => S
  /** Strokes that take colour and width (the Pizarra's eraser strokes do not). */
  styled: (stroke: S) => boolean
  elementIds: Set<string>
  /** The app's selected element: a single selected pin. */
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** Anything else the surface deselects with the selection (the Pizarra's quick note). */
  clearOther?: () => void
  pins: SelectionPin[]
  pinOutlines: (projection: Projection) => { id: string; at: Position; points: Position[] }[]
  retirePin: (id: string) => DocumentCommand
  placePin: (id: string, at: Position) => DocumentCommand
  pinUnit: (id: string, fixed: boolean, projection: Projection) => DocumentCommand
  color: string; width: number; setColor: (color: string) => void; setWidth: (width: number) => void
  canReplay: (direction: 'undo' | 'redo') => boolean
  replay: (direction: 'undo' | 'redo') => void
  activate: (mode: DrawingTool) => void
  removeNotice: string
  /** Which surface this is, for the clipboard ('board' or 'plan'). */
  name: string
  /** A new stroke of this surface with this colour and width (its points come later). */
  blankStroke: (id: string, color: string, width: number) => S
  /** Centre of the visible part of the surface, on screen (where a paste from the other surface goes). */
  viewCenter: () => Position | null
}

/**
 * One selection for pins, figures and strokes, shared by Pizarra and Plano. A single pin is the app's selected element
 * (Edición shows it); several objects, pins among them, are the tools' selection.
 */
export function useDrawingSelection<S extends Stroke>(surface: DrawingSelectionSurface<S>) {
  const { objects, tools, mode, elementIds, pins } = surface
  const shownPins = new Set(pins.map(pin => pin.id))
  const selection = (tools.selection.length ? tools.selection : surface.selectedId && shownPins.has(surface.selectedId) ? [surface.selectedId] : [])
    .filter(id => !isLocked(objects.locked, id))
  const selectedPins = pins.filter(pin => selection.includes(pin.id))

  function deselect() { tools.select(null); surface.onSelect(null); surface.clearOther?.() }
  // Locked objects are never selected.
  function chooseMany(ids: string[]) {
    const unique = [...new Set(ids)].filter(id => !isLocked(objects.locked, id))
    surface.clearOther?.()
    if (unique.length === 1 && elementIds.has(unique[0]!)) { tools.select(null); surface.onSelect(unique[0]!); return }
    tools.selectMany(unique); surface.onSelect(null)
  }
  function choosePin(id: string, { additive = false, moved = false } = {}) {
    if (additive && !moved) { chooseMany(selection.includes(id) ? selection.filter(key => key !== id) : [...selection, id]); return }
    // Dragging a pin of a group keeps the group.
    if (moved && selection.includes(id) && selection.length > 1) return
    tools.select(null); surface.clearOther?.(); surface.onSelect(id)
  }
  // Supr removes the selected figures and strokes and retires the selected pins; the eraser button asks first. Esc deselects.
  function removeSelection() {
    if (surface.blocked()) return
    const drawn = new Set(selection.filter(id => !elementIds.has(id)))
    if (surface.apply(d => applyDocumentCommands(d, [surface.patch(removeDrawingObjects(objects, drawn)), ...selectedPins.map(pin => surface.retirePin(pin.id))]))) deselect()
  }
  function chooseTool(next: DrawingTool) {
    if (next !== 'eraser' || !selection.length) { surface.activate(next); return }
    const count = selection.length
    toast.warning(count === 1 ? '¿Eliminar el objeto seleccionado?' : `¿Eliminar ${count} objetos seleccionados?`, { id: surface.removeNotice, requiredAction: true,
      action: { label: 'Eliminar', onClick: removeSelection }, cancel: { label: 'Cancelar', onClick: () => { deselect(); surface.activate('eraser') } } })
  }
  // Ctrl+Z undoes and Ctrl+Y or Ctrl+Mayús+Z redoes, except while typing.
  function selectionKeys(event: KeyboardEvent) {
    if ((event.target as Element).closest('input,textarea,[contenteditable="true"]')) return
    const key = event.key.toLowerCase()
    const z = key === 'z' || event.code === 'KeyZ', y = key === 'y' || event.code === 'KeyY'
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (z || y)) {
      event.preventDefault()
      const direction = y || event.shiftKey ? 'redo' : 'undo'
      if (surface.canReplay(direction)) surface.replay(direction)
      return
    }
    const copyKey = (letter: string) => (event.ctrlKey || event.metaKey) && !event.altKey && (key === letter || event.code === 'Key' + letter.toUpperCase())
    if (copyKey('v')) { const clip = drawingClipboard(); if (clip) { event.preventDefault(); paste(clip, nextPaste()) } return }
    if (!selection.length) return
    if (copyKey('c')) { const clip = copy(); if (clip) { event.preventDefault(); setDrawingClipboard(clip) } return }
    if (copyKey('d')) { event.preventDefault(); const clip = copy(); if (clip) paste(clip, 1); return }
    // Arrows move the selection 1 px (10 px with Mayús).
    const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.key]
    if (arrow && !event.ctrlKey && !event.metaKey && !event.altKey && !event.defaultPrevented) {
      event.preventDefault(); const step = event.shiftKey ? 10 : 1
      moveSelection({ x: arrow[0] * step, y: arrow[1] * step }); return
    }
    if (event.key === 'Delete') { event.preventDefault(); removeSelection() }
    if (event.key === 'Escape') deselect()
  }
  // Copies the selected figures and strokes with their labels (pins stay: each element has one).
  function copy(): DrawingClip | null {
    const projection = surface.projection(), ids = new Set(selection)
    if (!projection) return null
    const strokes = objects.strokes.filter(s => ids.has(s.id) && surface.styled(s))
      .map(s => ({ id: s.id, ink: surface.ink(s), color: s.color ?? surface.color, width: s.width }))
    return copyObjects(surface.name, objects.shapes?.filter(s => ids.has(s.id)) ?? [], strokes, objects.labels ?? [], projection)
  }
  // Pastes beside the original on its own surface (10 px further each time) and in the middle of the view on the other one;
  // what is pasted ends up selected.
  function paste(clip: DrawingClip, count: number) {
    const projection = surface.projection(), view = surface.viewCenter()
    if (!projection || surface.blocked()) return
    const step = 10 * count, home = clip.surface === surface.name ? projection.screen(clip.centre) : view
    if (!home) return
    const at = clip.surface === surface.name ? { x: home.x + step, y: home.y + step } : { x: home.x + step - 10, y: home.y + step - 10 }
    const pasted = pasteObjects(clip, at, projection)
    const strokes = pasted.strokes.map(item => { const blank = surface.blankStroke(item.id, item.color, item.width); return surface.withInk(blank, { ...surface.ink(blank), ...item.ink }) })
    if (surface.apply(surface.patch({ shapes: [...objects.shapes ?? [], ...pasted.shapes], strokes: [...objects.strokes, ...strokes], labels: [...objects.labels ?? [], ...pasted.labels] })))
      chooseMany([...pasted.shapes.map(s => s.id), ...strokes.map(s => s.id)])
  }

  // The unit buttons show and convert the selected figures, strokes and pins (none pressed when they differ);
  // with nothing selected they show and change the user's choice.
  const chosen = mode === 'select' ? selection : (mode === 'polyline' || mode === 'circle' || mode === 'curve') && tools.selected ? [tools.selected] : []
  const chosenShapes = objects.shapes?.filter(s => chosen.includes(s.id)) ?? []
  const chosenStrokes = mode === 'select' ? objects.strokes.filter(s => chosen.includes(s.id) && surface.styled(s)) : []
  const chosenPins = mode === 'select' ? selectedPins : []
  const units = [...chosenShapes.map(isFixed), ...chosenStrokes.map(s => Boolean(surface.ink(s).anchor)), ...chosenPins.map(pin => pin.fixed)]
  const shownFixed = !units.length ? tools.fixed : units.every(Boolean) ? true : units.some(Boolean) ? null : false
  // Colour and width restyle the selected figures and strokes. They show the values of a single selected object;
  // with several, the toolbar keeps its own values.
  const chosenDrawn: (DrawingShape | S)[] = [...chosenShapes, ...chosenStrokes]
  const first = chosenDrawn.length === 1 ? chosenDrawn[0] : undefined
  const shownColor = first?.color ?? surface.color
  const shownWidth = first?.width ?? surface.width
  function restyle(patch: { color: string } | { width: number }) {
    if ('color' in patch) surface.setColor(patch.color); else surface.setWidth(patch.width)
    if (chosenDrawn.length && !surface.blocked()) surface.apply(surface.patch({ shapes: objects.shapes?.map(s => chosenShapes.includes(s) ? { ...s, ...patch } : s),
      strokes: objects.strokes.map(s => chosenStrokes.includes(s) ? { ...s, ...patch } : s) }))
  }
  function chooseUnit(fixed: boolean) {
    if (!units.length) { tools.setFixed(fixed); return }
    const projection = surface.projection()
    if (!projection || surface.blocked()) return
    // One undo step for the figures and the pins; each pin keeps the size it shows now.
    surface.apply(d => applyDocumentCommands(d, [
      ...(chosenShapes.length || chosenStrokes.length ? [surface.patch({
        shapes: objects.shapes?.map(s => chosenShapes.includes(s) ? withUnit(s, fixed, projection) : s),
        strokes: objects.strokes.map(s => chosenStrokes.includes(s) ? surface.withInk(s, setAnchored(surface.ink(s), fixed, projection)) : s) })] : []),
      ...chosenPins.map(pin => surface.pinUnit(pin.id, fixed, projection))]))
  }

  // Figures, strokes and their labels change in one step with the selected pins; each pin goes where its screen point
  // goes (the icon keeps its own turn), and labels stuck to a changed object follow it.
  function transformSelection(change: {
    shape: (s: DrawingShape, projection: Projection) => DrawingShape
    ink: <T extends Placed>(ink: T, projection: Projection) => T
    point: (p: Position) => Position
  }) {
    const projection = surface.projection()
    if (!projection || surface.blocked()) return
    const ids = new Set(selection.filter(id => !elementIds.has(id)))
    surface.apply(d => applyDocumentCommands(d, [surface.patch({
      shapes: objects.shapes?.map(s => ids.has(s.id) ? change.shape(s, projection) : s),
      strokes: objects.strokes.map(s => ids.has(s.id) ? surface.withInk(s, change.ink(surface.ink(s), projection)) : s),
      labels: objects.labels?.map(l => l.owner && ids.has(l.owner) ? { ...l, point: projection.world(change.point(projection.screen(l.point))) } : l),
    }), ...selectedPins.map(pin => surface.placePin(pin.id, projection.world(change.point(projection.screen(pin.at)))))]))
  }
  function moveSelection(delta: Position) {
    transformSelection({ shape: (s, projection) => translated(s, delta, projection), ink: (s, projection) => translated(s, delta, projection),
      point: p => offset(p, delta.x, delta.y) })
  }
  // Mirrors the selection across the x axis (upside down) or the y axis (sideways) of its box.
  function flipSelection(axis: 'x' | 'y', center: Position) {
    transformSelection({ shape: (s, projection) => flippedShape(s, center, axis, projection), ink: (s, projection) => flipped(s, center, axis, projection),
      point: p => mirror(p, center, axis) })
  }
  // Free rotation around a screen point; labels stuck to a turned object go round with it.
  function rotateSelection(center: Position, deg: number) {
    transformSelection({ shape: (s, projection) => turnedShape(s, center, deg, projection), ink: (s, projection) => turned(s, center, deg, projection),
      point: p => turn(p, center, deg) })
  }
  // Edición's flip buttons mirror the selection across the axes of its mark.
  function flipChosen(axis: 'x' | 'y') {
    const projection = surface.projection(), ids = new Set(selection)
    if (!projection) return
    const c = selectionCenter(objects.shapes?.filter(s => ids.has(s.id)) ?? [], objects.strokes.filter(s => ids.has(s.id)).map(surface.ink),
      surface.pinOutlines(projection).filter(pin => ids.has(pin.id)).map(pin => pin.points), projection)
    if (c) flipSelection(axis, c)
  }

  // Order of figures, strokes and labels in their lists (the last one on top); pins and notes have none.
  function arrange(ids: string[], move: OrderMove) {
    if (surface.blocked()) return
    const set = new Set(ids), shapes = objects.shapes && reorder(objects.shapes, set, move), strokes = reorder(objects.strokes, set, move),
      labels = objects.labels && reorder(objects.labels, set, move)
    if (shapes !== objects.shapes || strokes !== objects.strokes || labels !== objects.labels) surface.apply(surface.patch({ shapes, strokes, labels }))
  }
  // Locking takes the objects out of the selection; unlocking leaves them as they are.
  function lock(ids: string[], on: boolean) {
    if (surface.blocked() || !ids.length) return
    if (surface.apply(surface.patch({ locked: withLock(objects.locked, ids, on) })) && on) deselect()
  }

  return { selection, selectedPins, deselect, arrange, lock, chooseMany, choosePin, removeSelection, chooseTool, selectionKeys,
    shownFixed, shownColor, shownWidth, restyle, chooseUnit, moveSelection, flipSelection, rotateSelection, flipChosen }
}

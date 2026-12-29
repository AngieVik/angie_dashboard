import { useEffect, useRef, type KeyboardEvent } from 'react'
import { applyDocumentCommands, type DocumentCommand } from '@/domain/document/documentCommand'
import { removeDrawingObjects } from '@/domain/document/drawingReferences'
import type { DrawingObjects, DrawingShape, Position } from '@/domain/document/types'
import type { DrawingTool } from './DrawingToolbar'
import { flipped, flippedShape, isFixed, mirror, offset, selectionCenter, setAnchored, translated, turn, turned, turnedShape, withUnit,
  type Placed, type Projection } from './shapeGeometry'
import type { useDrawingTools } from './useDrawingTools'
import { isLocked, besideInList, besideInStack, reorder, restack, withLock, type OrderMove } from './drawingOrder'
import { combine, separate } from './shapeLinks'
import { anchorIndex, anchorsOf, type PointStore } from './penPoints'
import { withoutVertices } from './vertexErase'
import { flippedImage, imageOutline, movedImage, turnedImage } from './imageFrame'
import type { DrawingImage } from '@/domain/document/types'
import { groupVisible } from './shapeGeometry'
import { copyObjects, drawingClipboard, nextPaste, pasteObjects, setDrawingClipboard, type DrawingClip } from './drawingClipboard'
import { followFigure } from './labelTargets'

/** A pin shown on the surface: where it is (in the surface's coordinates) and whether its size is in screen px. */
export interface SelectionPin { id: string; at: Position; fixed: boolean }
/** How a pin's icon stands: mirrored left to right and then turned, in degrees clockwise. */
export interface PinTurn { rotation: number; flipX: boolean }
type Stroke = { id: string; color?: string | null; width: number; strokeOpacity?: number }
type Objects<S extends Stroke> = DrawingObjects & { strokes: S[] }

/** What Pizarra and Plano tell the shared selection about themselves. */
export interface DrawingSelectionSurface<S extends Stroke> {
  objects: Objects<S>
  tools: ReturnType<typeof useDrawingTools>
  mode: string
  /** Document command for a change of the surface's objects (unified points follow). */
  patch: (patch: Partial<Objects<S>>) => DocumentCommand
  /** `merge`: quick edits in a row with the same key are one undo step. */
  apply: (command: DocumentCommand, merge?: string) => boolean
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
  /** Plumín's chosen nodes. */
  pointStore: PointStore
  /** Anything else the surface deselects with the selection (the Pizarra's quick note). */
  clearOther?: () => void
  pins: SelectionPin[]
  /** Ids of the surface's quick notes (they are ordered among themselves, like the pins). */
  notes: () => string[]
  pinOutlines: (projection: Projection) => { id: string; at: Position; points: Position[] }[]
  retirePin: (id: string) => DocumentCommand
  placePin: (id: string, at: Position) => DocumentCommand
  /** Turn and mirror of a pin's icon. */
  pinLook: (id: string, change: (look: PinTurn) => PinTurn) => DocumentCommand
  pinUnit: (id: string, fixed: boolean, projection: Projection) => DocumentCommand
  color: string; width: number; opacity: number; setColor: (color: string) => void; setWidth: (width: number) => void; setOpacity: (opacity: number) => void
  canReplay: (direction: 'undo' | 'redo') => boolean
  replay: (direction: 'undo' | 'redo') => void
  activate: (mode: DrawingTool) => void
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
  // Selector: a member of a group (Agrupar, Ctrl+G) brings the whole group; taking one out takes the group out.
  const lastSelection = useRef<string[]>([]), selectionKey = selection.join()
  useEffect(() => {
    const before = lastSelection.current, now = selectionKey ? selectionKey.split(',') : []
    lastSelection.current = now
    const groups = (objects.groups ?? []).filter(g => g.visible !== false)
    if (mode !== 'select' || !groups.length) return
    const present = new Set([...(objects.shapes ?? []).map(s => s.id), ...objects.strokes.map(s => s.id), ...(objects.labels ?? []).map(l => l.id), ...pins.map(pin => pin.id), ...surface.notes()])
    let next = now
    for (const id of before.filter(key => !now.includes(key))) for (const g of groups) if (g.members.includes(id)) next = next.filter(key => !g.members.includes(key))
    for (const id of now.filter(key => !before.includes(key))) for (const g of groups) if (g.members.includes(id)) next = [...next, ...g.members.filter(key => present.has(key) && groupVisible(objects, key))]
    next = [...new Set(next)]
    if (next.length !== now.length || next.some(key => !now.includes(key))) { lastSelection.current = next; chooseMany(next) }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the selection changes
  }, [selectionKey, mode])
  // Supr, Eliminar and a click of the Goma on what is chosen take away what is marked (Angie, 24-12): of a figure with some nodes
  // chosen, only those; the other figures and strokes whole; the pins are retired. Esc deselects.
  function removeSelection() {
    if (surface.blocked()) return
    const kept = new Map<string, DrawingShape>()
    if (mode !== 'select') for (const shape of objects.shapes ?? []) {
      const gone = selection.includes(shape.id) ? surface.pointStore.get().filter(q => q.id === shape.id) : []
      const left = gone.length && gone.length < anchorsOf(shape).anchors.length ? withoutVertices(shape, gone.map(q => anchorIndex(shape, q.anchor))) : null
      if (left) kept.set(shape.id, left)
    }
    const drawn = new Set(selection.filter(id => !elementIds.has(id) && !kept.has(id))), rest = removeDrawingObjects(objects, drawn)
    if (surface.apply(d => applyDocumentCommands(d, [surface.patch({ ...rest, shapes: rest.shapes?.map(s => kept.get(s.id) ?? s) }), ...selectedPins.map(pin => surface.retirePin(pin.id))]))) { surface.pointStore.set([]); deselect() }
  }
  // Goma: what it takes from figures and strokes (`patch`) and the labels, images and pins (`ids`), in one undo step.
  function eraseObjects(patch: Partial<Objects<S>>, ids: string[]) {
    if (surface.blocked()) return false
    const rest = removeDrawingObjects({ ...objects, ...patch }, new Set(ids.filter(id => !elementIds.has(id))))
    return surface.apply(d => applyDocumentCommands(d, [surface.patch(rest as Partial<Objects<S>>), ...ids.filter(id => elementIds.has(id)).map(id => surface.retirePin(id))]))
  }
  // Every tool keeps the selection, the Goma too (Angie, 24-12, evening: choosing it no longer deletes anything).
  const chooseTool = surface.activate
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
    // S = Seleccionar/mover, A = Plumín.
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && (event.code === 'KeyS' || event.code === 'KeyA')) {
      event.preventDefault(); chooseTool(event.code === 'KeyS' ? 'select' : 'polyline')
      // Changing tool may take the focus away (to the page): it goes back to the drawing surface so the next key works too.
      const host = event.currentTarget as HTMLElement
      requestAnimationFrame(() => { if (!host.contains(document.activeElement)) host.querySelector<SVGElement>('svg[data-drawing-surface][tabindex]')?.focus({ preventScroll: true }) })
      return
    }
    if (copyKey('v')) { const clip = drawingClipboard(); if (clip) { event.preventDefault(); paste(clip, nextPaste()) } return }
    if (!selection.length) return
    if (copyKey('c')) { const clip = copy(); if (clip) { event.preventDefault(); setDrawingClipboard(clip) } return }
    if (copyKey('d')) { event.preventDefault(); const clip = copy(); if (clip) paste(clip, nextPaste()); return }
    // Ctrl+G groups the selection (a group of Grupos); Ctrl+Mayús+G ungroups the groups it touches.
    if (copyKey('g')) { event.preventDefault(); group(event.shiftKey); return }
    // Ctrl+K combines the selected figures into one compound path; Ctrl+Mayús+K takes it apart.
    if (copyKey('k')) { event.preventDefault(); combineSelection(event.shiftKey); return }
    // Arrows move the selection 1 px (10 px with Mayús).
    const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.key]
    if (arrow && !event.ctrlKey && !event.metaKey && !event.altKey && !event.defaultPrevented) {
      event.preventDefault(); const step = event.shiftKey ? 10 : 1
      moveSelection({ x: arrow[0] * step, y: arrow[1] * step }); return
    }
    if (event.key === 'Delete') { event.preventDefault(); removeSelection() }
    if (event.key === 'Escape') deselect()
  }
  function group(apart: boolean) {
    if (surface.blocked()) return
    const groups = objects.groups ?? [], ids = selection
    if (apart) { const kept = groups.filter(g => !g.members.some(id => ids.includes(id))); if (kept.length !== groups.length) surface.apply(surface.patch({ groups: kept } as Partial<Objects<S>>)); return }
    if (ids.length < 2) return
    let n = groups.length + 1
    while (groups.some(g => g.name === 'Grupo ' + n)) n++
    surface.apply(surface.patch({ groups: [...groups, { id: crypto.randomUUID(), name: 'Grupo ' + n, visible: true, members: [...ids] }] } as Partial<Objects<S>>))
  }
  function combineSelection(apart: boolean) {
    const shapes = objects.shapes ?? [], ids = new Set(selection), style = shapes.find(s => s.id === selection.find(id => shapes.some(item => item.id === id)))
    if (!style || surface.blocked()) return
    const next = apart ? separate(shapes, ids) : combine(shapes, ids, style)
    if (next !== shapes && next.some((s, i) => s !== shapes[i])) surface.apply(surface.patch({ shapes: next } as Partial<Objects<S>>))
  }
  // Copies the selected figures and strokes with their labels (pins stay: each element has one).
  function copy(): DrawingClip | null {
    const projection = surface.projection(), ids = new Set(selection)
    if (!projection) return null
    const strokes = objects.strokes.filter(s => ids.has(s.id) && surface.styled(s))
      .map(s => ({ id: s.id, ink: surface.ink(s), color: s.color ?? surface.color, width: s.width, strokeOpacity: s.strokeOpacity }))
    return copyObjects(surface.name, objects.shapes?.filter(s => ids.has(s.id)) ?? [], strokes, objects.labels ?? [], projection)
  }
  // Pastes (Ctrl+V) and duplicates (Ctrl+D) in the middle of the view, 10 px further each time so the copies are seen
  // (Angie, 14-12); what is pasted ends up selected.
  // `point` (menu «Pegar aquí»): centred on that screen point instead.
  function paste(clip: DrawingClip, count: number, point?: Position) {
    const projection = surface.projection(), view = surface.viewCenter()
    if (!projection || surface.blocked()) return
    const step = 10 * (count - 1), home = point ?? view
    if (!home) return
    const at = point ?? { x: home.x + step, y: home.y + step }
    const pasted = pasteObjects(clip, at, projection)
    const strokes = pasted.strokes.map(item => { const blank = { ...surface.blankStroke(item.id, item.color, item.width), ...(item.strokeOpacity !== undefined ? { strokeOpacity: item.strokeOpacity } : {}) }; return surface.withInk(blank, { ...surface.ink(blank), ...item.ink }) })
    if (surface.apply(surface.patch({ shapes: [...objects.shapes ?? [], ...pasted.shapes], strokes: [...objects.strokes, ...strokes], labels: [...objects.labels ?? [], ...pasted.labels] })))
      chooseMany([...pasted.shapes.map(s => s.id), ...strokes.map(s => s.id)])
  }
  // Context menu: Copiar, Duplicar and Pegar aquí do what Ctrl+C, Ctrl+D and Ctrl+V do.
  const clipboard = {
    copy() { const clip = copy(); if (clip) setDrawingClipboard(clip) },
    duplicate() { const clip = copy(); if (clip) paste(clip, nextPaste()) },
    paste(point: Position) { const clip = drawingClipboard(); if (clip) paste(clip, nextPaste(), point) },
    canPaste: () => drawingClipboard() !== null,
  }

  // The unit buttons show and convert the selected figures, strokes and pins (none pressed when they differ);
  // with nothing selected they show and change the user's choice.
  // With the Plumín and the shapes too, all that is marked, one or several (Angie, 28-12).
  const chosen = ['select', 'polyline', 'square', 'triangle', 'pentagon', 'hexagon', 'octagon', 'circle'].includes(mode) ? selection : []
  const chosenShapes = objects.shapes?.filter(s => chosen.includes(s.id)) ?? []
  const chosenStrokes = objects.strokes.filter(s => chosen.includes(s.id) && surface.styled(s))
  const chosenPins = mode === 'select' ? selectedPins : []
  const units = [...chosenShapes.map(isFixed), ...chosenStrokes.map(s => Boolean(surface.ink(s).anchor)), ...chosenPins.map(pin => pin.fixed)]
  const shownFixed = !units.length ? tools.fixed : units.every(Boolean) ? true : units.some(Boolean) ? null : false
  // Colour and width restyle the selected figures and strokes. They show the values of a single selected object;
  // with several, the toolbar keeps its own values.
  const chosenDrawn: (DrawingShape | S)[] = [...chosenShapes, ...chosenStrokes]
  const first = chosenDrawn.length === 1 ? chosenDrawn[0] : undefined
  const shownColor = first?.color ?? surface.color
  const shownWidth = first?.width ?? surface.width
  const shownOpacity = first ? first.strokeOpacity ?? 1 : surface.opacity
  function restyle(patch: { color: string } | { width: number } | { strokeOpacity: number }) {
    if ('color' in patch) surface.setColor(patch.color); else if ('width' in patch) surface.setWidth(patch.width); else surface.setOpacity(patch.strokeOpacity)
    if (chosenDrawn.length && !surface.blocked()) surface.apply(surface.patch({ shapes: objects.shapes?.map(s => chosenShapes.includes(s) ? { ...s, ...patch } : s),
      strokes: objects.strokes.map(s => chosenStrokes.includes(s) ? { ...s, ...patch } : s) }), 'width' in patch ? 'width:' + chosen.join() : undefined)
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
  // goes and, chosen on its own, its icon turns or flips too (`pin`; in a group icons keep their own turn), and labels stuck to a changed object follow it.
  function transformSelection(change: {
    shape: (s: DrawingShape, projection: Projection) => DrawingShape
    ink: <T extends Placed>(ink: T, projection: Projection) => T
    point: (p: Position) => Position
    pin?: (look: PinTurn) => PinTurn
    /** Images move, turn and flip with the rest (24-12). */
    image: (image: DrawingImage, projection: Projection) => DrawingImage
  }) {
    const projection = surface.projection()
    if (!projection || surface.blocked()) return
    const ids = new Set(selection.filter(id => !elementIds.has(id)))
    surface.apply(d => applyDocumentCommands(d, [surface.patch({
      shapes: objects.shapes?.map(s => ids.has(s.id) ? change.shape(s, projection) : s),
      strokes: objects.strokes.map(s => ids.has(s.id) ? surface.withInk(s, change.ink(surface.ink(s), projection)) : s),
      ...(objects.images?.some(image => ids.has(image.id)) ? { images: objects.images.map(image => ids.has(image.id) ? change.image(image, projection) : image) } : {}),
      labels: objects.labels?.map(l => {
        if (!l.owner || !ids.has(l.owner)) return l
        const owner = objects.shapes?.find(s => s.id === l.owner)
        return { ...l, point: projection.world(change.point(projection.screen(l.point))), ...(owner ? followFigure(l, owner, change.shape(owner, projection), change.point, projection) : {}) }
      }),
    }), ...selectedPins.map(pin => surface.placePin(pin.id, projection.world(change.point(projection.screen(pin.at))))),
      ...(change.pin && selection.length === 1 && selectedPins[0] ? [surface.pinLook(selectedPins[0].id, change.pin)] : [])]))
  }
  function moveSelection(delta: Position) {
    transformSelection({ shape: (s, projection) => translated(s, delta, projection), ink: (s, projection) => translated(s, delta, projection),
      point: p => offset(p, delta.x, delta.y), image: (image, projection) => movedImage(image, delta, projection) })
  }
  // Mirrors the selection across the x axis (upside down) or the y axis (sideways) of its box.
  function flipSelection(axis: 'x' | 'y', center: Position) {
    transformSelection({ shape: (s, projection) => flippedShape(s, center, axis, projection), ink: (s, projection) => flipped(s, center, axis, projection),
      point: p => mirror(p, center, axis), pin: look => ({ flipX: !look.flipX, rotation: (axis === 'x' ? 180 : 0) - look.rotation }),
      image: (image, projection) => flippedImage(image, center, axis, projection) })
  }
  // Free rotation around a screen point; labels stuck to a turned object go round with it.
  function rotateSelection(center: Position, deg: number) {
    transformSelection({ shape: (s, projection) => turnedShape(s, center, deg, projection), ink: (s, projection) => turned(s, center, deg, projection),
      point: p => turn(p, center, deg), pin: look => ({ ...look, rotation: look.rotation + deg }),
      image: (image, projection) => turnedImage(image, center, deg, projection) })
  }
  // Edición's flip buttons mirror the selection across the axes of its mark.
  function flipChosen(axis: 'x' | 'y') {
    const projection = surface.projection(), ids = new Set(selection)
    if (!projection) return
    const c = selectionCenter(objects.shapes?.filter(s => ids.has(s.id)) ?? [], objects.strokes.filter(s => ids.has(s.id)).map(surface.ink),
      [...surface.pinOutlines(projection).filter(pin => ids.has(pin.id)).map(pin => pin.points),
        ...(objects.images ?? []).filter(image => ids.has(image.id)).map(image => imageOutline(image, projection))], projection)
    if (c) flipSelection(axis, c)
  }
  // Edición's 90° turns (Orientación): the selection turns round the centre of its mark; negative = to the left.
  function turnChosen(deg: number) {
    const projection = surface.projection(), ids = new Set(selection)
    if (!projection) return
    const c = selectionCenter(objects.shapes?.filter(s => ids.has(s.id)) ?? [], objects.strokes.filter(s => ids.has(s.id)).map(surface.ink),
      [...surface.pinOutlines(projection).filter(pin => ids.has(pin.id)).map(pin => pin.points),
        ...(objects.images ?? []).filter(image => ids.has(image.id)).map(image => imageOutline(image, projection))], projection)
    if (c) rotateSelection(c, deg)
  }

  // Order of figures, strokes and labels in their lists (the last one on top); pins among pins and notes among notes in `stack`.
  function arrange(ids: string[], move: OrderMove) {
    if (surface.blocked()) return
    const set = new Set(ids), shapes = objects.shapes && reorder(objects.shapes, set, move), strokes = reorder(objects.strokes, set, move),
      labels = objects.labels && reorder(objects.labels, set, move), images = objects.images && reorder(objects.images, set, move),
      stack = restack(objects.stack, [surface.pins.map(pin => pin.id), surface.notes()], set, move)
    if (shapes !== objects.shapes || strokes !== objects.strokes || labels !== objects.labels || images !== objects.images || stack)
      surface.apply(surface.patch({ shapes, strokes, labels, ...(images !== objects.images ? { images } : {}), ...(stack ? { stack } : {}) }))
  }
  // Grupos: a card dragged just over or under another one of its kind (figures, strokes, labels, pins or notes; each kind is
  // drawn in its own layer). `test` only says whether it can go there.
  function arrangeBeside(id: string, target: string, over: boolean, test = false) {
    if (surface.blocked() || id === target) return false
    const shapes = objects.shapes && besideInList(objects.shapes, id, target, over), strokes = besideInList(objects.strokes, id, target, over),
      labels = objects.labels && besideInList(objects.labels, id, target, over), images = objects.images && besideInList(objects.images, id, target, over),
      stack = besideInStack(objects.stack, [surface.pins.map(pin => pin.id), surface.notes()], id, target, over)
    if (!shapes && !strokes && !labels && !images && !stack) return false
    return test || surface.apply(surface.patch({ ...(shapes ? { shapes } : {}), ...(strokes ? { strokes } : {}), ...(labels ? { labels } : {}), ...(images ? { images } : {}), ...(stack ? { stack } : {}) } as Partial<Objects<S>>))
  }
  // Locking leaves the objects in Edición (to unlock them from the same button); on the canvas they take no pointer and the
  // canvas keys (Supr, arrows…) leave them alone, since `selection` never holds locked objects.
  function lock(ids: string[], on: boolean) {
    if (surface.blocked() || !ids.length) return
    surface.apply(surface.patch({ locked: withLock(objects.locked, ids, on) }))
  }

  return { selection, selectedPins, deselect, arrange, arrangeBeside, lock, clipboard, chooseMany, choosePin, removeSelection, eraseObjects, chooseTool, selectionKeys,
    shownFixed, shownColor, shownWidth, shownOpacity, restyle, chooseUnit, moveSelection, flipSelection, rotateSelection, flipChosen, turnChosen }
}

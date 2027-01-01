import type { AngieDocument, DocumentElement, MapDocument } from '@/domain/document/types'
import { commandResult, EditError, type DocumentCommand } from '@/domain/document/documentCommand'
import type { DocumentStore } from '../document/documentStore'
import { setGpxRetention } from '../../storage/gpxResources'
import { setImageRetention } from '../../storage/imageResources'

/** 'map': the Mapa module (24-12). The Plano records its map changes (GPX, markers) in its own history, under `map`. */
type Module = 'board' | 'plan' | 'map'
type Change = { key: string; before: unknown; after: unknown }
interface Entry { fields: Change[]; elements: { id: string; fields: Change[] }[]; map: Change[]; merge?: { key: string; at: number } }
interface History { undo: Entry[]; redo: Entry[] }
const capacity = 100
/** Edits with the same `merge` key this close (ms) are one step: a slider that restyles while it moves. */
const MERGE_MS = 800
const sessions = new WeakMap<DocumentStore, { generation: number; board: History; plan: History; map: History }>()

const stores = new Set<DocumentStore>()
/** Steps that can still be undone or redone in the open UIBoard. */
function* entries(...modules: Module[]) {
  for (const store of stores) {
    const session = sessions.get(store)
    if (!session || session.generation !== store.getSnapshot().documentGeneration) continue
    for (const module of modules) { yield* session[module].undo; yield* session[module].redo }
  }
}
/** What a field had before and after each change, lists one item at a time. */
function values(changes: Change[], key: string): unknown[] {
  return changes.flatMap(change => change.key === key ? [change.before, change.after].flat() : [])
}
// GPX that an undo or redo can bring back keep their original in memory (until the history forgets them or the UIBoard changes).
setGpxRetention(function* () {
  for (const entry of entries('map', 'plan')) for (const item of values(entry.map, 'gpx') as { fingerprint?: unknown }[]) {
    if (typeof item?.fingerprint === 'string') yield item.fingerprint
  }
})
// The same for the images of Pizarra and Plano.
setImageRetention(function* () {
  for (const entry of entries('board', 'plan')) {
    for (const item of values(entry.fields, 'images') as { source?: { resourceId?: unknown } }[]) if (typeof item?.source?.resourceId === 'string') yield item.source.resourceId
    for (const item of values(entry.fields, 'backgroundImage') as { resourceId?: unknown }[]) if (typeof item?.resourceId === 'string') yield item.resourceId
  }
})

export function drawingHistory(store: DocumentStore, module: Module) {
  stores.add(store)
  const generation = store.getSnapshot().documentGeneration
  let session = sessions.get(store)
  if (session?.generation !== generation) {
    session = { generation, board: { undo: [], redo: [] }, plan: { undo: [], redo: [] }, map: { undo: [], redo: [] } }
    sessions.set(store, session)
  }
  return session[module]
}

export function resetDrawingHistory(store: DocumentStore, module: Module) {
  const history = drawingHistory(store, module)
  history.undo.length = 0
  history.redo.length = 0
}

const emptyPlan = { pins: [], strokes: [] }
const emptyMap: MapDocument = { markers: [], gpx: [] }
function fields(before: object, after: object): Change[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(key => {
    const a: unknown = Reflect.get(before, key), b: unknown = Reflect.get(after, key)
    return a === b ? [] : [{ key, before: a, after: b }]
  })
}

export function recordDrawingEdit(store: DocumentStore, module: Module, command: DocumentCommand, merge?: string) {
  const before = store.getSnapshot().document
  const accepted = store.applyDocumentCommand(command)
  if (!accepted) return false
  const after = store.getSnapshot().document
  if (before === after) return true
  const entry: Entry = { fields: module === 'map' ? [] : fields(before[module] ?? emptyPlan, after[module] ?? emptyPlan), elements: [],
    map: before.map === after.map ? [] : fields(before.map ?? emptyMap, after.map ?? emptyMap) }
  if (before.elements !== after.elements) {
    const originals = new Map(before.elements.map(item => [item.id, item]))
    for (const item of after.elements) {
      const old = originals.get(item.id)
      if (old && old !== item) entry.elements.push({ id: item.id, fields: fields(old, item) })
    }
  }
  if (entry.fields.length || entry.elements.length || entry.map.length) {
    const history = drawingHistory(store, module), last = history.undo.at(-1), now = performance.now()
    if (merge) entry.merge = { key: merge, at: now }
    if (merge && last?.merge?.key === merge && now - last.merge.at <= MERGE_MS && !entry.elements.length && !last.elements.length && !entry.map.length && !last.map.length
      && entry.fields.every(change => last.fields.some(old => old.key === change.key && old.after === change.before))) {
      last.fields = last.fields.map(old => { const change = entry.fields.find(item => item.key === old.key); return change ? { ...old, after: change.after } : old })
      last.merge = entry.merge
    } else history.undo.push(entry)
    if (history.undo.length > capacity) history.undo.shift()
    history.redo.length = 0
  }
  return true
}

function restore<T extends object>(source: T, changes: Change[], undo: boolean): T {
  if (!changes.length) return source
  const result = { ...source }
  for (const change of changes) {
    if (Reflect.get(source, change.key) !== (undo ? change.after : change.before)) {
      throw new EditError('El contenido se ha modificado desde otra herramienta.', true)
    }
    const value = undo ? change.before : change.after
    if (value === undefined) Reflect.deleteProperty(result, change.key)
    else Reflect.set(result, change.key, value)
  }
  return result
}

export function replayDrawingEdit(store: DocumentStore, module: Module, direction: keyof History) {
  const history = drawingHistory(store, module)
  const undo = direction === 'undo', entry = history[direction].at(-1)
  if (!entry) return false
  const accepted = store.applyDocumentCommand(document => {
    let elements = document.elements
    if (entry.elements.length) {
      const changes = new Map(entry.elements.map(change => [change.id, change.fields]))
      if (!entry.elements.every(change => elements.some(item => item.id === change.id))) throw new EditError('El elemento ya no existe.', true)
      elements = elements.map(item => restore<DocumentElement>(item, changes.get(item.id) ?? [], undo))
    }
    const next: AngieDocument = { ...document, elements }
    if (entry.map.length) next.map = restore(document.map ?? emptyMap, entry.map, undo)
    if (module === 'board') next.board = restore(document.board, entry.fields, undo)
    else if (module === 'plan') {
      next.plan = restore(document.plan ?? emptyPlan, entry.fields, undo)
      if (next.plan.pins.some(pin => !elements.some(element => element.id === pin.elementId))) throw new EditError('El elemento ya no existe.', true)
    }
    return commandResult(document, next)
  })
  if (accepted) { history[direction].pop(); history[undo ? 'redo' : 'undo'].push(entry) }
  return accepted
}


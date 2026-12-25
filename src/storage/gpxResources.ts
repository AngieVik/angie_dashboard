import { INPUT_BUDGETS } from '../domain/input/inputBudgets'

interface GpxResource { fingerprint: string; blob: Blob }
// Originals of the session; the dashboard folder keeps them on disk (tracks/, 17-12).
const originals = new Map<string, GpxResource>()

export function retainGpx(resource: GpxResource) {
  if (originals.has(resource.fingerprint)) return
  if (originals.size >= INPUT_BUDGETS.gpxFiles || [...originals.values()].reduce((sum, item) => sum + item.blob.size, 0) + resource.blob.size > INPUT_BUDGETS.totalGpxBytes) {
    throw new Error('Se ha alcanzado el límite de GPX de esta sesión. Retira un recorrido antes de importar más.')
  }
  originals.set(resource.fingerprint, resource)
}

export function releaseGpxOriginals(fingerprints: Iterable<string>) {
  for (const fingerprint of fingerprints) originals.delete(fingerprint)
}

// Deshacer en el Mapa (24-12): a GPX taken out of the document stays in memory while an undo or redo can bring it back.
let retained: () => Iterable<string> = () => []
export function setGpxRetention(fingerprints: () => Iterable<string>) { retained = fingerprints }
const waiting = new Set<string>()
/**
 * Originals taken out of the document: released once neither the document (`live`, read later) nor the undo history needs
 * them. Checked after the current task, when the edit that removed them is already in the history; those still needed are
 * checked again at the next removal.
 */
export function releaseRemovedGpx(removed: Iterable<string>, live: () => ReadonlySet<string>) {
  for (const fingerprint of removed) waiting.add(fingerprint)
  if (!waiting.size) return
  queueMicrotask(() => {
    const kept = new Set([...live(), ...retained()])
    for (const fingerprint of [...waiting]) if (!kept.has(fingerprint)) { originals.delete(fingerprint); waiting.delete(fingerprint) }
  })
}

export function gpxResource(fingerprint: string) {
  const resource = originals.get(fingerprint)
  return resource ? { fingerprint: resource.fingerprint, blob: resource.blob } : undefined
}

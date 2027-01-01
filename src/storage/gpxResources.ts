import { INPUT_BUDGETS } from '../domain/input/inputBudgets'
import { createRetention } from './originalRetention'

interface GpxResource { fingerprint: string; blob: Blob }
// Originals of the session; the dashboard folder keeps them on disk (tracks/, 17-12).
const originals = new Map<string, GpxResource>()

let copied: (fingerprint: string) => boolean = () => false
/** Which originals can be read again from the dashboard folder. */
export function setGpxCopied(next: typeof copied) { copied = next }
/**
 * Every saved edition of a track leaves its previous version to the undo history. They have their own room, apart from the
 * tracks of the document: over it, the oldest ones already copied in the folder leave the memory (undoing reads them from
 * there). Those without a copy always stay: there is nowhere else to take them from.
 */
function trimHistory(history: Set<string>) {
  let bytes = [...history].reduce((sum, fingerprint) => sum + (originals.get(fingerprint)?.blob.size ?? 0), 0)
  for (const fingerprint of [...history]) {
    if (bytes <= INPUT_BUDGETS.totalGpxBytes) return
    if (!copied(fingerprint)) continue
    bytes -= originals.get(fingerprint)?.blob.size ?? 0
    originals.delete(fingerprint); history.delete(fingerprint)
  }
}
const retention = createRetention(fingerprint => { originals.delete(fingerprint) }, trimHistory)
// Deshacer en el Mapa (24-12): a GPX taken out of the document stays while an undo or redo can bring it back.
export const setGpxRetention = retention.setHistory
export const releaseRemovedGpx = retention.removed

// A replacement (or the two halves of a cut) is read while the version it replaces is still in the document.
const SPARE = 2
export function retainGpx(resource: GpxResource) {
  retention.waiting.delete(resource.fingerprint)
  if (originals.has(resource.fingerprint)) return
  const active = [...originals.values()].filter(item => !retention.waiting.has(item.fingerprint))
  if (active.length >= INPUT_BUDGETS.gpxFiles + SPARE
    || active.reduce((sum, item) => sum + item.blob.size, 0) + resource.blob.size > INPUT_BUDGETS.totalGpxBytes + SPARE * INPUT_BUDGETS.gpxBytes) {
    throw new Error('Se ha alcanzado el límite de GPX de esta sesión. Retira un recorrido antes de importar más.')
  }
  originals.set(resource.fingerprint, resource)
}

export function releaseGpxOriginals(fingerprints: Iterable<string>) {
  for (const fingerprint of fingerprints) originals.delete(fingerprint)
}

export function gpxResource(fingerprint: string) {
  const resource = originals.get(fingerprint)
  return resource ? { fingerprint: resource.fingerprint, blob: resource.blob } : undefined
}

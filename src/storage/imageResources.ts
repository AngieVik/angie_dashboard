import { checkFileBytes } from '../domain/input/inputBudgets'
import { createRetention } from './originalRetention'

// Originals are immutable and shared outside document revisions. Nothing here re-encodes pixels.
const originals = new Map<string, Blob>()
const retention = createRetention(id => { originals.delete(id) })
/** Images that an undo or redo can bring back keep their original. */
export const setImageRetention = retention.setHistory
/** Images taken out of the document, or registered and not used in the end. */
export const releaseRemovedImages = retention.removed
const fingerprints = new WeakMap<Blob, Promise<string>>()

async function fingerprint(blob: Blob) {
  checkFileBytes(blob.size, 'image')
  const bytes = await blob.arrayBuffer()
  const signature = new Uint8Array(bytes, 0, Math.min(8, bytes.byteLength))
  const valid = blob.type === 'image/png'
    ? [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => signature[index] === byte)
    : blob.type === 'image/jpeg' && signature[0] === 255 && signature[1] === 216 && signature[2] === 255
  if (!valid) throw new Error('El original debe ser una imagen PNG o JPEG válida.')
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return 'sha256:' + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function registerImage(blob: Blob): Promise<string> {
  let pending = fingerprints.get(blob)
  if (!pending) { pending = fingerprint(blob); fingerprints.set(blob, pending) }
  const id = await pending
  retention.waiting.delete(id)
  if (!originals.has(id)) originals.set(id, blob)
  return id
}

/** El original en memoria, si está (para guardarlo en la carpeta del dashboard). */
export function imageBlob(id: string): Blob | undefined { return originals.get(id) }

/** Quién trae un original que no está en memoria (la carpeta del dashboard abierto). */
let loader: ((id: string) => Promise<Blob | null>) | null = null
export function setImageLoader(next: typeof loader) { loader = next }
const loading = new Map<string, Promise<Blob | null>>()
/** El original de una imagen: de memoria o, si no, de la carpeta. `null` si no está disponible o no coincide su huella. */
export function loadImageBlob(id: string): Promise<Blob | null> {
  const known = originals.get(id)
  if (known) return Promise.resolve(known)
  let pending = loading.get(id)
  if (!pending) {
    pending = (async () => {
      try {
        const blob = await loader?.(id)
        if (!blob || await registerImage(blob) !== id) return null
        return originals.get(id) ?? null
      } catch { return null } finally { loading.delete(id) }
    })()
    loading.set(id, pending)
  }
  return pending
}

export function releaseImages() { originals.clear(); retention.waiting.clear() }

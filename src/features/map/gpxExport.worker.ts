import { parseGpxDocument } from './gpxDocument'
import { writeGpxDocument } from './gpxWriter'
import { routeDocument } from './gpxPlan'

// Rewrites one GPX off the main thread (parsing 150.000 points takes about half a second).
self.onmessage = async (event: MessageEvent<{ file: Blob; mode: 'sinHoras' | 'ruta' }>) => {
  try {
    const text = new TextDecoder().decode(await event.data.file.arrayBuffer())
    const document = parseGpxDocument(text)
    self.postMessage({ ok: true, text: event.data.mode === 'ruta' ? writeGpxDocument(routeDocument(document)) : writeGpxDocument(document, { times: false }) })
  } catch (error) {
    self.postMessage({ ok: false, message: error instanceof Error && ['Error', 'InputBudgetError'].includes(error.name) ? error.message : '' })
  }
}

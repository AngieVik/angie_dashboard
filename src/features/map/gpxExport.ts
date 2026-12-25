/**
 * Exportar GPX (paso 2, 17-12). «Original sin cambios» guarda el archivo importado byte a byte; «GPX 1.1 sin horas» lo
 * reescribe con `gpxWriter.ts` quitando la hora de cada punto (rutas planificadas con horas inventadas, p. ej. Wikiloc).
 * «Ruta (rte)» (paso 5d) escribe solo los puntos de control de un track creado en la app.
 */
export type GpxExportMode = 'original' | 'sinHoras' | 'ruta'
export interface GpxSaveTarget { name: string; createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }> }
type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<GpxSaveTarget>

export function gpxExportName(name: string, mode: GpxExportMode) {
  const base = name.replace(/\.gpx$/i, '')
  return base + ({ original: '', sinHoras: '_sin_horas', ruta: '_ruta' } as const)[mode] + '.gpx'
}

/** Asks where to save. Must run straight from the click, before any await. Null: cancelled. Undefined: no picker (download). */
export async function chooseGpxTarget(suggestedName: string): Promise<GpxSaveTarget | null | undefined> {
  const picker = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker
  if (!picker) return undefined
  try {
    return await picker({ suggestedName, types: [{ description: 'Recorrido GPX', accept: { 'application/gpx+xml': ['.gpx'] } }] })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null
    throw error
  }
}

function rewrite(file: Blob, mode: 'sinHoras' | 'ruta') {
  return new Promise<string>((resolve, reject) => {
    const worker = new Worker(new URL('./gpxExport.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<{ ok: true; text: string } | { ok: false; message: string }>) => {
      worker.terminate()
      if (event.data.ok) resolve(event.data.text); else reject(new Error(event.data.message))
    }
    worker.onerror = event => { event.preventDefault(); worker.terminate(); reject(new Error('No se pudo exportar el GPX en segundo plano.')) }
    worker.postMessage({ file, mode })
  })
}

export async function exportGpx(file: Blob, mode: GpxExportMode, name: string, target: GpxSaveTarget | undefined) {
  const blob = mode === 'original' ? file : new Blob([await rewrite(file, mode)], { type: 'application/gpx+xml' })
  if (target) {
    const writable = await target.createWritable()
    await writable.write(blob); await writable.close()
    return target.name
  }
  const url = URL.createObjectURL(blob), anchor = document.createElement('a')
  anchor.href = url; anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return name
}

import { useEffect, useId } from 'react'

/** Work that lives only in memory and a page reload would lose; the document store reports its own. */
export type UnsavedWork = 'track' | 'event' | 'log' | 'element' | 'unit' | 'settings'
export const UNSAVED_WORK_LABELS: Record<UnsavedWork, string> = {
  track: 'los cambios del track en edición',
  event: 'el evento del Calendario a medio escribir',
  log: 'el texto del Registro a medio escribir',
  element: 'los cambios del elemento en edición',
  unit: 'los cambios de la dotación en edición',
  settings: 'los cambios sin guardar de Configuración',
}
const open = new Map<string, { work: UnsavedWork; module?: string }>()

/** While `pending`, reloading, changing UIBoard and closing its window (`module`) ask first: this work would be lost. */
export function useUnsavedWork(work: UnsavedWork, pending: boolean, module?: string) {
  const id = useId()
  useEffect(() => {
    if (!pending) return
    open.set(id, { work, module })
    return () => { open.delete(id) }
  }, [id, work, pending, module])
}
/** What is half done in the app, or only in the windows given. */
export function unsavedWork(modules?: readonly string[]): UnsavedWork[] {
  return [...new Set([...open.values()].filter(item => !modules || (item.module !== undefined && modules.includes(item.module))).map(item => item.work))]
}
export function listUnsavedWork(works: readonly UnsavedWork[]) { return new Intl.ListFormat('es').format(works.map(work => UNSAVED_WORK_LABELS[work])) }

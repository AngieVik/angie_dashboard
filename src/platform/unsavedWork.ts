import { useEffect, useId } from 'react'

/** Work that lives only in memory and a page reload would lose; the document store reports its own. */
export type UnsavedWork = 'track' | 'settings'
const open = new Map<string, UnsavedWork>()

/** While `pending`, updating the app warns that this work would be lost. */
export function useUnsavedWork(work: UnsavedWork, pending: boolean) {
  const id = useId()
  useEffect(() => {
    if (!pending) return
    open.set(id, work)
    return () => { open.delete(id) }
  }, [id, work, pending])
}
export function unsavedWork(): UnsavedWork[] { return [...new Set(open.values())] }

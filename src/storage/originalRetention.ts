/**
 * Originals that leave the document are kept while an undo or redo can bring them back, and then released. Checked after
 * the current task, when the edit that removed them is already in the history; those still needed are checked again at the
 * next change of the document.
 */
export function createRetention(release: (id: string) => void, trim?: (kept: Set<string>) => void) {
  let history: () => Iterable<string> = () => [], inUse: () => ReadonlySet<string> = () => new Set()
  const waiting = new Set<string>()
  return {
    /** Out of the document: only the history holds them, the one removed first at the front. */
    waiting,
    setHistory(next: typeof history) { history = next },
    /** `live`: what the document uses, read at the time of the check. */
    removed(ids: Iterable<string>, live = inUse) {
      inUse = live
      for (const id of ids) waiting.add(id)
      if (!waiting.size) return
      queueMicrotask(() => {
        const used = live(), undoable = new Set(history())
        for (const id of [...waiting]) {
          if (used.has(id)) waiting.delete(id)
          else if (!undoable.has(id)) { waiting.delete(id); release(id) }
        }
        trim?.(waiting)
      })
    },
  }
}

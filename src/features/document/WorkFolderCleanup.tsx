import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { notify } from '@/components/ui/sonner'
import { getWorkFolderStore } from '@/storage/workFolderStore'
import type { WorkFolderStore } from '@/storage/workFolderStore'
import { listDashboards } from '../../platform/files/workFolder'
import type { DashboardEntry } from '../../platform/files/workFolder'
import { emptyTrash, listTrash, moveDashboardToTrash, restoreFromTrash } from '../../platform/files/workFolderCleanup'
import type { TrashEntry } from '../../platform/files/workFolderCleanup'
import { removeUnusedResources } from '../../platform/files/dashboardResources'
import { appReason } from '../notices/notificaciones'
import type { NotificacionId } from '../notices/notificaciones'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'
import { confirmedOthers, getDashboardSessions } from './dashboardLock'
import { getDocumentStore } from './documentStore'

const time = () => new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
const quoted = (text: string) => `«${text}»`
const dashboardLabel = (entry: DashboardEntry) => entry.title && entry.title !== entry.folder ? `${entry.title} (${entry.folder})` : entry.folder
const trashLabel = (entry: TrashEntry) => entry.deletedAt
  ? `${entry.name} (${entry.deletedAt.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })})` : entry.name
const amount = (count: number) => count === 1 ? '1 UIBoard' : `${count} UIBoard`

/**
 * Limpieza de la carpeta de trabajo (17-12): mover un dashboard a la papelera, restaurarlo y vaciar la papelera.
 * Mover y restaurar se pueden deshacer, así que no piden confirmación; vaciar sí (no se puede deshacer).
 * Controles siempre visibles: sin carpeta o sin elementos quedan deshabilitados.
 */
export function WorkFolderCleanup({ store = getWorkFolderStore() }: { store?: WorkFolderStore }) {
  const { status } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [found, setDashboards] = useState<DashboardEntry[]>([])
  const [bin, setTrash] = useState<TrashEntry[]>([])
  const [dashboard, setDashboard] = useState('')
  const [trashed, setTrashed] = useState('')
  const [busy, setBusy] = useState(false)
  const [emptyDialog, confirmEmpty] = useConfirmDialog()
  const [unusedDialog, confirmUnused] = useConfirmDialog()
  const root = status === 'ready' ? store.readyFolder() : null
  // Sin carpeta lista, las listas se muestran vacías (sin tocar el estado).
  const dashboards = root ? found : [], trash = root ? bin : []

  const refresh = useCallback(async () => {
    if (!root) return
    try {
      const [items, binned] = await Promise.all([listDashboards(root), listTrash(root)])
      setDashboards(items); setTrash(binned)
      setDashboard(current => items.some(item => item.folder === current) ? current : items[0]?.folder ?? '')
      setTrashed(current => binned.some(item => item.folder === current) ? current : binned[0]?.folder ?? '')
    } catch { notify('trashError', { detalle: 'No se pudo leer el contenido de la carpeta de trabajo.' }, { id: 'work-folder-cleanup' }) }
  }, [root])
  useEffect(() => { void Promise.resolve().then(refresh) }, [refresh])

  async function run(failure: NotificacionId, task: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try { await task() }
    catch (error) { notify('trashError', { detalle: appReason(error, failure) }, { id: 'work-folder-cleanup' }) }
    finally { await refresh(); setBusy(false) }
  }
  const moveToTrash = () => run('trashMoveFailed', async () => {
    const entry = dashboards.find(item => item.folder === dashboard)
    if (!root || !entry) return
    const sessions = getDashboardSessions()
    if (await sessions.holds(entry.file)) throw new Error(`Cierra el UIBoard ${quoted(dashboardLabel(entry))} antes de moverlo a la papelera.`)
    if (confirmedOthers(await sessions.inspect(entry.file)).length) throw new Error(`El UIBoard ${quoted(dashboardLabel(entry))} está abierto en otra sesión.`)
    await moveDashboardToTrash(root, entry.folder)
    notify('trashMoved', { nombre: quoted(dashboardLabel(entry)), hora: time() })
  })
  const restore = () => run('trashRestoreFailed', async () => {
    const entry = trash.find(item => item.folder === trashed)
    if (!root || !entry) return
    const target = await restoreFromTrash(root, entry.folder)
    notify('trashRestored', { nombre: quoted(entry.name), destino: quoted(target), hora: time() })
  })
  const empty = () => confirmEmpty('trashEmpty', () => {
    void run('trashEmptyFailed', async () => {
      if (!root) return
      const count = await emptyTrash(root)
      notify('trashEmptied', { cantidad: amount(count), hora: time() })
    })
  }, { cantidad: amount(trash.length) })

  const removeUnused = () => confirmUnused('resourcesUnused', () => {
    void run('resourcesRemoveFailed', async () => {
      if (!root) return
      const sessions = getDashboardSessions()
      const { removed, skipped } = await removeUnusedResources(root, { unsaved: await getDocumentStore().localData(),
        inUse: async file => await sessions.holds(file) || confirmedOthers(await sessions.inspect(file)).length > 0 })
      const cantidad = removed === 1 ? '1 archivo' : `${removed} archivos`
      if (skipped.length) notify('resourcesRemovedPartial', { cantidad, nombres: skipped.map(quoted).join(', '), hora: time() })
      else notify('resourcesRemoved', { cantidad, hora: time() })
    })
  })

  const disabled = busy || !root
  return <section className="permission-section" aria-labelledby="work-folder-cleanup-title" aria-busy={busy}>
    <div className="permission-heading"><h3 id="work-folder-cleanup-title">Limpieza</h3></div>
    <div className="permission-actions">
      <Select className="permission-field" aria-label="UIBoard" value={dashboard || '-'} disabled={disabled || !dashboards.length} onValueChange={setDashboard}
        options={dashboards.length ? dashboards.map(item => ({ value: item.folder, label: dashboardLabel(item) })) : [{ value: '-', label: 'Sin UIBoard' }]} />
      <Button disabled={disabled || !dashboard} onClick={() => { void moveToTrash() }}>Mover a la papelera</Button>
    </div>
    <div className="permission-actions">
      <Select className="permission-field" aria-label="Papelera" value={trashed || '-'} disabled={disabled || !trash.length} onValueChange={setTrashed}
        options={trash.length ? trash.map(item => ({ value: item.folder, label: trashLabel(item) })) : [{ value: '-', label: 'Papelera vacía' }]} />
      <Button disabled={disabled || !trashed} onClick={() => { void restore() }}>Restaurar</Button>
      <Button disabled={disabled || !trash.length} onClick={empty}>Vaciar papelera</Button>
    </div>
    <div className="permission-actions">
      <Button disabled={disabled} onClick={removeUnused}>Quitar archivos sin usar</Button>
    </div>
    {emptyDialog}
    {unusedDialog}
  </section>
}

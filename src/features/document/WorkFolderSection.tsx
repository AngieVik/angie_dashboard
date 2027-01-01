import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { notify } from '@/components/ui/sonner'
import { getWorkFolderStore } from '@/storage/workFolderStore'
import type { WorkFolderStore } from '@/storage/workFolderStore'
import { useConfirmDialog } from '../dialogs/useConfirmDialog'

/**
 * Carpeta de trabajo (formato de Angie, 17-12): campo de solo lectura con el nombre de la carpeta y dos botones,
 * Elegir carpeta («Dar permiso» si la recordada lo ha perdido) y Olvidar. Sin selector de tipo: se usa el tipo por defecto del entorno.
 * Los mensajes del almacén salen como notificación, no como texto en el panel. La lógica de la carpeta no cambia.
 */
export function WorkFolderSection({ store = getWorkFolderStore() }: { store?: WorkFolderStore }) {
  const { status, folder, busy, message } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [forgetDialog, confirmForget] = useConfirmDialog()
  // El mensaje que ya había al abrir no se repite.
  const shown = useRef(message)
  useEffect(() => { void store.check() }, [store])
  useEffect(() => {
    if (!message || message === shown.current) return
    shown.current = message
    notify(message.notice, { detalle: message.detalle ?? '' }, { id: 'work-folder' })
  }, [message])

  const unavailable = status === 'unsupported' || status === 'checking'
  // Con la carpeta recordada pero sin permiso, se vuelve a pedir el de esa carpeta.
  const choose = () => { void (status === 'permission' ? store.grant() : store.choose()) }
  return <section className="permission-section" aria-labelledby="work-folder-title" aria-busy={status === 'checking' || busy}>
    <div className="permission-heading"><h3 id="work-folder-title">Carpeta de trabajo</h3></div>
    {status === 'unsupported' && <p>Este navegador no permite carpetas. Se sigue guardando en archivo suelto.</p>}
    <div className="permission-actions">
      <Input readOnly className="permission-field" aria-label="Carpeta de trabajo" placeholder="Sin carpeta" value={folder?.name ?? ''} title={folder?.name} />
      <Button disabled={busy || unavailable} className="permission-choose" onClick={choose}>{status === 'permission' ? 'Dar permiso' : 'Elegir carpeta'}</Button>
      <Button disabled={busy || !folder} onClick={() => { if (folder) confirmForget('workFolderForget', () => { void store.forget() }, { carpeta: `«${folder.name}»` }) }}>Olvidar</Button>
    </div>
    {forgetDialog}
  </section>
}

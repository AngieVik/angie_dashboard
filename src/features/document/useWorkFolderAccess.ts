import { useEffect, useSyncExternalStore } from 'react'
import { notify, toast } from '@/components/ui/sonner'
import { getWorkFolderStore } from '@/storage/workFolderStore'

const NOTICE = 'work-folder-permission'

function useWorkFolderStatus() {
  const store = getWorkFolderStore()
  return useSyncExternalStore(store.subscribe, () => store.getSnapshot().status)
}
/** Si se puede leer la carpeta de trabajo: al pasar a sí, los módulos vuelven a pedir lo que les faltaba. */
export function useWorkFolderReady() { return useWorkFolderStatus() === 'ready' }

/**
 * Con un UIBoard abierto y la carpeta sin permiso (Chrome en Android no lo conserva, y en segundo plano lo retira),
 * un aviso fijo lo pide con un toque. Sin UIBoard no hace falta: Nuevo y Abrir ya lo piden.
 */
export function useWorkFolderPermissionNotice(active: boolean) {
  const store = getWorkFolderStore(), pending = useWorkFolderStatus() === 'permission' && active
  useEffect(() => {
    const visible = () => { if (document.visibilityState === 'visible') void store.refresh() }
    document.addEventListener('visibilitychange', visible)
    return () => { document.removeEventListener('visibilitychange', visible) }
  }, [store])
  useEffect(() => {
    if (!pending) return
    notify('workFolderPermission', {}, { id: NOTICE, requiredAction: true,
      action: { label: 'Dar permiso', onClick: event => { event.preventDefault(); void store.grant() } },
      cancel: { label: 'Ahora no', onClick: () => { /* Guardar y Abrir lo vuelven a pedir. */ } } })
    return () => { toast.dismiss(NOTICE) }
  }, [pending, store])
}

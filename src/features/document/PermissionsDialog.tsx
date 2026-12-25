import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { notify, toast } from '@/components/ui/sonner'
import { textoNotificacion } from '@/features/notices/notificaciones'
import { readPersistentStorage, requestPersistentStorage } from '../../platform/pwaPermissions'
import type { PermissionSnapshot, PermissionStatus } from '../../platform/pwaPermissions'
import './permissions.css'
import { readStorageCapacity } from '@/platform/storageCapacity'
import type { StorageCapacity } from '@/platform/storageCapacity'
import { StorageUsage } from './StorageUsage'
import { WorkFolderSection } from './WorkFolderSection'
import { WorkFolderCleanup } from './WorkFolderCleanup'

const labels: Record<PermissionStatus, string> = {
  granted: 'Autorizado', pending: 'No concedido', denied: 'No concedido', unavailable: 'No disponible', error: 'Error',
}

export function StoragePermissionsPanel() {
  const [storage, setStorage] = useState<PermissionSnapshot>({ status: 'pending' })
  const [capacity, setCapacity] = useState<StorageCapacity>()
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const dismissed = useRef(false)

  useEffect(() => {
    dismissed.current = false
    let active = true
    void readPersistentStorage().then(local => {
      if (active) { setStorage(local); setLoading(false) }
    })
    void readStorageCapacity().then(value => { if (active) setCapacity(value) })
    return () => { active = false; dismissed.current = true }
  }, [])

  async function requestStorage() {
    if (loading || busy) return
    setBusy(true)
    try {
      const next = await requestPersistentStorage()
      if (!dismissed.current) {
        setStorage(next)
        if (next.status === 'denied') notify('storagePermission', {}, { id: 'storage-permission' })
        else toast.dismiss('storage-permission')
      }
    } finally { if (!dismissed.current) setBusy(false) }
  }

  async function updateCapacity() {
    const next = await readStorageCapacity()
    if (dismissed.current) return
    setCapacity(next)
    if (next.estimateError || next.usage === undefined || next.quota === undefined) {
      notify('storageEstimateError', { detalle: next.estimateError ?? textoNotificacion('storageEstimateUnavailable') }, { id: 'storage-capacity' })
    } else notify('storageEstimated', {}, { id: 'storage-capacity' })
  }

  return <div className="permissions-list" aria-busy={loading || busy}>
    <WorkFolderSection />
    <WorkFolderCleanup />
    <section className="permission-section" aria-labelledby="storage-permission-title">
      <div className="permission-heading"><h3 id="storage-permission-title">Almacenamiento persistente</h3></div>
      {/* Formato de Angie (17-12): cada botón con su estado o su dato a la derecha. */}
      <div className="permission-actions">
        <Button disabled={loading || busy || storage.status === 'unavailable' || storage.status === 'granted'} onClick={() => { void requestStorage() }}>Solicitar permiso</Button>
        <span role={storage.status === 'error' ? 'alert' : 'status'} className="permission-state">{loading ? 'Consultando…' : busy ? 'Solicitando…' : storage.message ?? labels[storage.status]}</span>
      </div>
      <div className="permission-actions">
        <Button disabled={busy} onClick={() => { void updateCapacity() }}>Actualizar</Button>
        <StorageUsage capacity={capacity} />
      </div>
    </section>
  </div>
}

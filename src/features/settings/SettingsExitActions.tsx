import { useRef, useSyncExternalStore } from 'react'
import { AlertDialog, AlertDialogCancel, AlertDialogFooter } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { DIALOGOS } from '../notices/notificaciones'
import { DialogIcon } from '../dialogs/ConfirmDialog'
import { FileDialogContent } from '../document/FileDialog'
import type { SettingsStore } from './settingsStore'
import dialogStyles from '../dialogs/dialogs.module.css'

/** Cambios sin guardar al cerrar Configuración (D3, 17-12): diálogo de Selección de opciones en lugar del aviso con botones. */
export function SettingsUnsavedDialog({ store, onSave, onDiscard, onCancel }: { store: SettingsStore; onSave: () => void; onDiscard: () => void; onCancel: () => void }) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const disabled = snapshot.loading || snapshot.saving
  const first = useRef<HTMLButtonElement>(null)
  const { titulo, texto, tipo } = DIALOGOS.settingsUnsaved
  return <AlertDialog open onOpenChange={open => { if (!open) onCancel() }}>
    <FileDialogContent fitToContent title={titulo} icon={DialogIcon(tipo)} onClose={onCancel}
      onOpenAutoFocus={event => { event.preventDefault(); first.current?.focus() }}>
      <p className={dialogStyles.text}>{texto}</p>
      <AlertDialogFooter className={dialogStyles.footer}>
        <Button ref={first} disabled={disabled || !snapshot.ready} onClick={onSave}>Guardar y cerrar</Button>
        <Button disabled={disabled} onClick={onDiscard}>Descartar cambios</Button>
        <AlertDialogCancel asChild><Button disabled={disabled}>Cancelar</Button></AlertDialogCancel>
      </AlertDialogFooter>
    </FileDialogContent>
  </AlertDialog>
}

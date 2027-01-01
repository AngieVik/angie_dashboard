import { useRef } from 'react'
import { AlertDialog, AlertDialogCancel, AlertDialogFooter } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { DialogIcon } from '../dialogs/ConfirmDialog'
import { FileDialogContent } from '../document/FileDialog'
import { DIALOGOS } from '../notices/notificaciones'
import dialogStyles from '../dialogs/dialogs.module.css'

/** Salir de la edición de un track con cambios sin guardar. `savable`: un track nuevo necesita dos puntos; `busy`: enrutando o corrigiendo altitudes. */
export function TrackUnsavedDialog({ savable, busy, onSave, onDiscard, onCancel }: { savable: boolean; busy: boolean; onSave: () => void; onDiscard: () => void; onCancel: () => void }) {
  const save = useRef<HTMLButtonElement>(null), stay = useRef<HTMLButtonElement>(null)
  const { titulo, texto, tipo } = savable ? DIALOGOS.trackUnsaved : DIALOGOS.trackUnsavedShort
  return <AlertDialog open onOpenChange={open => { if (!open) onCancel() }}>
    <FileDialogContent fitToContent title={titulo} icon={DialogIcon(tipo)} onClose={onCancel}
      onOpenAutoFocus={event => { event.preventDefault(); (savable && !busy ? save : stay).current?.focus() }}>
      <p className={dialogStyles.text}>{texto}</p>
      <AlertDialogFooter className={dialogStyles.footer}>
        <Button ref={save} disabled={!savable || busy} onClick={onSave}>Guardar</Button>
        <Button onClick={onDiscard}>Descartar</Button>
        <AlertDialogCancel asChild><Button ref={stay}>Cancelar</Button></AlertDialogCancel>
      </AlertDialogFooter>
    </FileDialogContent>
  </AlertDialog>
}

/** Guardar un track que entretanto ha cambiado en la otra ventana (Mapa o Plano): nada se pisa sin preguntar. */
export function TrackChangedDialog({ onSaveNew, onReplace, onCancel }: { onSaveNew: () => void; onReplace: () => void; onCancel: () => void }) {
  const saveNew = useRef<HTMLButtonElement>(null)
  const { titulo, texto, tipo } = DIALOGOS.trackChanged
  return <AlertDialog open onOpenChange={open => { if (!open) onCancel() }}>
    <FileDialogContent fitToContent title={titulo} icon={DialogIcon(tipo)} onClose={onCancel}
      onOpenAutoFocus={event => { event.preventDefault(); saveNew.current?.focus() }}>
      <p className={dialogStyles.text}>{texto}</p>
      <AlertDialogFooter className={dialogStyles.footer}>
        <Button ref={saveNew} onClick={onSaveNew}>Guardar como nuevo</Button>
        <Button onClick={onReplace}>Sustituir</Button>
        <AlertDialogCancel asChild><Button>Cancelar</Button></AlertDialogCancel>
      </AlertDialogFooter>
    </FileDialogContent>
  </AlertDialog>
}

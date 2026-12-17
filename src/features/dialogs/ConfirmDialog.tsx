import { useRef } from 'react'
import { CircleHelp, Info, TriangleAlert } from 'lucide-react'
import { AlertDialog, AlertDialogCancel, AlertDialogFooter } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { DIALOGOS, rellenarNotificacion } from '../notices/notificaciones'
import type { DefinicionDialogo, DialogoId } from '../notices/notificaciones'
import { FileDialogContent } from '../document/FileDialog'
import styles from './dialogs.module.css'

/** Icono de la barra de título según el tipo de diálogo. */
export function DialogIcon(tipo: DefinicionDialogo['tipo']) {
  return tipo === 'advertencia' ? TriangleAlert : tipo === 'informacion' ? Info : CircleHelp
}

/**
 * Confirmación o advertencia de una sola acción, con textos del catálogo (DIALOGOS).
 * Advertencia: el verbo va destacado y el foco empieza en Cancelar, para que Intro no borre por descuido.
 */
export function ConfirmDialog({ id, datos = {}, onConfirm, onClose }: {
  id: DialogoId; datos?: Readonly<Record<string, string>>; onConfirm: () => void; onClose: () => void
}) {
  const dialogo: DefinicionDialogo = DIALOGOS[id]
  const warning = dialogo.tipo === 'advertencia'
  const action = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  return <AlertDialog open onOpenChange={open => { if (!open) onClose() }}>
    <FileDialogContent fitToContent title={dialogo.titulo} icon={DialogIcon(dialogo.tipo)} onClose={onClose}
      onOpenAutoFocus={event => { event.preventDefault(); (warning ? cancel : action).current?.focus() }}>
      {dialogo.texto && <p className={styles.text}>{rellenarNotificacion(dialogo.texto, datos)}</p>}
      <AlertDialogFooter className={styles.footer}>
        <Button ref={action} className={warning ? styles.warningAction : undefined} onClick={() => { onClose(); onConfirm() }}>{dialogo.accion ?? 'Aceptar'}</Button>
        <AlertDialogCancel asChild><Button ref={cancel}>Cancelar</Button></AlertDialogCancel>
      </AlertDialogFooter>
    </FileDialogContent>
  </AlertDialog>
}

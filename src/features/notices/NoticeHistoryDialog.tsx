import { useSyncExternalStore } from 'react'
import { useSettings } from '../settings/useSettings'
import { AlertDialog, AlertDialogCancel, AlertDialogFooter } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { DIALOGOS } from './notificaciones'
import { DialogIcon } from '../dialogs/ConfirmDialog'
import { FileDialogContent } from '../document/FileDialog'
import { noticeHistoryStore } from './noticeHistoryStore'
import { NoticeHistoryList } from './NoticeItems'
import styles from './noticeHistory.module.css'

/** Registro (Configuración › Notificaciones): historial de la sesión, con las notificaciones descartadas y las incidencias resueltas. */
export function NoticeHistoryDialog({ onClose, onCloseFocus }: { onClose: () => void; onCloseFocus: () => void }) {
  const center = useSyncExternalStore(noticeHistoryStore.subscribe, noticeHistoryStore.getSnapshot)
  const { settings } = useSettings()
  const { titulo, texto, tipo } = DIALOGOS.noticeHistory
  return <AlertDialog open onOpenChange={open => { if (!open) onClose() }}>
    <FileDialogContent title={titulo} icon={DialogIcon(tipo)} onClose={onClose} width={360} height={420} className={styles.dialog}
      onCloseAutoFocus={event => { event.preventDefault(); onCloseFocus() }}>
      <div className={styles.base}>
        <div className={styles.entries}>
          <NoticeHistoryList center={center} formats={settings.formats} empty={texto} />
        </div>
        <AlertDialogFooter className={styles.footer}>
          <AlertDialogCancel asChild><Button>Cancelar</Button></AlertDialogCancel>
        </AlertDialogFooter>
      </div>
    </FileDialogContent>
  </AlertDialog>
}

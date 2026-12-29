import type { RefObject } from 'react'
import { touchPointer } from '@/platform/touchInput'
import { ClipboardCheck, ClipboardList, ClipboardPen, ClipboardX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AlertDialog, AlertDialogCancel, AlertDialogForm, AlertDialogFooter } from '@/components/ui/alert-dialog'
import type { DocumentSnapshot } from './documentStore'
import { FileDialogContent } from './FileDialog'
import { DIALOGOS, rellenarNotificacion } from '../notices/notificaciones'
import styles from './FileMenu.module.css'

export type Naming = 'new' | 'rename'

interface FileMenuDialogsProps {
  snapshot: DocumentSnapshot
  nameInput: RefObject<HTMLInputElement | null>
  naming: {
    mode: Naming; value: string; busy: boolean; nameError: string | null; error: string | null
    onChange: (value: string) => void; onSubmit: () => void; onClose: () => void
  } | null
  pending: { title: string; onClose: () => void; onSave: () => void; onContinue: () => void } | null
  closing: { title: string; onClose: () => void; onConfirm: () => void } | null
  dashboards: {
    items: { key: string; title: string; detail: string; onOpen: () => void }[] | null
    error: string | null; onOther: () => void; onClose: () => void
  } | null
  backups: {
    items: { key: string; title: string; detail: string; onOpen: () => void }[] | null
    error: string | null; onClose: () => void
  } | null
  inUse: { text: string; onClose: () => void; onConfirm: () => void } | null
  onCloseFocus: () => void
}

export function FileMenuDialogs({ snapshot, nameInput, naming, pending, closing, dashboards, backups, inUse, onCloseFocus }: FileMenuDialogsProps) {
  const { fileBusy } = snapshot
  return <>
    {naming && <AlertDialog open onOpenChange={open => { if (!open) naming.onClose() }}>
      <FileDialogContent fitToContent title={naming.mode === 'rename' ? DIALOGOS.fileRename.titulo : DIALOGOS.fileNew.titulo} icon={ClipboardPen} onClose={naming.onClose}
        onCloseAutoFocus={event => { event.preventDefault(); onCloseFocus() }}
        onOpenAutoFocus={event => { event.preventDefault(); if (touchPointer()) return; nameInput.current?.focus(); nameInput.current?.select() }}>
        <AlertDialogForm onSubmit={event => { event.preventDefault(); naming.onSubmit() }}>
          <Input ref={nameInput} aria-label="Nombre" placeholder={naming.mode === 'new' ? 'Nombre (opcional)' : 'Nombre'} aria-invalid={Boolean(naming.error && naming.nameError)} maxLength={120} value={naming.value} disabled={fileBusy || naming.busy}
            onChange={event => naming.onChange(event.target.value)} />
          <AlertDialogFooter>
            <Button type="submit" disabled={fileBusy || naming.busy}>{fileBusy || naming.busy ? 'Preparando…' : 'Aceptar'}</Button>
            <AlertDialogCancel asChild><Button disabled={fileBusy || naming.busy}>Cancelar</Button></AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogForm>
      </FileDialogContent>
    </AlertDialog>}
    {pending && <AlertDialog open onOpenChange={open => { if (!open) pending.onClose() }}>
      <FileDialogContent title={DIALOGOS.fileUnsaved.titulo} icon={ClipboardCheck} onClose={pending.onClose} fitToContent
        onCloseAutoFocus={event => { event.preventDefault(); onCloseFocus() }}>
        <p>{rellenarNotificacion(DIALOGOS.fileUnsaved.texto, { nombre: `«${pending.title || 'Sin nombre'}»` })}</p>
        <AlertDialogFooter>
          <Button disabled={fileBusy} onClick={pending.onSave}>Guardar y continuar</Button>
          <Button disabled={fileBusy} onClick={pending.onContinue}>Descartar cambios</Button>
          <AlertDialogCancel asChild><Button disabled={fileBusy}>Cancelar</Button></AlertDialogCancel>
        </AlertDialogFooter>
      </FileDialogContent>
    </AlertDialog>}
    {dashboards && <AlertDialog open onOpenChange={open => { if (!open) dashboards.onClose() }}>
      <FileDialogContent fitToContent fitKey={dashboards.items ? 'list' : 'reading'} title={DIALOGOS.fileOpen.titulo} icon={ClipboardList} onClose={dashboards.onClose}
        onCloseAutoFocus={event => { event.preventDefault(); onCloseFocus() }}>
        {dashboards.error && <p role="alert">{dashboards.error}</p>}
        {!dashboards.items ? <p role="status">Leyendo la carpeta de trabajo…</p>
          : !dashboards.error && !dashboards.items.length ? <p role="status">No hay ningún UIBoard en la carpeta de trabajo.</p>
          : <div className={styles.dashboardList} role="group" aria-label="UIBoard">
            {dashboards.items.map(item => <Button key={item.key} disabled={fileBusy} onClick={item.onOpen}>
              <span className={styles.dashboardItem} title={`${item.title} · ${item.detail}`}><span>{item.title}</span><small>{item.detail}</small></span>
            </Button>)}
          </div>}
        <AlertDialogFooter>
          <Button disabled={fileBusy} onClick={dashboards.onOther}>{DIALOGOS.fileOpen.accion}</Button>
          <AlertDialogCancel asChild><Button disabled={fileBusy}>Cancelar</Button></AlertDialogCancel>
        </AlertDialogFooter>
      </FileDialogContent>
    </AlertDialog>}
    {backups && <AlertDialog open onOpenChange={open => { if (!open) backups.onClose() }}>
      <FileDialogContent fitToContent fitKey={backups.items ? 'list' : 'reading'} title={DIALOGOS.fileBackups.titulo} icon={ClipboardList} onClose={backups.onClose}
        onCloseAutoFocus={event => { event.preventDefault(); onCloseFocus() }}>
        {backups.error && <p role="alert">{backups.error}</p>}
        {!backups.items ? <p role="status">Leyendo las copias de seguridad…</p>
          : !backups.error && !backups.items.length ? <p role="status">No hay copias de seguridad en la carpeta de trabajo.</p>
          : <div className={styles.dashboardList} role="group" aria-label="Copias de seguridad">
            {backups.items.map(item => <Button key={item.key} disabled={fileBusy} onClick={item.onOpen}>
              <span className={styles.dashboardItem} title={`${item.title} · ${item.detail}`}><span>{item.title}</span><small>{item.detail}</small></span>
            </Button>)}
          </div>}
        <AlertDialogFooter>
          <AlertDialogCancel asChild><Button disabled={fileBusy}>Cancelar</Button></AlertDialogCancel>
        </AlertDialogFooter>
      </FileDialogContent>
    </AlertDialog>}
    {inUse && <AlertDialog open onOpenChange={open => { if (!open) inUse.onClose() }}>
      <FileDialogContent title={DIALOGOS.sessionConcurrent.titulo} icon={ClipboardList} onClose={inUse.onClose} fitToContent
        onCloseAutoFocus={event => { event.preventDefault(); onCloseFocus() }}>
        <p className={styles.preLine}>{inUse.text}</p>
        <AlertDialogFooter>
          <Button disabled={fileBusy} onClick={inUse.onConfirm}>{DIALOGOS.sessionConcurrent.accion}</Button>
          <AlertDialogCancel asChild><Button disabled={fileBusy}>Cancelar</Button></AlertDialogCancel>
        </AlertDialogFooter>
      </FileDialogContent>
    </AlertDialog>}
    {closing && <AlertDialog open onOpenChange={open => { if (!open) closing.onClose() }}>
      <FileDialogContent title={DIALOGOS.fileClose.titulo} icon={ClipboardX} onClose={closing.onClose} fitToContent
        onCloseAutoFocus={event => { event.preventDefault(); onCloseFocus() }}>
        <p>{rellenarNotificacion(DIALOGOS.fileClose.texto, { nombre: `«${closing.title || 'Sin nombre'}»` })}</p>
        <AlertDialogFooter>
          <Button disabled={fileBusy} onClick={closing.onConfirm}>{DIALOGOS.fileClose.accion}</Button>
          <AlertDialogCancel asChild><Button disabled={fileBusy}>Cancelar</Button></AlertDialogCancel>
        </AlertDialogFooter>
      </FileDialogContent>
    </AlertDialog>}
  </>
}

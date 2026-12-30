import { lazy, Suspense, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { Button } from '../../components/ui/button'
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription } from '../../components/ui/alert-dialog'
import { PopoverContent } from '../../components/ui/popover'
import { ErrorBoundary } from './ErrorBoundary'
import styles from './recovery.module.css'

type Presentation = 'dialog' | 'popover'

function SurfaceFailure({ name, presentation, onRetry, onClose, onCloseFocus }: {
  name: string; presentation: Presentation; onRetry: () => void; onClose: () => void; onCloseFocus?: () => void
}) {
  const retrying = useRef(false)
  const actions = <div className={styles.actions}><Button onClick={() => { retrying.current = true; onRetry() }}>Reintentar</Button><Button onClick={onClose}>Cerrar</Button></div>
  const message = 'No se pudo mostrar esta vista.'
  if (presentation === 'dialog') return <AlertDialog open onOpenChange={open => { if (!open) onClose() }}>
    <AlertDialogContent onEscapeKeyDown={event => { event.preventDefault(); onClose() }}
      onCloseAutoFocus={event => {
        if (retrying.current || onCloseFocus) event.preventDefault()
        if (!retrying.current) onCloseFocus?.()
      }}>
      <AlertDialogTitle>{name}</AlertDialogTitle>
      <AlertDialogDescription>{message}</AlertDialogDescription>
      {actions}
    </AlertDialogContent>
  </AlertDialog>
  return <PopoverContent align="end" aria-label={name} onCloseAutoFocus={event => { if (retrying.current) event.preventDefault() }}>
    <section className={styles.module} role="alert" aria-label={'Error en ' + name}>
      <strong>{name}</strong><p>{message}</p>{actions}
    </section>
  </PopoverContent>
}

// The lazy identity lives above its boundary and changes only on explicit recovery.
export function LazySurface<Props extends object>({ load, componentProps, name, onClose, onCloseFocus, presentation = 'dialog' }: {
  load: () => Promise<{ default: ComponentType<Props> }>; componentProps: Props; name: string; onClose: () => void
  onCloseFocus?: () => void; presentation?: Presentation
}) {
  const [View, setView] = useState(() => lazy(load))
  function renew() { setView(() => lazy(load)) }
  return <ErrorBoundary scope={name} fallback={retry => <SurfaceFailure name={name} presentation={presentation}
    onRetry={() => { renew(); retry() }} onClose={() => { renew(); onClose() }} onCloseFocus={onCloseFocus} />}>
    <Suspense fallback={null}><View {...componentProps} /></Suspense>
  </ErrorBoundary>
}

import { useEffect, useRef } from 'react'
import { notify, toast } from '@/components/ui/sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { CLEANUP_MODULE_IDS } from './cleanupPlan'
import type { CleanupPlan, CleanupProblem, CleanupRequest } from './cleanupPlan'
import styles from './cleanup.module.css'
import { MenubarMenu, MenubarTrigger, MenubarContent, MenubarGroup, MenubarItem } from '@/components/ui/menubar'
import { Eraser } from 'lucide-react'
import { AlertDialog, AlertDialogCancel, AlertDialogFooter } from '@/components/ui/alert-dialog'
import { DIALOGOS } from '../notices/notificaciones'
import { FileDialogContent } from '../document/FileDialog'
import { MODULE_REGISTRY } from '../../layout/moduleRegistry'
import type { ModuleId } from '../../layout/layoutTypes'

export function CleanupMenu({ active, disabled, busy, request, plan, onSelection, onRequest, onCancel, onConfirm, error }: {
  active: ModuleId | null; disabled: boolean; busy: boolean; request: CleanupRequest | null; plan: CleanupPlan | null
  onSelection: (ids: readonly ModuleId[]) => void
  onRequest: (id: ModuleId | null) => void; onCancel: () => void; onConfirm: () => void; error: CleanupProblem | null
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (error) notify(error.notice, { detalle: error.detalle }, { id: 'cleanup' })
    else toast.dismiss('cleanup')
  }, [error])
  const ids = plan?.ids ?? []
  const blocked = disabled || busy
  const all = ids.length === CLEANUP_MODULE_IDS.length
  return <>
    <MenubarMenu>
      <MenubarTrigger asChild><Button ref={trigger}>Limpieza</Button></MenubarTrigger>
      <MenubarContent align="start" onCloseAutoFocus={event => { if (request) event.preventDefault() }}>
        <MenubarGroup>
          <MenubarItem disabled={disabled || !active} onSelect={() => onRequest(active)}>Limpiar módulo activo</MenubarItem>
          <MenubarItem disabled={disabled} onSelect={() => onRequest(null)}>Limpiar todos</MenubarItem>
        </MenubarGroup>
      </MenubarContent>
    </MenubarMenu>
    {request && <AlertDialog open onOpenChange={open => { if (!open && !busy) onCancel() }}>
      <FileDialogContent title={DIALOGOS.cleanup.titulo} icon={Eraser} width={640} height={460} className={styles.dialog} aria-busy={busy}
        onClose={() => { if (!busy) onCancel() }} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus() }}>
        <div className={styles.base}>
          <p className={styles.description}>{DIALOGOS.cleanup.texto}</p>
          <div className={styles.body}>
            <fieldset className={styles.selection} disabled={blocked}>
              <legend>Módulos</legend>
              {/* Tantas columnas como quepan (Angie, 17-12). */}
              <div className={styles.modules}>
                <label className={styles.option}><Checkbox checked={all ? true : ids.length ? 'indeterminate' : false} disabled={blocked}
                  onCheckedChange={checked => { if (!blocked) onSelection(checked ? [...CLEANUP_MODULE_IDS] : []) }} />Todos</label>
                {CLEANUP_MODULE_IDS.map(id => <label key={id} className={styles.option}><Checkbox checked={ids.includes(id)} disabled={blocked}
                  onCheckedChange={checked => { if (!blocked) onSelection(CLEANUP_MODULE_IDS.filter(module => module === id ? checked : ids.includes(module))) }} />{MODULE_REGISTRY[id].name}</label>)}
              </div>
            </fieldset>
            <section className={styles.preview} aria-label="Vista previa">
              <h3>Vista previa</h3>
              {/* Una fila por módulo: nombre, qué se borra y qué se conserva; el texto completo, en el tooltip. */}
              {!ids.length ? <p className={styles.row}>Selecciona al menos un módulo.</p> : <ul className={styles.effects}>
                {plan?.modules.map(module => {
                  const text = module.summary + (module.preserves.length ? ` Se conserva: ${module.preserves.join(' ')}` : '')
                  return <li key={module.id} className={styles.row} title={`${MODULE_REGISTRY[module.id].name}: ${text}`}>
                    <strong>{MODULE_REGISTRY[module.id].name}</strong><span>{text}</span>
                  </li>
                })}
                {plan?.shared.map(effect => <li key={effect} className={styles.row} title={effect}><strong>Otros módulos</strong><span>{effect}</span></li>)}
              </ul>}
            </section>
          </div>
          <AlertDialogFooter className={styles.footer}>
            <Button disabled={blocked || !ids.length} onClick={onConfirm}>{DIALOGOS.cleanup.accion}</Button>
            <AlertDialogCancel asChild><Button disabled={busy}>Cancelar</Button></AlertDialogCancel>
          </AlertDialogFooter>
        </div>
      </FileDialogContent>
    </AlertDialog>}
  </>
}

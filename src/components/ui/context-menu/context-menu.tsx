// shadcn/ui Radix composition: the right-click menu (a long press on touch opens it too), same look as the dropdown menus.
import type { ComponentProps } from 'react'
import { useContext } from 'react'
import { ContextMenu as Primitive } from 'radix-ui'
import { Separator } from '@/components/ui/separator'
import { OverlayPortalContext } from '@/layout/OverlayPortalContext'
import styles from '../dropdown-menu/dropdown-menu.module.css'

export const ContextMenu = Primitive.Root
export const ContextMenuTrigger = Primitive.Trigger

export function ContextMenuContent({ className = '', ...props }: ComponentProps<typeof Primitive.Content>) {
  const container = useContext(OverlayPortalContext)
  return <Primitive.Portal container={container ?? undefined}>
    <Primitive.Content data-slot="context-menu-content" collisionPadding={8} className={`${styles.content} ${className}`.trim()} {...props} />
  </Primitive.Portal>
}

export function ContextMenuItem({ className = '', ...props }: ComponentProps<typeof Primitive.Item>) {
  return <Primitive.Item data-slot="context-menu-item" className={`${styles.item} ${className}`.trim()} {...props} />
}

export function ContextMenuSeparator() {
  return <Separator asChild decorative={false}><Primitive.Separator /></Separator>
}

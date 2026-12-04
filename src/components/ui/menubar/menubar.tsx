// shadcn/ui Radix composition; menus share DropdownMenu's presentation.
import type { ComponentProps, ReactNode } from 'react'
import { Menubar as Primitive } from 'radix-ui'
import { Separator } from '@/components/ui/separator'
import menuStyles from '../dropdown-menu/dropdown-menu.module.css'
import styles from './menubar.module.css'

export const MenubarMenu = Primitive.Menu
export function MenubarGroup({ className = '', ...props }: ComponentProps<typeof Primitive.Group>) {
  return <Primitive.Group className={`${styles.group} ${className}`.trim()} {...props} />
}

export function Menubar({ className = '', ...props }: ComponentProps<typeof Primitive.Root>) {
  return <Primitive.Root data-slot="menubar" className={`${styles.base} ${className}`.trim()} {...props} />
}

export function MenubarTrigger({ className = '', ...props }: ComponentProps<typeof Primitive.Trigger>) {
  return <Primitive.Trigger data-slot="menubar-trigger" className={`${styles.trigger} ${className}`.trim()} {...props} />
}

export function MenubarContent({ className = '', ...props }: ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Portal>
    <Primitive.Content data-slot="menubar-content" sideOffset={4} align="start" collisionPadding={8}
      className={`${menuStyles.content} ${styles.content} ${className}`.trim()} {...props} />
  </Primitive.Portal>
}

/* Header menu row: optional icon in a 25×25 box, then the text on a 25px card, 1px apart. */
export function MenubarItem({ className = '', icon, open, children, ...props }: ComponentProps<typeof Primitive.Item> & { icon?: ReactNode, open?: boolean }) {
  return <Primitive.Item data-slot="menubar-item" className={`${menuStyles.item} ${styles.item} ${className}`.trim()} {...props}>
    {icon && <span className={styles.icon} data-open={open}>{icon}</span>}
    <span className={styles.label} data-text={typeof children === 'string' ? children : undefined}><span>{children}</span></span>
  </Primitive.Item>
}

export function MenubarSeparator() {
  return <Separator asChild decorative={false}><Primitive.Separator /></Separator>
}

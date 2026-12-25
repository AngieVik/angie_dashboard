// shadcn/ui Radix composition, adapted to Angie's shared controls and tokens.
import type { ComponentProps } from 'react'
import { ChevronRight } from 'lucide-react'
import { useContext } from 'react'
import { DropdownMenu as Primitive } from 'radix-ui'
import { Separator } from '@/components/ui/separator'
import { OverlayPortalContext } from '@/layout/OverlayPortalContext'
import styles from './dropdown-menu.module.css'

export const DropdownMenu = Primitive.Root
export const DropdownMenuTrigger = Primitive.Trigger
export const DropdownMenuGroup = Primitive.Group
export const DropdownMenuRadioGroup = Primitive.RadioGroup

export function DropdownMenuContent({ className = '', ...props }: ComponentProps<typeof Primitive.Content>) {
  const container = useContext(OverlayPortalContext)
  return <Primitive.Portal container={container ?? undefined}>
    <Primitive.Content data-slot="dropdown-menu-content" sideOffset={4} align="start" collisionPadding={8}
      className={`${styles.content} ${className}`.trim()} {...props} />
  </Primitive.Portal>
}

export function DropdownMenuItem({ className = '', ...props }: ComponentProps<typeof Primitive.Item>) {
  return <Primitive.Item data-slot="dropdown-menu-item" className={`${styles.item} ${className}`.trim()} {...props} />
}

export function DropdownMenuRadioItem({ children, className = '', ...props }: ComponentProps<typeof Primitive.RadioItem>) {
  return <Primitive.RadioItem data-slot="dropdown-menu-radio-item" className={`${styles.item} ${className}`.trim()} {...props}>
    <span aria-hidden="true" className={styles.radioMark}><Primitive.ItemIndicator asChild><ChevronRight /></Primitive.ItemIndicator></span>
    {children}
  </Primitive.RadioItem>
}

export function DropdownMenuSeparator() {
  return <Separator asChild decorative={false}><Primitive.Separator /></Separator>
}

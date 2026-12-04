import { useContext } from 'react'
import type { ComponentProps } from 'react'
import { Popover as Primitive } from 'radix-ui'
import { OverlayPortalContext } from '@/layout/OverlayPortalContext'
import styles from './popover.module.css'

export const Popover = Primitive.Root
export const PopoverTrigger = Primitive.Trigger
export const PopoverAnchor = Primitive.Anchor
/** compact: 25px slider panel. translucent: no border and the background at --overlay-opacity (map opacity sliders). */
export function PopoverContent({ className = '', compact = false, translucent = false, ...props }: ComponentProps<typeof Primitive.Content> & { compact?: boolean; translucent?: boolean }) {
  const container = useContext(OverlayPortalContext)
  return <Primitive.Portal container={container ?? undefined}><Primitive.Content data-slot="popover-content" className={`${styles.base} ${compact ? styles.compact : ''} ${translucent ? styles.translucent : ''} ${className}`.trim().replace(/\s+/g, ' ')} sideOffset={5} collisionPadding={8}
    updatePositionStrategy="always" {...props} /></Primitive.Portal>
}

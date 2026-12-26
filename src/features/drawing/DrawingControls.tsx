import labelStyles from '@/layout/controlValueLabel.module.css'
import { useRef, useState } from 'react'
import { DrawingColorPicker } from './DrawingColorPicker'
import styles from './drawing.module.css'
import { Button } from '@/components/ui/button'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { DRAWING_WIDTH_FINE, DRAWING_WIDTH_FINE_STEP, DRAWING_WIDTH_MAX } from './shapeStyle'

/** Icon of the «Estilo» button: a line with the current colour and width (capped so it fits the button). */
function StyleIcon({ color, width, opacity }: { color: string; width: number; opacity: number }) {
  const shown = Math.max(1, Math.min(8, width))
  return <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    {/* A light edge keeps dark colours visible on the dark button. */}
    <line x1="3" y1="15" x2="15" y2="3" stroke="var(--color-text)" strokeWidth={shown + 2} strokeLinecap="round" opacity=".5" />
    <line x1="3" y1="15" x2="15" y2="3" stroke={color} strokeOpacity={opacity} strokeWidth={shown} strokeLinecap="round" />
  </svg>
}

/** «Estilo» (10-12): colour, opacity and width of the drawing tools in one button and one panel. */
export function DrawingControls({ color, width, opacity, blocked, onColor, onWidth, onOpacity, label = 'Estilo', widthMax = DRAWING_WIDTH_MAX, className }: {
  color: string; width: number; opacity: number; blocked: boolean
  onColor: (color: string) => void; onWidth: (width: number) => void; onOpacity: (opacity: number) => void
  /** The same panel for a GPX track (24-12): its own name, a narrower width range and the panel's button look. */
  label?: string; widthMax?: number; className?: string
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  return <Popover open={open && !blocked} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button ref={trigger} className={className} disabled={blocked} aria-label={label} title={label}><StyleIcon color={color} width={width} opacity={opacity} /></Button></PopoverTrigger>
    <PopoverContent hideWhenDetached side="bottom" aria-label={label} className={styles.palette} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus() }}>
      <div className={labelStyles.base}><span>Grosor</span><output>{width}</output></div>
      {/* A short range (a GPX track's) goes in small steps from end to end. */}
      <Slider label="Grosor" value={width} min={1} max={widthMax} step={widthMax > 2 * DRAWING_WIDTH_FINE ? 1 : DRAWING_WIDTH_FINE_STEP} fineStep={DRAWING_WIDTH_FINE_STEP} midpoint={widthMax > 2 * DRAWING_WIDTH_FINE ? DRAWING_WIDTH_FINE : undefined} disabled={blocked} onValueChange={onWidth} />
      <DrawingColorPicker key={color} value={color} disabled={blocked} apply={onColor} opacity={opacity} applyOpacity={onOpacity} />
    </PopoverContent>
  </Popover>
}

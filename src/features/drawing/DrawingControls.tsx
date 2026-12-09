import labelStyles from '@/layout/controlValueLabel.module.css'
import { useRef, useState } from 'react'
import { GitCommitHorizontal } from 'lucide-react'
import { DrawingColorPicker } from './DrawingColorPicker'
import styles from './drawing.module.css'
import { InkPaletteIcon } from '@/components/InkPaletteIcon'
import { Button } from '@/components/ui/button'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { DRAWING_WIDTH_MAX } from './shapeStyle'

export function DrawingControls({ color, width, blocked, onColor, onWidth }: {
  color: string; width: number; blocked: boolean
  onColor: (color: string) => void; onWidth: (width: number) => void
}) {
  const [palette, setPalette] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  return <>
    <Popover open={open && !blocked} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button ref={trigger} disabled={blocked} aria-label="Abrir deslizador: Grosor" title="Grosor"><GitCommitHorizontal aria-hidden="true" /></Button></PopoverTrigger>
      <PopoverContent compact hideWhenDetached side="bottom" aria-label="Grosor" onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus() }}>
        <div className={labelStyles.base}><span>Grosor</span><output>{width}</output></div>
        <Slider label="Grosor" value={width} min={1} max={DRAWING_WIDTH_MAX} step={1} disabled={blocked} onValueChange={onWidth} />
      </PopoverContent>
    </Popover>
    <Popover open={palette && !blocked} onOpenChange={setPalette}>
      <PopoverTrigger asChild><Button title="Color de herramientas" aria-label="Color de herramientas" disabled={blocked}>
        <InkPaletteIcon color={color} />
      </Button></PopoverTrigger>
      <PopoverContent hideWhenDetached side="bottom" aria-label="Color de herramientas" className={styles.palette}>
        <DrawingColorPicker value={color} disabled={blocked} apply={value => { onColor(value); setPalette(false) }} />
      </PopoverContent>
    </Popover>
  </>
}

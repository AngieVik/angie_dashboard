import { useState } from 'react'
import { PaintBucket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { InkPaletteIcon } from '@/components/InkPaletteIcon'
import labelStyles from '@/layout/controlValueLabel.module.css'
import { DrawingColorPicker } from '../drawing/DrawingColorPicker'
import drawingStyles from '../drawing/drawing.module.css'
import { useBoardBackground } from '../board/boardBackgroundStore'
import { SELECTION_OPACITY_MAX, SELECTION_OPACITY_MIN } from './drawingPreferences'
import type { SettingsStore } from './settingsStore'
import styles from './settings.module.css'

// Opacity of the selection mark of Pizarra or Plano operativo; saved with the rest of the configuration.
export function SelectionOpacitySetting({ store, module, settings }: {
  store: SettingsStore; module: 'board' | 'plan'; settings: ReturnType<SettingsStore['getSnapshot']>
}) {
  const saved = settings.settings.drawing.selectionOpacity[module]
  const [draft, setDraft] = useState<number | null>(null)
  const disabled = !settings.ready || settings.loading || settings.saving
  const value = draft ?? saved
  return <div className={styles.drawingOption}>
    <div className={labelStyles.base}><span>Opacidad de la selección</span><output>{value} %</output></div>
    <Slider label="Opacidad de la selección" min={SELECTION_OPACITY_MIN} max={SELECTION_OPACITY_MAX} step={5} value={value} disabled={disabled}
      onValueChange={setDraft} onValueCommit={() => {
        if (draft === null) return
        const drawing = settings.settings.drawing
        void store.updateDrawing({ ...drawing, selectionOpacity: { ...drawing.selectionOpacity, [module]: draft } })
        setDraft(null)
      }} />
  </div>
}

// Background colour of the open UIBoard's Pizarra: it applies at once, like the window zoom.
export function BoardBackgroundSetting() {
  const entry = useBoardBackground()
  const [open, setOpen] = useState(false)
  return <div className={styles.drawingOption}>
    <span>Color de fondo{!entry && ' (módulo cerrado)'}</span>
    <Popover open={open && !!entry} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button disabled={!entry} aria-label="Color de fondo" title="Color de fondo">
        <InkPaletteIcon color={entry?.color ?? 'transparent'} icon={PaintBucket} /></Button></PopoverTrigger>
      <PopoverContent hideWhenDetached side="bottom" aria-label="Color de fondo" className={drawingStyles.palette}>
        {entry && <DrawingColorPicker value={entry.color} disabled={false} apply={color => { entry.change(color); setOpen(false) }} />}
      </PopoverContent>
    </Popover>
  </div>
}

import { useState } from 'react'
import { PaintBucket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { InkPaletteIcon } from '@/components/InkPaletteIcon'
import labelStyles from '@/layout/controlValueLabel.module.css'
import { DrawingColorPicker } from '../drawing/DrawingColorPicker'
import drawingStyles from '../drawing/drawing.module.css'
import { tokenColor } from '@/styles/tokenColors'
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

// Background colour of the Pizarra, for every UIBoard; saved with the rest of the configuration.
export function BoardBackgroundSetting({ store, settings }: { store: SettingsStore; settings: ReturnType<SettingsStore['getSnapshot']> }) {
  const [open, setOpen] = useState(false)
  const drawing = settings.settings.drawing
  const color = drawing.boardBackground ?? tokenColor('--color-default-board-background')
  const disabled = !settings.ready || settings.loading || settings.saving
  return <div className={styles.drawingOption}>
    <span>Color de fondo</span>
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button disabled={disabled} aria-label="Color de fondo" title="Color de fondo">
        <InkPaletteIcon color={color} icon={PaintBucket} /></Button></PopoverTrigger>
      <PopoverContent hideWhenDetached side="bottom" aria-label="Color de fondo" className={drawingStyles.palette}>
        <DrawingColorPicker value={color} disabled={disabled} apply={value => { void store.updateDrawing({ ...drawing, boardBackground: value }); setOpen(false) }} />
      </PopoverContent>
    </Popover>
  </div>
}

// North of the Regla's bearing in the Plano operativo; saved with the rest of the configuration.
export function BearingSetting({ store, settings }: { store: SettingsStore; settings: ReturnType<SettingsStore['getSnapshot']> }) {
  const drawing = settings.settings.drawing
  const disabled = !settings.ready || settings.loading || settings.saving
  return <label className={styles.drawingOption}>Rumbo de la regla<Select sizeToOptions aria-label="Rumbo de la regla" disabled={disabled} value={drawing.planBearing}
    options={[{ value: 'geographic', label: 'Norte geográfico' }, { value: 'magnetic', label: 'Norte magnético' }]}
    onValueChange={value => { if (!disabled && (value === 'geographic' || value === 'magnetic')) void store.updateDrawing({ ...drawing, planBearing: value }) }} /></label>
}

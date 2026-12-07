import { useState } from 'react'
import { PaintBucket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { InkPaletteIcon } from '@/components/InkPaletteIcon'
import labelStyles from '@/layout/controlValueLabel.module.css'
import { DrawingColorPicker } from '../drawing/DrawingColorPicker'
import drawingStyles from '../drawing/drawing.module.css'
import { tokenColor } from '@/styles/tokenColors'
import { BOARD_SCALE_MAX, BOARD_SCALE_MIN, GRID_OPACITY_MIN, GRID_SPACING_MAX, GRID_SPACING_MIN, SELECTION_OPACITY_MAX, SELECTION_OPACITY_MIN, type BoardGrid } from './drawingPreferences'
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

type GridUnit = 'mm' | 'cm' | 'm'
const GRID_UNITS: Record<GridUnit, number> = { mm: .001, cm: .01, m: 1 }
const gridUnit = (meters: number): GridUnit => meters < .01 ? 'mm' : meters < 1 ? 'cm' : 'm'

// Gap between mesh lines along one axis: number plus unit, saved in metres on Enter or when leaving the field.
function GridSpacing({ axis, meters, disabled, save }: { axis: 'X' | 'Y'; meters: number; disabled: boolean; save: (meters: number) => void }) {
  const [unit, setUnit] = useState<GridUnit>(() => gridUnit(meters))
  const [draft, setDraft] = useState<string | null>(null)
  const shown = Number((meters / GRID_UNITS[unit]).toPrecision(6))
  function commit(text = draft, to = unit) {
    setDraft(null)
    const value = Number(text?.replace(',', '.') ?? shown) * GRID_UNITS[to]
    if (Number.isFinite(value) && value >= GRID_SPACING_MIN && value <= GRID_SPACING_MAX && value !== meters) save(value)
  }
  return <div className={styles.gridSpacing}>
    <span>Separación {axis}</span>
    <Input type="number" inputMode="decimal" min={0} step="any" aria-label={`Separación ${axis} de la malla`} disabled={disabled}
      value={draft ?? shown} onChange={event => setDraft(event.target.value)} onBlur={() => commit()} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit() }
        if (event.key === 'Escape' && draft !== null) { event.preventDefault(); event.stopPropagation(); setDraft(null) }
      }} />
    <Select aria-label={`Unidad de la separación ${axis}`} disabled={disabled} value={unit} options={[{ value: 'mm', label: 'mm' }, { value: 'cm', label: 'cm' }, { value: 'm', label: 'm' }]}
      onValueChange={value => { if (value === 'mm' || value === 'cm' || value === 'm') { setUnit(value); commit(draft ?? String(shown), value) } }} />
  </div>
}

// Pizarra mesh (axes through 0,0, lines and corner coordinates): shown or not, colour, opacity and gaps; saved with the rest of the configuration.
export function BoardGridSetting({ store, settings }: { store: SettingsStore; settings: ReturnType<SettingsStore['getSnapshot']> }) {
  const [open, setOpen] = useState(false)
  const [opacity, setOpacity] = useState<number | null>(null)
  const drawing = settings.settings.drawing, grid = drawing.boardGrid
  const disabled = !settings.ready || settings.loading || settings.saving
  const update = (patch: Partial<BoardGrid>) => { if (!disabled) void store.updateDrawing({ ...drawing, boardGrid: { ...grid, ...patch } }) }
  const color = grid.color ?? tokenColor('--color-board-grid')
  return <>
    <div className={styles.drawingOption}><label className={styles.magnetEdges}><Checkbox checked={grid.visible} disabled={disabled}
      onCheckedChange={checked => update({ visible: checked === true })} />Mostrar malla</label></div>
    <div className={styles.drawingOption}>
      <span>Color de la malla</span>
      <Popover open={open && !disabled} onOpenChange={setOpen}>
        <PopoverTrigger asChild><Button disabled={disabled} aria-label="Color de la malla" title="Color de la malla">
          <InkPaletteIcon color={color} icon={PaintBucket} /></Button></PopoverTrigger>
        <PopoverContent hideWhenDetached side="bottom" aria-label="Color de la malla" className={drawingStyles.palette}>
          <DrawingColorPicker value={color} disabled={disabled} apply={value => { update({ color: value }); setOpen(false) }} />
        </PopoverContent>
      </Popover>
    </div>
    <div className={styles.drawingOption}>
      <div className={labelStyles.base}><span>Opacidad de la malla</span><output>{opacity ?? grid.opacity} %</output></div>
      <Slider label="Opacidad de la malla" min={GRID_OPACITY_MIN} max={100} step={5} value={opacity ?? grid.opacity} disabled={disabled}
        onValueChange={setOpacity} onValueCommit={() => { if (opacity !== null) update({ opacity }); setOpacity(null) }} />
    </div>
    <GridSpacing axis="X" meters={grid.spacing.x} disabled={disabled} save={x => update({ spacing: { ...grid.spacing, x } })} />
    <GridSpacing axis="Y" meters={grid.spacing.y} disabled={disabled} save={y => update({ spacing: { ...grid.spacing, y } })} />
  </>
}

// Pizarra scale 1:N (1 = real size); saved with the rest of the configuration.
export function BoardScaleSetting({ store, settings }: { store: SettingsStore; settings: ReturnType<SettingsStore['getSnapshot']> }) {
  const [draft, setDraft] = useState<string | null>(null)
  const drawing = settings.settings.drawing
  const disabled = !settings.ready || settings.loading || settings.saving
  function commit() {
    const value = Number(draft?.replace(',', '.'))
    setDraft(null)
    if (draft !== null && Number.isFinite(value) && value >= BOARD_SCALE_MIN && value <= BOARD_SCALE_MAX && value !== drawing.boardScale && !disabled)
      void store.updateDrawing({ ...drawing, boardScale: value })
  }
  return <div className={styles.gridSpacing}>
    <span>Escala 1:</span>
    <Input type="number" inputMode="decimal" min={BOARD_SCALE_MIN} max={BOARD_SCALE_MAX} step="any" aria-label="Escala de la Pizarra (1:N)" disabled={disabled}
      value={draft ?? drawing.boardScale} onChange={event => setDraft(event.target.value)} onBlur={commit} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit() }
        if (event.key === 'Escape' && draft !== null) { event.preventDefault(); event.stopPropagation(); setDraft(null) }
      }} />
  </div>
}

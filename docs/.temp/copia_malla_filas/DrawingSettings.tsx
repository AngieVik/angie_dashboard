import { useState, type CSSProperties, type ComponentType } from 'react'
import { ALargeSmall, Opacity as OpacityIcon, PaintBucket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { InkPaletteIcon } from '@/components/InkPaletteIcon'
import { PointerFeedback } from '@/layout/ZoomFeedback'
import { DrawingColorPicker } from '../drawing/DrawingColorPicker'
import drawingStyles from '../drawing/drawing.module.css'
import { tokenColor } from '@/styles/tokenColors'
import { BOARD_SCALE_MAX, BOARD_SCALE_MIN, GRID_OPACITY_MIN, GRID_SPACING_MAX, GRID_SPACING_MIN, GRID_TEXT_MAX, GRID_TEXT_MIN, GRID_UNITS,
  SELECTION_OPACITY_MAX, SELECTION_OPACITY_MIN, gridUnit, type BoardGrid, type GridUnit } from './drawingPreferences'
import type { SettingsStore } from './settingsStore'
import styles from './settings.module.css'

type Snapshot = ReturnType<SettingsStore['getSnapshot']>
const blocked = (settings: Snapshot) => !settings.ready || settings.loading || settings.saving

// Title with its button on the right; the slider opens to the right of the button (opacity: overlay icon and translucent panel).
function SliderSetting({ title, value, min, max, step, unit, icon: Icon, opacity = false, disabled, onChange }: {
  title: string; value: number; min: number; max: number; step: number; unit: string; icon: ComponentType<{ 'aria-hidden'?: boolean }>
  opacity?: boolean; disabled: boolean; onChange: (value: number) => void
}) {
  const text = `${value}${unit}`
  return <div className={styles.settingRow}>
    <span>{title}</span>
    <Popover>
      <PopoverTrigger asChild><Button aria-label={'Abrir deslizador: ' + title} title={title} disabled={disabled}><Icon aria-hidden /></Button></PopoverTrigger>
      <PopoverContent compact translucent={opacity} hideWhenDetached side="right" aria-label={title}
        style={opacity ? { '--overlay-opacity': value + '%' } as CSSProperties : undefined}>
        <Slider label={title} min={min} max={max} step={step} value={value} valueText={text} disabled={disabled} onValueChange={onChange} />
        <PointerFeedback value={value} text={text} />
      </PopoverContent>
    </Popover>
  </div>
}

// Title with a colour button on its right.
function ColorSetting({ title, color, disabled, apply }: { title: string; color: string; disabled: boolean; apply: (color: string) => void }) {
  const [open, setOpen] = useState(false)
  return <div className={styles.settingRow}>
    <span>{title}</span>
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button disabled={disabled} aria-label={title} title={title}><InkPaletteIcon color={color} icon={PaintBucket} /></Button></PopoverTrigger>
      <PopoverContent hideWhenDetached side="bottom" aria-label={title} className={drawingStyles.palette}>
        <DrawingColorPicker value={color} disabled={disabled} apply={value => { apply(value); setOpen(false) }} />
      </PopoverContent>
    </Popover>
  </div>
}

// Opacity of the selection mark of Pizarra or Plano operativo.
export function SelectionOpacitySetting({ store, module, settings }: { store: SettingsStore; module: 'board' | 'plan'; settings: Snapshot }) {
  const drawing = settings.settings.drawing
  return <SliderSetting title="Opacidad de la selección" icon={OpacityIcon} opacity min={SELECTION_OPACITY_MIN} max={SELECTION_OPACITY_MAX} step={5} unit=" %"
    value={drawing.selectionOpacity[module]} disabled={blocked(settings)}
    onChange={value => { void store.updateDrawing({ ...drawing, selectionOpacity: { ...drawing.selectionOpacity, [module]: value } }) }} />
}

// Background colour of the Pizarra, for every UIBoard.
export function BoardBackgroundSetting({ store, settings }: { store: SettingsStore; settings: Snapshot }) {
  const drawing = settings.settings.drawing
  return <ColorSetting title="Color de fondo" color={drawing.boardBackground ?? tokenColor('--color-default-board-background')} disabled={blocked(settings)}
    apply={value => { void store.updateDrawing({ ...drawing, boardBackground: value }) }} />
}

// North of the Regla's bearing in the Plano operativo.
export function BearingSetting({ store, settings }: { store: SettingsStore; settings: Snapshot }) {
  const drawing = settings.settings.drawing
  const disabled = blocked(settings)
  return <label className={styles.drawingOption}>Rumbo de la regla<Select sizeToOptions aria-label="Rumbo de la regla" disabled={disabled} value={drawing.planBearing}
    options={[{ value: 'geographic', label: 'Norte geográfico' }, { value: 'magnetic', label: 'Norte magnético' }]}
    onValueChange={value => { if (!disabled && (value === 'geographic' || value === 'magnetic')) void store.updateDrawing({ ...drawing, planBearing: value }) }} /></label>
}

// Gap between mesh lines along one axis: number plus unit, applied on Enter or when leaving the field.
function GridSpacing({ axis, meters, disabled, save }: { axis: 'X' | 'Y'; meters: number; disabled: boolean; save: (meters: number) => void }) {
  const [unit, setUnit] = useState<GridUnit>(() => gridUnit(meters))
  const [draft, setDraft] = useState<string | null>(null)
  const shown = Number((meters / GRID_UNITS[unit]).toPrecision(6))
  function commit(text = draft, to = unit) {
    setDraft(null)
    const value = Number(text?.replace(',', '.') ?? shown) * GRID_UNITS[to]
    if (Number.isFinite(value) && value >= GRID_SPACING_MIN && value <= GRID_SPACING_MAX && value !== meters) save(value)
  }
  return <div className={styles.settingRow}>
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

// Pizarra mesh: lines, axes through 0,0 and coordinates of the corners.
export function BoardGridSetting({ store, settings }: { store: SettingsStore; settings: Snapshot }) {
  const drawing = settings.settings.drawing, grid = drawing.boardGrid
  const disabled = blocked(settings)
  const update = (patch: Partial<BoardGrid>) => { if (!disabled) void store.updateDrawing({ ...drawing, boardGrid: { ...grid, ...patch } }) }
  return <>
    <div className={styles.settingRow}><label className={styles.magnetEdges}><Checkbox checked={grid.visible} disabled={disabled}
      onCheckedChange={checked => update({ visible: checked === true })} />Mostrar malla</label></div>
    <ColorSetting title="Color de la malla" color={grid.color ?? tokenColor('--color-board-grid')} disabled={disabled} apply={color => update({ color })} />
    <SliderSetting title="Opacidad de la malla" icon={OpacityIcon} opacity min={GRID_OPACITY_MIN} max={100} step={5} unit=" %" value={grid.opacity} disabled={disabled}
      onChange={opacity => update({ opacity })} />
    <ColorSetting title="Color de los ejes" color={grid.axisColor ?? tokenColor('--color-board-grid-axis')} disabled={disabled} apply={axisColor => update({ axisColor })} />
    <ColorSetting title="Color de las coordenadas" color={grid.textColor ?? tokenColor('--color-board-grid-text')} disabled={disabled} apply={textColor => update({ textColor })} />
    <SliderSetting title="Tamaño de las coordenadas" icon={ALargeSmall} min={GRID_TEXT_MIN} max={GRID_TEXT_MAX} step={1} unit=" px" value={grid.textSize} disabled={disabled}
      onChange={textSize => update({ textSize })} />
    <GridSpacing axis="X" meters={grid.spacing.x} disabled={disabled} save={x => update({ spacing: { ...grid.spacing, x } })} />
    <GridSpacing axis="Y" meters={grid.spacing.y} disabled={disabled} save={y => update({ spacing: { ...grid.spacing, y } })} />
  </>
}

// Pizarra scale 1:N (1 = real size).
export function BoardScaleSetting({ store, settings }: { store: SettingsStore; settings: Snapshot }) {
  const [draft, setDraft] = useState<string | null>(null)
  const drawing = settings.settings.drawing
  const disabled = blocked(settings)
  function commit() {
    const value = Number(draft?.replace(',', '.'))
    setDraft(null)
    if (draft !== null && Number.isFinite(value) && value >= BOARD_SCALE_MIN && value <= BOARD_SCALE_MAX && value !== drawing.boardScale && !disabled)
      void store.updateDrawing({ ...drawing, boardScale: value })
  }
  return <div className={styles.settingRow}>
    <span>Escala 1:</span>
    <Input type="number" inputMode="decimal" min={BOARD_SCALE_MIN} max={BOARD_SCALE_MAX} step="any" aria-label="Escala de la Pizarra (1:N)" disabled={disabled}
      value={draft ?? drawing.boardScale} onChange={event => setDraft(event.target.value)} onBlur={commit} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit() }
        if (event.key === 'Escape' && draft !== null) { event.preventDefault(); event.stopPropagation(); setDraft(null) }
      }} />
  </div>
}

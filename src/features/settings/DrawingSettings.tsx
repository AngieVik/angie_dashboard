import { useState, type CSSProperties, type ComponentType, type ReactNode } from 'react'
import { ALargeSmall, GitCommitHorizontal, Opacity as OpacityIcon, PaintBucket } from 'lucide-react'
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
import { BOARD_SCALE_MAX, BOARD_SCALE_MIN, GRID_OPACITY_MIN, GRID_SPACING_MAX, GRID_SPACING_MIN, GRID_TEXT_MAX, GRID_TEXT_MIN, GRID_UNITS, GRID_WIDTH_MAX, GRID_WIDTH_MIN,
  SELECTION_OPACITY_MIN, gridUnit, type BoardGrid, type GridUnit } from './drawingPreferences'
import type { SettingsStore } from './settingsStore'
import styles from './settings.module.css'

type Snapshot = ReturnType<SettingsStore['getSnapshot']>
const blocked = (settings: Snapshot) => !settings.ready || settings.loading || settings.saving

// Button that opens a slider to its right (opacity: overlay icon and translucent panel; width: line icon; size: letter icon).
function SliderButton({ title, value, min, max, step, unit, icon: Icon, opacity = false, disabled, onChange }: {
  title: string; value: number; min: number; max: number; step: number; unit: string; icon: ComponentType<{ 'aria-hidden'?: boolean }>
  opacity?: boolean; disabled: boolean; onChange: (value: number) => void
}) {
  const text = `${value}${unit}`
  return <Popover>
    <PopoverTrigger asChild><Button aria-label={'Abrir deslizador: ' + title} title={title} disabled={disabled}><Icon aria-hidden /></Button></PopoverTrigger>
    <PopoverContent compact translucent={opacity} hideWhenDetached side="right" aria-label={title}
      style={opacity ? { '--overlay-opacity': value + '%' } as CSSProperties : undefined}>
      <Slider label={title} min={min} max={max} step={step} value={value} valueText={text} disabled={disabled} onValueChange={onChange} />
      <PointerFeedback value={value} text={text} />
    </PopoverContent>
  </Popover>
}
const OpacityButton = ({ title, value, min, disabled, onChange }: { title: string; value: number; min: number; disabled: boolean; onChange: (value: number) => void }) =>
  <SliderButton title={title} icon={OpacityIcon} opacity min={min} max={100} step={5} unit=" %" value={value} disabled={disabled} onChange={onChange} />

// Colour button.
function ColorButton({ title, color, disabled, apply }: { title: string; color: string; disabled: boolean; apply: (color: string) => void }) {
  const [open, setOpen] = useState(false)
  return <Popover open={open && !disabled} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button disabled={disabled} aria-label={title} title={title}><InkPaletteIcon color={color} icon={PaintBucket} /></Button></PopoverTrigger>
    <PopoverContent hideWhenDetached side="bottom" aria-label={title} className={drawingStyles.palette}>
      <DrawingColorPicker value={color} disabled={disabled} apply={value => { apply(value); setOpen(false) }} />
    </PopoverContent>
  </Popover>
}

const Row = ({ title, children }: { title: string; children: ReactNode }) => <div className={styles.settingRow}><span>{title}</span>{children}</div>
const Shown = ({ title, checked, disabled, change }: { title: string; checked: boolean; disabled: boolean; change: (checked: boolean) => void }) =>
  <Checkbox aria-label={title} title={title} checked={checked} disabled={disabled} onCheckedChange={value => change(value === true)} />

// Opacity of the selection mark of Pizarra or Plano operativo.
export function SelectionOpacitySetting({ store, module, settings }: { store: SettingsStore; module: 'board' | 'plan'; settings: Snapshot }) {
  const drawing = settings.settings.drawing
  return <Row title="Opacidad del marco selector">
    <OpacityButton title="Opacidad del marco selector" min={SELECTION_OPACITY_MIN} value={drawing.selectionOpacity[module]} disabled={blocked(settings)}
      onChange={value => { void store.updateDrawing({ ...drawing, selectionOpacity: { ...drawing.selectionOpacity, [module]: value } }) }} />
  </Row>
}

// Background colour of the Pizarra, for every UIBoard.
export function BoardBackgroundSetting({ store, settings }: { store: SettingsStore; settings: Snapshot }) {
  const drawing = settings.settings.drawing
  return <Row title="Color de fondo"><ColorButton title="Color de fondo" color={drawing.boardBackground ?? tokenColor('--color-default-board-background')} disabled={blocked(settings)}
    apply={value => { void store.updateDrawing({ ...drawing, boardBackground: value }) }} /></Row>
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
  return <span className={styles.gridSpacing}>
    <span>{axis}</span>
    <Input type="number" inputMode="decimal" min={0} step="any" aria-label={`Separación ${axis} de la malla`} disabled={disabled}
      value={draft ?? shown} onChange={event => setDraft(event.target.value)} onBlur={() => commit()} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit() }
        if (event.key === 'Escape' && draft !== null) { event.preventDefault(); event.stopPropagation(); setDraft(null) }
      }} />
    <Select aria-label={`Unidad de la separación ${axis}`} disabled={disabled} value={unit} options={[{ value: 'mm', label: 'mm' }, { value: 'cm', label: 'cm' }, { value: 'm', label: 'm' }]}
      onValueChange={value => { if (value === 'mm' || value === 'cm' || value === 'm') { setUnit(value); commit(draft ?? String(shown), value) } }} />
  </span>
}

// Pizarra mesh in three rows (lines, axes, coordinates) with the gaps under the lines; separator lines between groups.
export function BoardGridSetting({ store, settings }: { store: SettingsStore; settings: Snapshot }) {
  const drawing = settings.settings.drawing, grid = drawing.boardGrid
  const disabled = blocked(settings)
  const update = (patch: Partial<BoardGrid>) => { if (!disabled) void store.updateDrawing({ ...drawing, boardGrid: { ...grid, ...patch } }) }
  const axes = (patch: Partial<BoardGrid['axes']>) => update({ axes: { ...grid.axes, ...patch } })
  const text = (patch: Partial<BoardGrid['text']>) => update({ text: { ...grid.text, ...patch } })
  const width = (title: string, value: number, change: (width: number) => void) =>
    <SliderButton title={title} icon={GitCommitHorizontal} min={GRID_WIDTH_MIN} max={GRID_WIDTH_MAX} step={1} unit=" px" value={value} disabled={disabled} onChange={change} />
  return <>
    <Row title="Malla">
      <Shown title="Mostrar malla" checked={grid.visible} disabled={disabled} change={visible => update({ visible })} />
      {width('Grosor de la malla', grid.width, width => update({ width }))}
      <ColorButton title="Color de la malla" color={grid.color ?? tokenColor('--color-board-grid')} disabled={disabled} apply={color => update({ color })} />
      <OpacityButton title="Opacidad de la malla" min={GRID_OPACITY_MIN} value={grid.opacity} disabled={disabled} onChange={opacity => update({ opacity })} />
    </Row>
    <Row title="Separación">
      <GridSpacing axis="X" meters={grid.spacing.x} disabled={disabled} save={x => update({ spacing: { ...grid.spacing, x } })} />
      <GridSpacing axis="Y" meters={grid.spacing.y} disabled={disabled} save={y => update({ spacing: { ...grid.spacing, y } })} />
    </Row>
    <hr className={styles.settingSeparator} />
    <Row title="Ejes">
      <Shown title="Mostrar ejes" checked={grid.axes.visible} disabled={disabled} change={visible => axes({ visible })} />
      {width('Grosor de los ejes', grid.axes.width, width => axes({ width }))}
      <ColorButton title="Color de los ejes" color={grid.axes.color ?? tokenColor('--color-board-grid-axis')} disabled={disabled} apply={color => axes({ color })} />
      <OpacityButton title="Opacidad de los ejes" min={GRID_OPACITY_MIN} value={grid.axes.opacity} disabled={disabled} onChange={opacity => axes({ opacity })} />
    </Row>
    <hr className={styles.settingSeparator} />
    <Row title="Coordenadas">
      <Shown title="Mostrar coordenadas" checked={grid.text.visible} disabled={disabled} change={visible => text({ visible })} />
      <SliderButton title="Tamaño de las coordenadas" icon={ALargeSmall} min={GRID_TEXT_MIN} max={GRID_TEXT_MAX} step={1} unit=" px" value={grid.text.size} disabled={disabled}
        onChange={size => text({ size })} />
      <ColorButton title="Color de las coordenadas" color={grid.text.color ?? tokenColor('--color-board-grid-text')} disabled={disabled} apply={color => text({ color })} />
      <OpacityButton title="Opacidad de las coordenadas" min={GRID_OPACITY_MIN} value={grid.text.opacity} disabled={disabled} onChange={opacity => text({ opacity })} />
    </Row>
    <hr className={styles.settingSeparator} />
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
    <span>Escala 1:N</span>
    <Input type="number" inputMode="decimal" min={BOARD_SCALE_MIN} max={BOARD_SCALE_MAX} step="any" aria-label="Escala de la Pizarra (1:N)" disabled={disabled}
      value={draft ?? drawing.boardScale} onChange={event => setDraft(event.target.value)} onBlur={commit} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit() }
        if (event.key === 'Escape' && draft !== null) { event.preventDefault(); event.stopPropagation(); setDraft(null) }
      }} />
  </div>
}

import { useEffect, useRef, useState, type CSSProperties, type ComponentType, type ReactNode } from 'react'
import { ALargeSmall, GitCommitHorizontal, Opacity as OpacityIcon, PaintBucket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Slider } from '@/components/ui/slider'
import { InkPaletteIcon } from '@/components/InkPaletteIcon'
import { PointerFeedback } from '@/layout/ZoomFeedback'
import { DrawingColorPicker } from '../drawing/DrawingColorPicker'
import drawingStyles from '../drawing/drawing.module.css'
import { tokenColor } from '@/styles/tokenColors'
import { BOARD_SCALE_MAX, BOARD_SCALE_MIN, GRID_CADENCES, GRID_OPACITY_MIN, GRID_SPACING_MAX, GRID_SPACING_MIN, GRID_TEXT_MAX, GRID_TEXT_MIN, GRID_UNITS, GRID_WIDTH_MAX, GRID_WIDTH_MIN,
  SELECTION_OPACITY_MIN, type BoardGrid, type CanvasColors, type GridCadence, type GridUnit } from './drawingPreferences'
import { CANVAS_TOKENS } from '../drawing/canvasColors'
import type { SettingsStore } from './settingsStore'
import { PIN_SIZE_BOUNDS, type SizeLimits } from '../elements/pinSize'
import type { PinPreferences, PinSurface } from './pinPreferences'
import styles from './settings.module.css'

type Snapshot = ReturnType<SettingsStore['getSnapshot']>
const blocked = (settings: Snapshot) => !settings.ready || settings.loading || settings.saving

// Button that opens a slider to its right (opacity: overlay icon and translucent panel; width: line icon; size: letter icon).
function SliderButton({ title, value, min, max, step, unit, icon: Icon, opacity = false, disabled, onChange }: {
  title: string; value: number; min: number; max: number; step: number; unit: string; icon: ComponentType<{ 'aria-hidden'?: boolean }>
  opacity?: boolean; disabled: boolean; onChange: (value: number) => void
}) {
  // While dragging, the slider follows the pointer at once and the setting (which redraws the canvases) once per frame.
  const [dragged, setDragged] = useState<number | null>(null)
  const frame = useRef(0), latest = useRef(onChange)
  useEffect(() => { latest.current = onChange })
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const shown = dragged ?? value
  function change(next: number) {
    setDragged(next)
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => latest.current(next))
  }
  function commit() {
    cancelAnimationFrame(frame.current)
    if (dragged !== null && dragged !== value) latest.current(dragged)
    setDragged(null)
  }
  const text = `${shown}${unit}`
  return <Popover onOpenChange={open => { if (!open) commit() }}>
    <PopoverTrigger asChild><Button aria-label={'Abrir deslizador: ' + title} title={title} disabled={disabled}><Icon aria-hidden /></Button></PopoverTrigger>
    <PopoverContent compact translucent={opacity} hideWhenDetached side="right" aria-label={title}
      style={opacity ? { '--overlay-opacity': shown + '%' } as CSSProperties : undefined}>
      <Slider label={title} min={min} max={max} step={step} value={shown} valueText={text} disabled={disabled} onValueChange={change} onValueCommit={commit} />
      <PointerFeedback value={shown} text={text} />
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
      <DrawingColorPicker value={color} disabled={disabled} apply={value => apply(value)} />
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

// Colours of the canvas marks (selection, nodes, their outline, curve handles), shared by Pizarra and Plano operativo.
export function CanvasColorsSetting({ store, settings }: { store: SettingsStore; settings: Snapshot }) {
  const drawing = settings.settings.drawing, disabled = blocked(settings)
  const save = (key: keyof CanvasColors, patch: Partial<CanvasColors[keyof CanvasColors]>) => { void store.updateDrawing({ ...drawing, canvas: { ...drawing.canvas, [key]: { ...drawing.canvas[key], ...patch } } }) }
  const rows: [keyof CanvasColors, string][] = [['selection', 'Color de selección'], ['node', 'Color de nodos'], ['outline', 'Borde de nodos'], ['handle', 'Color de tiradores']]
  return <>{rows.map(([key, title]) => <Row key={key} title={title}>
    <ColorButton title={title} color={drawing.canvas[key].color ?? tokenColor(CANVAS_TOKENS[key])} disabled={disabled} apply={color => save(key, { color })} />
    <OpacityButton title={'Opacidad: ' + title.toLowerCase()} min={GRID_OPACITY_MIN} value={drawing.canvas[key].opacity} disabled={disabled} onChange={opacity => save(key, { opacity })} />
  </Row>)}</>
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
function GridSpacing({ axis, meters, unit, disabled, save }: { axis: 'X' | 'Y'; meters: number; unit: GridUnit; disabled: boolean; save: (meters: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = Number((meters / GRID_UNITS[unit]).toPrecision(6))
  function apply(text: string | null, to = unit) {
    const value = Number(text?.replace(',', '.') ?? shown) * GRID_UNITS[to]
    if (Number.isFinite(value) && value >= GRID_SPACING_MIN && value <= GRID_SPACING_MAX && value !== meters) save(value)
  }
  function commit(text = draft) { setDraft(null); apply(text) }
  return <span className={styles.gridSpacing}>
    <span>{axis}</span>
    <Input type="number" inputMode="decimal" min={0} step="any" aria-label={`Separación ${axis} de la malla`} disabled={disabled}
      value={draft ?? shown} onChange={event => { setDraft(event.target.value); apply(event.target.value) }} onBlur={() => commit()} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit() }
        if (event.key === 'Escape' && draft !== null) { event.preventDefault(); event.stopPropagation(); setDraft(null) }
      }} />
    <span>{unit}</span>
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
      <GridSpacing axis="X" meters={grid.spacing.x} unit={drawing.boardUnit} disabled={disabled} save={x => update({ spacing: { ...grid.spacing, x } })} />
      <GridSpacing axis="Y" meters={grid.spacing.y} unit={drawing.boardUnit} disabled={disabled} save={y => update({ spacing: { ...grid.spacing, y } })} />
    </Row>
    {/* Nothing chosen: every line. Ocultar 1/N leaves each N-th line; Remarcar draws each N-th in its own colour. Clicking the chosen option clears it.
        Two rows alike: the second one hides or marks other lines. */}
    {(['cadence', 'cadence2'] as const).map((key, row) => {
      const value = grid[key], set = (patch: Partial<GridCadence>) => update({ [key]: { ...value, ...patch } })
      return <Row key={key} title={row ? 'Cadencia 2' : 'Cadencia'}>
        <RadioGroup className={`${styles.unitOptions} ${styles.cadenceOptions}`} aria-label={row ? 'Segunda cadencia de la malla' : 'Cadencia de la malla'} disabled={disabled} value={value.step === null ? '' : String(value.step)}
          onValueChange={v => { const step = GRID_CADENCES.find(c => String(c) === v); if (step) set({ step }) }}>
          {GRID_CADENCES.map(step => <label key={step}><RadioGroupItem value={String(step)} onClick={() => { if (value.step === step) set({ step: null }) }} />1/{step}</label>)}
        </RadioGroup>
        <RadioGroup className={`${styles.unitOptions} ${styles.cadenceOptions}`} aria-label={row ? 'Líneas de la segunda cadencia' : 'Líneas de la cadencia'} disabled={disabled} value={value.mode ?? ''}
          onValueChange={v => { if (v === 'hide' || v === 'mark') set({ mode: v }) }}>
          <label><RadioGroupItem value="hide" onClick={() => { if (value.mode === 'hide') set({ mode: null }) }} />Ocultar</label>
          <label><RadioGroupItem value="mark" onClick={() => { if (value.mode === 'mark') set({ mode: null }) }} />Remarcar</label>
        </RadioGroup>
        <ColorButton title="Color de las líneas remarcadas" color={value.color ?? grid.color ?? tokenColor('--color-board-grid')} disabled={disabled || value.mode !== 'mark'} apply={color => set({ color })} />
        <OpacityButton title="Opacidad de las líneas remarcadas" min={GRID_OPACITY_MIN} value={value.opacity} disabled={disabled || value.mode !== 'mark'} onChange={opacity => set({ opacity })} />
      </Row>
    })}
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
  // Every valid value applies while typing; leaving the field drops an invalid draft.
  function apply(text: string | null) {
    const value = Number(text?.replace(',', '.'))
    if (text !== null && Number.isFinite(value) && value >= BOARD_SCALE_MIN && value <= BOARD_SCALE_MAX && value !== drawing.boardScale && !disabled)
      void store.updateDrawing({ ...drawing, boardScale: value })
  }
  function commit() { apply(draft); setDraft(null) }
  return <div className={styles.settingRow}>
    <span>Escala 1:N</span>
    <Input type="number" inputMode="decimal" min={BOARD_SCALE_MIN} max={BOARD_SCALE_MAX} step="any" aria-label="Escala de la Pizarra (1:N)" disabled={disabled}
      value={draft ?? drawing.boardScale} onChange={event => { setDraft(event.target.value); apply(event.target.value) }} onBlur={commit} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit() }
        if (event.key === 'Escape' && draft !== null) { event.preventDefault(); event.stopPropagation(); setDraft(null) }
      }} />
  </div>
}

// The Pizarra's unit: mesh gaps and coordinates, ruler, the unit button and pin sizes.
export function BoardUnitSetting({ store, settings }: { store: SettingsStore; settings: Snapshot }) {
  const drawing = settings.settings.drawing
  const disabled = blocked(settings)
  return <div className={styles.settingRow}>
    <span>Unidad</span>
    <RadioGroup className={styles.unitOptions} aria-label="Unidad de la Pizarra" disabled={disabled} value={drawing.boardUnit}
      onValueChange={value => { if (!disabled && (value === 'mm' || value === 'cm' || value === 'm')) void store.updateDrawing({ ...drawing, boardUnit: value }) }}>
      {(['mm', 'cm', 'm'] as const).map(unit => <label key={unit}><RadioGroupItem value={unit} />{unit}</label>)}
    </RadioGroup>
  </div>
}

// Number field in a unit: every valid value applies while typing; leaving the field or Esc drops an invalid draft.
function NumberField({ label, value, factor, disabled, valid, save }: {
  label: string; value: number; factor: number; disabled: boolean; valid: (value: number) => boolean; save: (value: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = Number((value / factor).toPrecision(6))
  function apply(text: string | null) {
    const next = Number(text?.replace(',', '.')) * factor
    if (text !== null && text.trim() !== '' && Number.isFinite(next) && next !== value && valid(next) && !disabled) save(next)
  }
  function commit() { apply(draft); setDraft(null) }
  return <Input type="number" inputMode="decimal" min={0} step="any" aria-label={label} title={label} disabled={disabled}
    value={draft ?? shown} onChange={event => { setDraft(event.target.value); apply(event.target.value) }} onBlur={commit} onKeyDown={event => {
      if (event.key === 'Enter') { event.preventDefault(); commit() }
      if (event.key === 'Escape' && draft !== null) { event.preventDefault(); event.stopPropagation(); setDraft(null) }
    }} />
}

// Minimum and maximum of one size range; each stays inside the bounds and below/above the other.
function LimitsFields({ title, limits, bounds, factor, unit, disabled, save }: {
  title: string; limits: SizeLimits; bounds: SizeLimits; factor: number; unit: string; disabled: boolean; save: (limits: SizeLimits) => void
}) {
  return <Row title={title}>
    <span className={styles.gridSpacing}><span>mín.</span>
      <NumberField label={`${title}: mínimo`} value={limits.min} factor={factor} disabled={disabled} valid={min => min >= bounds.min && min < limits.max}
        save={min => save({ ...limits, min })} /></span>
    <span className={styles.gridSpacing}><span>máx.</span>
      <NumberField label={`${title}: máximo`} value={limits.max} factor={factor} disabled={disabled} valid={max => max <= bounds.max && max > limits.min}
        save={max => save({ ...limits, max })} /><span>{unit}</span></span>
  </Row>
}

// Pins of the Pizarra or the Plano: size when added (number plus unit/px switch) and the limits. The Pizarra shows metres in its unit.
export function PinSetting({ store, module, settings }: { store: SettingsStore; module: PinSurface; settings: Snapshot }) {
  const drawing = settings.settings.drawing, pins = drawing.pins[module]
  const disabled = blocked(settings)
  const unit = module === 'board' ? drawing.boardUnit : 'm', metres = module === 'board' ? GRID_UNITS[drawing.boardUnit] : 1
  const update = (patch: Partial<PinPreferences>) => { if (!disabled) void store.updateDrawing({ ...drawing, pins: { ...drawing.pins, [module]: { ...pins, ...patch } } }) }
  const initial = pins.initial, factor = initial.unit === 'world' ? metres : 1
  // The switch keeps the number and reads it in the other unit, inside that unit's limits.
  function switchUnit(next: typeof initial.unit) {
    if (next === initial.unit) return
    const range = pins[next], size = initial.size / factor * (next === 'world' ? metres : 1)
    update({ initial: { unit: next, size: Math.max(range.min, Math.min(range.max, size)) } })
  }
  return <>
    <Row title="Tamaño de pin nuevo">
      <NumberField label="Tamaño de pin nuevo" value={initial.size} factor={factor} disabled={disabled}
        valid={size => size >= pins[initial.unit].min && size <= pins[initial.unit].max} save={size => update({ initial: { ...initial, size } })} />
      <span className={styles.unitSwitch} role="group" aria-label="Unidad del pin nuevo">
        <Button aria-pressed={initial.unit === 'world'} disabled={disabled} title={`Unidad: ${unit} a escala`} onClick={() => switchUnit('world')}>{unit}</Button>
        <Button aria-pressed={initial.unit === 'screen'} disabled={disabled} title="Unidad: píxeles de pantalla" onClick={() => switchUnit('screen')}>px</Button>
      </span>
    </Row>
    <LimitsFields title={`Límites en ${unit}`} limits={pins.world} bounds={PIN_SIZE_BOUNDS.world} factor={metres} unit={unit} disabled={disabled} save={world => update({ world })} />
    <LimitsFields title="Límites en px" limits={pins.screen} bounds={PIN_SIZE_BOUNDS.screen} factor={1} unit="px" disabled={disabled} save={screen => update({ screen })} />
    {module === 'plan' && <LimitsFields title="Tope en pantalla" limits={pins.shown} bounds={PIN_SIZE_BOUNDS.screen} factor={1} unit="px" disabled={disabled}
      save={shown => update({ shown })} />}
    <hr className={styles.settingSeparator} />
  </>
}

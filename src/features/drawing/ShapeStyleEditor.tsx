import { useState, type ReactNode } from 'react'
import { PaintBucket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { DrawingShape } from '@/domain/document/types'
import { DrawingColorPicker } from './DrawingColorPicker'
import { InkPaletteIcon } from '@/components/InkPaletteIcon'
import { Select } from '@/components/ui/select'
import { arrowed, arrowHeads, dashCap, dashPattern, DEFAULT_FILL_OPACITY, fillable, trimmedForArrows, withStyle, type ShapeArrows, type ShapeMarker } from './shapeStyle'
import styles from './drawing.module.css'

// Guiones (Angie, 14-12, like Inkscape's list): patterns of dash and gap lengths in line widths, in two columns.
// 'dash' and 'dot' are the old ones (still on saved figures).
const DASHES = ['', '1 1', '1 2', '1 3', '1 4', '1 6', '1 8', 'dot', '2 2', '3 2', '4 2', '4 4', '6 3', '8 4', '12 4', '16 6',
  'dash', '4 2 1 2', '8 3 1 3', '8 3 3 3', '8 2 1 2 1 2', '12 3 1 3 1 3', '6 2 2 2', '16 4 4 4']
const dashName = (dash: string) => !dash ? 'Continuo' : dash === 'dash' ? 'Discontinuo' : dash === 'dot' ? 'Puntos redondos'
  : (dash.split(' ').length > 2 ? 'Punto y raya ' : dash.startsWith('1 ') ? 'Puntos ' : 'Guiones ') + dash.replaceAll(' ', '·')
function DashPreview({ dash }: { dash: string }) {
  const pattern = dashPattern(dash || undefined, 2)
  return <svg viewBox="0 0 60 8" preserveAspectRatio="none" aria-hidden="true">
    <path d="M2 4H58" stroke="currentColor" strokeWidth="2" fill="none" strokeDasharray={pattern?.join(' ')} strokeLinecap={dashCap(dash || undefined)} />
  </svg>
}
// Marcadores: the shape (rows) at the start, the end or both (columns); «Sin marcadores» takes the first row.
const MARKERS: { value: ShapeMarker | undefined; name: string }[] = [{ value: undefined, name: 'Flecha' }, { value: 'barbed', name: 'Flecha con muesca' },
  { value: 'dot', name: 'Punto' }, { value: 'square', name: 'Cuadrado' }, { value: 'diamond', name: 'Rombo' }, { value: 'bar', name: 'Barra' }]
const ENDS: { value: ShapeArrows; name: string }[] = [{ value: 'start', name: 'al inicio' }, { value: 'end', name: 'al final' }, { value: 'both', name: 'en los dos extremos' }]
function MarkerPreview({ marker, arrows }: { marker?: ShapeMarker; arrows?: ShapeArrows }) {
  const points = [{ x: 8, y: 6 }, { x: 52, y: 6 }], heads = arrowHeads(points, arrows, 1.5, marker), line = trimmedForArrows(points, arrows, 1.5, marker)
  return <svg viewBox="0 0 60 12" aria-hidden="true">
    <path d={`M${line[0]!.x} 6H${line[1]!.x}`} stroke="currentColor" strokeWidth="1.5" fill="none" />
    {heads.map((head, i) => <polygon key={i} points={head.map(q => q.x + ',' + q.y).join(' ')} fill="currentColor" />)}
  </svg>
}
const markerKey = (s: Pick<DrawingShape, 'arrows' | 'marker'>) => s.arrows ? (s.marker ?? 'arrow') + ':' + s.arrows : 'none'
const restyled = (shapes: DrawingShape[], targets: DrawingShape[], patch: Parameters<typeof withStyle>[1]) => {
  const ids = new Set(targets.map(s => s.id))
  return shapes.map(s => ids.has(s.id) ? withStyle(s, patch) : s)
}

/** Edición of the look of the chosen figures: fill and its opacity (closed figures) and border.
 * The fill's colour and opacity share one picker; each change is saved as one step when let go. */
export function ShapeStyleEditor({ shapes, chosen, change, preview, ink }: {
  shapes: DrawingShape[]; chosen: DrawingShape[]
  /** Border buttons (colour with opacity, width), after the fill in the same group. */
  ink?: ReactNode
  change: (shapes: DrawingShape[]) => boolean
  /** Shows the figures as they would be without saving (null: as saved), while the opacity slider moves. */
  preview: (shapes: DrawingShape[] | null) => void
}) {
  const [palette, setPalette] = useState(false)
  const closed = chosen.filter(fillable), first = closed[0], filled = closed.find(s => s.fill)
  // A fill with no opacity saved is opaque (100 % is not saved); without fill, a new one starts at the default.
  const fillOpacity = filled ? filled.fillOpacity ?? 1 : DEFAULT_FILL_OPACITY, fillColor = filled?.fill ?? first?.color ?? '#FFFFFF'
  // Color y grosor (Angie, 14-12): fill bucket (with its colour, as elsewhere), border palette and width, side by side.
  return <div className={styles.buttonGroup} role="group" aria-label="Color y grosor">
    <Popover open={palette} onOpenChange={setPalette}>
      <PopoverTrigger asChild><Button disabled={!first} aria-label="Color de relleno" title="Color de relleno" aria-pressed={!!filled}><InkPaletteIcon color={filled?.fill ?? 'transparent'} icon={PaintBucket} /></Button></PopoverTrigger>
      <PopoverContent className={styles.palette}>
        {/* Colour and opacity of the fill in one picker; each change applies at once. */}
        <DrawingColorPicker key={(first?.id ?? '') + (filled?.fill ?? '')} value={filled?.fill ?? first?.color ?? '#FFFFFF'} disabled={false}
          apply={fill => change(restyled(shapes, closed, { fill, fillOpacity }))}
          opacity={fillOpacity} applyOpacity={next => { preview(null); change(restyled(shapes, closed, { fill: fillColor, fillOpacity: next })) }}
          previewOpacity={next => preview(restyled(shapes, closed, { fill: fillColor, fillOpacity: next }))} />
        <Button disabled={!filled} onClick={() => { change(restyled(shapes, closed, { fill: undefined })); setPalette(false) }}>Sin relleno</Button>
      </PopoverContent>
    </Popover>
    {ink}
  </div>
}

/** Third row of «Herramientas» (Angie, 1-1): Guiones and Marcadores of the chosen figures, one list each with drawings of every
 * choice; mixed values show «—». Always in view, disabled when they do not apply. */
export function LineStyleLists({ shapes, chosen, change, blocked }: {
  shapes: DrawingShape[]; chosen: DrawingShape[]; change: (shapes: DrawingShape[]) => boolean; blocked: boolean
}) {
  const open = chosen.filter(arrowed)
  // The value all the chosen figures share, or «—» when they differ.
  const shared = (values: string[]) => values.length && values.every(v => v === values[0]) ? values[0]! : '—'
  const dashValue = shared(chosen.map(s => s.dash || 'solid')), markerValue = shared(open.map(markerKey))
  return <div className={styles.styleLists}>
    <Select className={styles.styleList} columns={2} aria-label="Guiones" title="Guiones" disabled={blocked || !chosen.length} value={dashValue}
      options={DASHES.map(dash => ({ value: dash || 'solid', label: dashName(dash), preview: <DashPreview dash={dash} /> }))}
      onValueChange={value => change(restyled(shapes, chosen, { dash: value === 'solid' ? undefined : value }))} />
    <Select className={styles.styleList} columns={3} aria-label="Marcadores" title="Marcadores" disabled={blocked || !open.length} value={markerValue}
      options={[{ value: 'none', label: 'Sin marcadores', preview: <MarkerPreview />, wide: true },
        ...MARKERS.flatMap(m => ENDS.map(end => ({ value: (m.value ?? 'arrow') + ':' + end.value, label: m.name + ' ' + end.name, preview: <MarkerPreview marker={m.value} arrows={end.value} /> })))]}
      onValueChange={value => {
        const [marker, arrows] = value === 'none' ? [] : value.split(':') as [string, ShapeArrows]
        change(restyled(shapes, open, { arrows, marker: marker === 'arrow' ? undefined : marker as ShapeMarker }))
      }} />
  </div>
}

import { useState, type ReactNode, type SVGProps } from 'react'
import { Minus, MoveHorizontal, MoveLeft, MoveRight, PaintBucket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { DrawingShape } from '@/domain/document/types'
import { DrawingColorPicker } from './DrawingColorPicker'
import { arrowed, DEFAULT_FILL_OPACITY, fillable, withStyle, type ShapeArrows, type ShapeDash } from './shapeStyle'
import styles from './drawing.module.css'

// Line icons in the style of the interface ones (24 px box, line 2).
function LineIcon({ pattern, ...props }: SVGProps<SVGSVGElement> & { pattern?: string }) {
  return <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap={pattern === 'dot' ? 'round' : 'butt'} {...props}>
    <path d="M3 12h18" strokeDasharray={pattern === 'dash' ? '5 3' : pattern === 'dot' ? '0.01 4' : undefined} />
  </svg>
}
const DASHES: { value: ShapeDash | undefined; name: string }[] = [
  { value: undefined, name: 'Trazo continuo' }, { value: 'dash', name: 'Trazo discontinuo' }, { value: 'dot', name: 'Trazo de puntos' }]
const ARROWS: { value: ShapeArrows | undefined; name: string; icon: typeof Minus }[] = [
  { value: undefined, name: 'Sin flechas', icon: Minus }, { value: 'start', name: 'Flecha al inicio', icon: MoveLeft },
  { value: 'end', name: 'Flecha al final', icon: MoveRight }, { value: 'both', name: 'Flechas en los dos extremos', icon: MoveHorizontal }]

/** Edición of the look of the chosen figures: fill and its opacity (closed figures), dash and arrow heads (open lines).
 * The fill's colour and opacity share one picker; each change is saved as one step when let go. */
export function ShapeStyleEditor({ shapes, chosen, change, preview, ink }: {
  shapes: DrawingShape[]; chosen: DrawingShape[]
  /** Trazo (colour, opacity and width), shown just under Relleno. */
  ink?: ReactNode
  change: (shapes: DrawingShape[]) => boolean
  /** Shows the figures as they would be without saving (null: as saved), while the opacity slider moves. */
  preview: (shapes: DrawingShape[] | null) => void
}) {
  const [palette, setPalette] = useState(false)
  const closed = chosen.filter(fillable), open = chosen.filter(arrowed), first = closed[0], filled = closed.find(s => s.fill)
  // A fill with no opacity saved is opaque (100 % is not saved); without fill, a new one starts at the default.
  const fillOpacity = filled ? filled.fillOpacity ?? 1 : DEFAULT_FILL_OPACITY, fillColor = filled?.fill ?? first?.color ?? '#FFFFFF'
  const restyle = (targets: DrawingShape[], patch: Parameters<typeof withStyle>[1]) => {
    const ids = new Set(targets.map(s => s.id))
    return shapes.map(s => ids.has(s.id) ? withStyle(s, patch) : s)
  }
  const same = <K extends 'dash' | 'arrows'>(list: DrawingShape[], key: K, value: DrawingShape[K]) => list.length > 0 && list.every(s => s[key] === value)
  return <>
    <div className={styles.actions} role="group" aria-label="Relleno">
      <Popover open={palette} onOpenChange={setPalette}>
        <PopoverTrigger asChild><Button disabled={!first} aria-label="Color de relleno" title="Color de relleno" aria-pressed={!!filled}><PaintBucket aria-hidden /></Button></PopoverTrigger>
        <PopoverContent className={styles.palette}>
          {/* Colour and opacity of the fill in one picker; each change applies at once. */}
          <DrawingColorPicker key={(first?.id ?? '') + (filled?.fill ?? '')} value={filled?.fill ?? first?.color ?? '#FFFFFF'} disabled={false}
            apply={fill => change(restyle(closed, { fill, fillOpacity }))}
            opacity={fillOpacity} applyOpacity={next => { preview(null); change(restyle(closed, { fill: fillColor, fillOpacity: next })) }}
            previewOpacity={next => preview(restyle(closed, { fill: fillColor, fillOpacity: next }))} />
          <Button disabled={!filled} onClick={() => { change(restyle(closed, { fill: undefined })); setPalette(false) }}>Sin relleno</Button>
        </PopoverContent>
      </Popover>
    </div>
    {ink}
    <div className={styles.actions} role="group" aria-label="Tipo de trazo">
      {DASHES.map(d => <Button key={d.name} disabled={!chosen.length} aria-label={d.name} title={d.name} aria-pressed={same(chosen, 'dash', d.value)}
        onClick={() => change(restyle(chosen, { dash: d.value }))}><LineIcon aria-hidden pattern={d.value} /></Button>)}
    </div>
    <div className={styles.actions} role="group" aria-label="Flechas">
      {ARROWS.map(a => <Button key={a.name} disabled={!open.length} aria-label={a.name} title={a.name} aria-pressed={same(open, 'arrows', a.value)}
        onClick={() => change(restyle(open, { arrows: a.value }))}><a.icon aria-hidden /></Button>)}
    </div>
  </>
}

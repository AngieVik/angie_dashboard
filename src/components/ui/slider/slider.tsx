import { Slider as Primitive } from 'radix-ui'
import styles from './slider.module.css'

export function Slider({ value, onValueChange, onValueCommit, min, max, step = 1, fineStep = step, stepOrigin = min, label, disabled = false, midpoint, logarithmic = false, valueText, orientation = 'horizontal', className = '' }: {
  value: number; onValueChange: (value: number) => void; onValueCommit?: () => void; min: number; max: number; step?: number; /** Step below `midpoint`. */ fineStep?: number; stepOrigin?: number; label: string; disabled?: boolean; midpoint?: number; /** The thumb moves by proportion, not by amount (`midpoint` then only marks the fine steps). */ logarithmic?: boolean; valueText?: string; orientation?: 'horizontal' | 'vertical'; className?: string
}) {
  const centered = logarithmic || midpoint !== undefined && midpoint > min && midpoint < max, middle = midpoint ?? min
  const position = logarithmic ? Math.log(value / min) / Math.log(max / min) * 100 : centered ? value <= middle ? (value - min) / (middle - min) * 50 : 50 + (value - middle) / (max - middle) * 50 : value
  function change(position: number) {
    const value = logarithmic ? min * (max / min) ** (position / 100) : centered ? position <= 50 ? min + position / 50 * (middle - min) : middle + (position - 50) / 50 * (max - middle) : position
    if (!centered) { onValueChange(value); return }
    const by = value < middle ? fineStep : step
    const snapped = value <= min ? min : value >= max ? max : stepOrigin + Math.round((value - stepOrigin) / by) * by
    onValueChange(Math.min(max, Math.max(min, snapped)))
  }
  return <Primitive.Root data-slot="slider" className={`${styles.base} ${className}`.trim()} value={[position]} onValueChange={values => change(values[0]!)} onValueCommit={() => onValueCommit?.()}
    min={centered ? 0 : min} max={centered ? 100 : max} step={centered ? .01 : step} disabled={disabled} orientation={orientation}
    onKeyDownCapture={event => {
      if (!centered || disabled) return
      const down = ['ArrowLeft', 'ArrowDown', 'PageDown'].includes(event.key)
      const increment = (value < middle || down && value === middle ? fineStep : step) * (event.shiftKey || event.key.startsWith('Page') ? 10 : 1)
      const next = event.key === 'Home' ? min : event.key === 'End' ? max
        : ['ArrowRight', 'ArrowUp', 'PageUp'].includes(event.key) ? value + increment
        : down ? value - increment : null
      if (next === null) return
      event.preventDefault()
      onValueChange(Math.min(max, Math.max(min, next)))
    }}>
    <Primitive.Track data-slot="slider-track" className={styles.track}><Primitive.Range data-slot="slider-range" className={styles.range} /></Primitive.Track>
    <Primitive.Thumb data-slot="slider-thumb" className={styles.thumb} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={valueText} />
  </Primitive.Root>
}

import { useEffect, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import type { FigureData, Guide } from './figureData'
import type { GuideStore } from './guideStore'
import { withPoint } from './measure'
import styles from './drawing.module.css'

/** Datos geométricos (Angie, 15-12) under the measures: one section per kind of data (the figure's own, then its box). Only in
 * the working view (Plumín and the other node tools); the Selector keeps the clean one. Each row shows its soft line on the
 * canvas while the pointer is on it, or after a touch (until touched again); the eye shows every line. Fixed height, so
 * nothing below moves; more rows scroll. */
export function FigureDataBlock({ data, work, guides }: { data: FigureData | null; work: boolean; guides?: GuideStore }) {
  const [hover, setHover] = useState<string | null>(null), [pinned, setPinned] = useState<string | null>(null), [all, setAll] = useState(false)
  const rows = data?.sections.flatMap(s => s.rows) ?? []
  const shown: Guide[] = !work ? [] : all ? rows.flatMap(r => r.guides ?? []) : rows.find(r => r.key === (hover ?? pinned))?.guides ?? []
  // The same line once (several rows draw the box).
  const unique = [...new Map(shown.map(g => [JSON.stringify(g), g])).values()]
  useEffect(() => { guides?.set(unique) })
  useEffect(() => () => guides?.set([]), [guides])
  return <div className={styles.figureData} role="group" aria-label="Datos geométricos">
    {!work ? <p className={styles.figureDataHint}>Más datos con el Plumín</p> : !data ? <p className={styles.figureDataHint}>—</p>
      : <table className={styles.measureTable}><tbody>
        {data.sections.map((section, i) => [
          <tr key={section.title} className={styles.dataTitle}><th scope="colgroup" colSpan={2}>{section.title}
            {i === 0 && <button type="button" className={styles.dataEye} aria-pressed={all} title={all ? 'Ocultar las líneas' : 'Mostrar todas las líneas'}
              aria-label={all ? 'Ocultar las líneas' : 'Mostrar todas las líneas'} onClick={() => setAll(value => !value)}>{all ? <Eye /> : <EyeOff />}</button>}</th></tr>,
          ...section.rows.map(row => {
            const key = row.key, active = Boolean(row.guides?.length) && (all || key === (hover ?? pinned))
            return <tr key={section.title + key} data-active={active || undefined} data-guide={row.guides?.length ? true : undefined}
              onPointerEnter={e => { if (e.pointerType === 'mouse' && row.guides?.length) setHover(key) }} onPointerLeave={() => setHover(null)}
              onClick={() => { if (row.guides?.length) setPinned(value => value === key ? null : key) }}>
              <th scope="row">{row.label}</th><td className={styles.measureRest}>{withPoint(row.value) || '—'}</td></tr>
          })])}
      </tbody></table>}
  </div>
}

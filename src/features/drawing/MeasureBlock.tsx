import type { ReactNode } from 'react'
import styles from './drawing.module.css'

/** Angie (14-12): the whole block with a decimal point, as the sides are listed (no thousands separator). */
const withPoint = (text: string) => text.replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2')

/** The measures of a figure or of the Regla, always in the same place and size, as a table (Angie, 15-12: so «Área» stays by
 * its value): «Tramos» with every side in one line (it wraps; more lines scroll), «Total» (or «Perímetro» when closed) and
 * «Área» in one row, and «Ángulos» with the angle at each vertex. */
export function MeasureBlock({ sides, total, closed, area, angles, children }: { sides: string; total: string; closed: boolean; area: string; angles: string; children?: ReactNode }) {
  return <div className={styles.figureMeasures} role="group" aria-label="Medidas">
    <table className={styles.measureTable}><tbody>
      <tr><th scope="row">Tramos</th><td colSpan={3}><div className={styles.measureSides}>{sides || '—'}</div></td></tr>
      <tr><th scope="row">{closed ? 'Perímetro' : 'Total'}</th><td>{withPoint(total) || '—'}</td><th scope="row">Área</th><td className={styles.measureRest}>{withPoint(area) || '—'}</td></tr>
      <tr><th scope="row">Ángulos</th><td colSpan={3}><div className={styles.measureSides}>{angles || '—'}</div></td></tr>
    </tbody></table>
    {children}
  </div>
}

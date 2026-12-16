import type { ReactNode } from 'react'
import { withPoint } from './measure'
import styles from './drawing.module.css'


/** The measures of a figure or of the Regla, always in the same place and size, as a table (Angie, 15-12: so «Área» stays by
 * its value): «Tramos» with every side in one line (it wraps; more lines scroll), «Total» (or «Perímetro» when closed) and
 * «Área» in one row, and «Ángulos» with the angle at each vertex. «Tramos (4)»: how many (Angie, 15-12). */
export function MeasureBlock({ sides, count = 0, total, closed, area, angles, children }: { sides: string; count?: number; total: string; closed: boolean; area: string; angles: string; children?: ReactNode }) {
  return <div className={styles.figureMeasures} role="group" aria-label="Medidas">
    <table className={styles.measureTable}><tbody>
      <tr><th scope="row">{count ? `Tramos (${count})` : 'Tramos'}</th><td colSpan={3}><div className={styles.measureSides}>{sides || '—'}</div></td></tr>
      <tr><th scope="row">{closed ? 'Perímetro' : 'Total'}</th><td>{withPoint(total) || '—'}</td><th scope="row">Área</th><td className={styles.measureRest}>{withPoint(area) || '—'}</td></tr>
      <tr><th scope="row">Ángulos</th><td colSpan={3}><div className={styles.measureSides}>{angles || '—'}</div></td></tr>
    </tbody></table>
    {children}
  </div>
}

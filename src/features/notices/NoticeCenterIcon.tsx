import { Siren } from 'lucide-react'
import styles from './noticeCenter.module.css'

/** Sirena del centro de notificaciones: más clara con notificaciones sin leer y luz azul encendida mientras haya incidencias activas. */
export function NoticeCenterIcon({ unread, active }: { unread: boolean; active: boolean }) {
  return <span className={styles.siren} data-active={active || undefined} data-unread={unread || undefined} aria-hidden="true">
    <Siren />
  </span>
}

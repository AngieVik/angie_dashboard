import { X } from 'lucide-react'
import { Button } from '../button'
import styles from './title-close.module.css'

/** Closing X right of a column group title, the size of the windows' one. */
export function TitleClose({ label, onClose, disabled }: { label: string; onClose: () => void; disabled?: boolean }) {
  return <Button data-slot="title-close" appearance="integrated" className={styles.close} aria-label={label} title={label} disabled={disabled} onClick={onClose}><X aria-hidden="true" /></Button>
}

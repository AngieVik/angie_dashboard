import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { noticeClock } from './noticeClock'
import type { FormatPreferences } from '../settings/formatPreferences'
import { NOTICE_LEVEL_LABELS } from './noticePreferences'
import type { IncidenceEntry, NoticeCenterSnapshot, NotificationEntry } from './noticeHistoryStore'
import styles from './noticeCenter.module.css'


export function NotificationItem({ entry, formats, fresh, onDismiss }: { entry: NotificationEntry; formats: FormatPreferences; fresh?: boolean; onDismiss?: () => void }) {
  return <li className={styles.item} data-fresh={fresh || undefined}>
    <div className={styles.itemHead}>
      <time dateTime={new Date(entry.at).toISOString()}>{noticeClock(entry.at, formats)}</time>
      <span>{NOTICE_LEVEL_LABELS[entry.level]}</span>
      {entry.count > 1 && <span aria-label={`Repetida ${entry.count} veces`}>×{entry.count}</span>}
      {onDismiss && <Button className={styles.dismiss} aria-label="Descartar notificación" title="Descartar" onClick={onDismiss}><X aria-hidden="true" /></Button>}
    </div>
    <p>{entry.detail ?? entry.message}</p>
  </li>
}

export function ResolvedItem({ entry, formats }: { entry: IncidenceEntry; formats: FormatPreferences }) {
  return <li className={styles.item}>
    <div className={styles.itemHead}>
      <time dateTime={new Date(entry.resolvedAt!).toISOString()}>{noticeClock(entry.resolvedAt!, formats)}</time>
      <span>Incidencia resuelta · {entry.title}</span>
    </div>
    <p>{entry.detail ?? entry.message}</p>
    <small className={styles.meta}>Activa de {noticeClock(entry.startedAt, formats)} a {noticeClock(entry.resolvedAt!, formats)}</small>
  </li>
}

/** Historial: notificaciones descartadas e incidencias resueltas, lo más reciente primero. */
export function NoticeHistoryList({ center, formats, empty }: { center: NoticeCenterSnapshot; formats: FormatPreferences; empty: string }) {
  const items = [...center.notifications.filter(entry => entry.state === 'dismissed').map(entry => ({ at: entry.dismissedAt ?? entry.at, item: <NotificationItem key={'n' + entry.id} entry={entry} formats={formats} /> })),
    ...center.incidences.filter(entry => entry.resolvedAt !== null).map(entry => ({ at: entry.resolvedAt!, item: <ResolvedItem key={'i' + entry.id} entry={entry} formats={formats} /> }))]
    .sort((a, b) => b.at - a.at).map(entry => entry.item)
  return items.length === 0 ? <p>{empty}</p> : <ol className={styles.items}>{items}</ol>
}

/** Lista de notificaciones con el mismo aspecto. */
export function NoticeItemList({ children }: { children: ReactNode }) { return <ol className={styles.items}>{children}</ol> }

/** «Activa desde las…» de una tarjeta de incidencia. */
export function IncidenceSince({ time }: { time: string }) { return <small className={styles.meta}>Activa desde las {time}</small> }

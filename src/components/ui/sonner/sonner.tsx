import { Toaster as SonnerToaster } from 'sonner'
import styles from './sonner.module.css'
import { NOTICE_DURATION_DEFAULT } from '@/features/notices/noticePreferences'

export function Toaster() {
  const offset = { bottom: 12, right: 12, left: 12 }
  return <SonnerToaster position="bottom-right" theme="dark" duration={NOTICE_DURATION_DEFAULT * 1000} visibleToasts={1} closeButton
    offset={offset} mobileOffset={offset} containerAriaLabel="Notificaciones"
    toastOptions={{ unstyled: true, classNames: {
      toast: styles.toast, title: styles.title, description: styles.description, content: styles.content, icon: styles.icon, error: styles.error, warning: styles.warning, closeButton: styles.close,
    } }} />
}

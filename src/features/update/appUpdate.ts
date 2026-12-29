/** Build time written by vite.config.ts in index.html: it tells one deploy from another. */
export const APP_VERSION = document.querySelector<HTMLMetaElement>('meta[name="app-version"]')?.content ?? ''

const VERSION_TIMEOUT_MS = 10_000, WORKER_CHECK_TIMEOUT_MS = 30_000, DOWNLOAD_TIMEOUT_MS = 300_000, ACTIVATION_TIMEOUT_MS = 10_000
const UPDATED_FROM = 'angie-dashboard.updated-from'
let applying = false

export type UpdateCheck = { status: 'current' } | { status: 'ready'; version: string } | { status: 'unreachable' } | { status: 'downloadFailed' }

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms) })]).finally(() => clearTimeout(timer))
}
async function publishedVersion(): Promise<string> {
  // The service worker leaves version.json out of its cache: this always asks the server.
  const response = await fetch('/version.json', { cache: 'no-store', signal: AbortSignal.timeout(VERSION_TIMEOUT_MS) })
  const value: unknown = response.ok ? await response.json() : null
  const version = value && typeof value === 'object' && 'version' in value ? value.version : null
  if (typeof version !== 'string' || version.length > 40 || Number.isNaN(Date.parse(version))) throw new Error('version')
  return version
}
function installed(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve, reject) => {
    const check = () => {
      if (worker.state === 'redundant') reject(new Error('redundant'))
      else if (worker.state !== 'installing' && worker.state !== 'parsed') resolve()
      else return
      worker.removeEventListener('statechange', check)
    }
    worker.addEventListener('statechange', check)
    check()
  })
}
async function serviceWorker() {
  return 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
}

/** Asks the server and downloads the new version whole, without touching the open page: a dropped connection changes nothing. */
export async function checkForUpdate(onDownload: () => void): Promise<UpdateCheck> {
  let version: string
  try { version = await publishedVersion() } catch { return { status: 'unreachable' } }
  const current = version === APP_VERSION
  try {
    const registration = await serviceWorker()
    if (registration) {
      await within(registration.update(), WORKER_CHECK_TIMEOUT_MS)
      if (registration.installing) {
        if (!current) onDownload()
        await within(installed(registration.installing), DOWNLOAD_TIMEOUT_MS)
      }
      // After Ctrl+F5 the page is the new one but the next reload would bring back the old: the new worker takes over now.
      if (current) registration.waiting?.postMessage({ type: 'SKIP_WAITING' })
    }
  } catch { if (!current) return { status: 'downloadFailed' } }
  return current ? { status: 'current' } : { status: 'ready', version }
}

/** The waiting worker takes over and the page reloads with the version already downloaded. */
export async function applyUpdate() {
  applying = true
  try { sessionStorage.setItem(UPDATED_FROM, APP_VERSION) } catch { /* Only the result notice is lost. */ }
  try {
    const waiting = (await serviceWorker())?.waiting
    if (waiting) {
      const changed = new Promise<void>(resolve => { navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }) })
      waiting.postMessage({ type: 'SKIP_WAITING' })
      await within(changed, ACTIVATION_TIMEOUT_MS)
    }
  } catch { /* The reload still brings whatever version is active; the notice afterwards tells which. */ }
  window.location.reload()
}

/** Result of the update that reloaded this page, once. */
export function takeUpdateResult(): 'updated' | 'failed' | null {
  try {
    const from = sessionStorage.getItem(UPDATED_FROM)
    if (from === null) return null
    sessionStorage.removeItem(UPDATED_FROM)
    return from === APP_VERSION ? 'failed' : 'updated'
  } catch { return null }
}

/** Another window updated the app: this one still runs the previous version. */
export function onUpdatedElsewhere(listener: () => void) {
  if (!('serviceWorker' in navigator)) return () => {}
  const workers = navigator.serviceWorker
  // The first install also takes control of the page, but there was no previous version.
  let controlled = workers.controller !== null
  const change = () => { if (controlled && !applying) listener(); controlled = true }
  workers.addEventListener('controllerchange', change)
  return () => workers.removeEventListener('controllerchange', change)
}

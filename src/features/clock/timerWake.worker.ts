// El navegador frena los temporizadores de una pestaña oculta hasta uno por minuto; los de un worker, no.
let timeout: ReturnType<typeof setTimeout> | undefined
self.onmessage = (event: MessageEvent<number | null>) => {
  clearTimeout(timeout)
  if (event.data !== null) timeout = setTimeout(() => { self.postMessage(0) }, event.data)
}

// Resolución de los módulos TypeScript de src/ para node --test sin dependencias: Node quita los tipos
// (type stripping) y este gancho añade lo que Vite resuelve solo: el alias «@/» y la extensión .ts.
import { existsSync } from 'node:fs'
import { URL, fileURLToPath, pathToFileURL } from 'node:url'

const source = new URL('../../src/', import.meta.url)

export async function resolve(specifier, context, nextResolve) {
  // Los recursos que Vite convierte en una dirección («…?url») no se cargan en las pruebas.
  if (specifier.endsWith('?url')) return { url: 'data:text/javascript,export default ""', shortCircuit: true }
  const base = specifier.startsWith('@/') ? new URL(specifier.slice(2), source)
    : (specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:') ? new URL(specifier, context.parentURL) : null
  if (base && !/\.[cm]?[jt]sx?$/.test(base.pathname)) {
    for (const ending of ['.ts', '/index.ts']) {
      const file = fileURLToPath(base) + ending
      if (existsSync(file)) return nextResolve(pathToFileURL(file).href, context)
    }
  }
  return nextResolve(base ? base.href : specifier, context)
}

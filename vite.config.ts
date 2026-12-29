import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import addFormats from 'ajv-formats'
import Ajv2020 from 'ajv/dist/2020.js'
import standaloneCode from 'ajv/dist/standalone/index.js'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, type Plugin } from 'vite'
import { codeInspectorPlugin } from 'code-inspector-plugin';

// The UIBoard schema is compiled here, not in the browser, where it held up every start (measured 25-12: about 0,4 s on a slow device).
const validatorId = 'virtual:uiboard-validator', schemaPath = fileURLToPath(new URL('./src/domain/document/schema/uiboard.schema.json', import.meta.url))
function uiboardValidator(): Plugin {
  return {
    name: 'uiboard-validator',
    resolveId: id => id === validatorId ? '\0' + validatorId : undefined,
    load(id) {
      if (id !== '\0' + validatorId) return
      this.addWatchFile(schemaPath)
      const ajv = new Ajv2020({ strict: true, allErrors: false, strictNumbers: true, coerceTypes: false, useDefaults: false, removeAdditional: false,
        ownProperties: true, code: { source: true, esm: true } })
      addFormats(ajv)
      const imports: string[] = []
      // Ajv writes its helpers as require(): they become imports. The dev server and the build wrap CommonJS differently, hence the check on default.
      const code = standaloneCode(ajv, ajv.compile(JSON.parse(readFileSync(schemaPath, 'utf8')) as object)).replace(/require\("([^"]+)"\)/g, (_, path: string) => {
        const n = imports.length
        imports.push(`import * as module${n} from ${JSON.stringify(path)}\nconst helper${n} = module${n}.default?.__esModule ? module${n}.default : module${n}`)
        return `helper${n}`
      })
      return imports.join('\n') + '\n' + code
    },
  }
}

// Tells one deploy from another. It goes in index.html, not in the code, so an update only downloads the files that changed;
// version.json, outside the service worker's cache, says which version is published.
const appVersion = new Date().toISOString().replace(/\.\d+/, '')
function appVersionFile(): Plugin {
  const json = JSON.stringify({ version: appVersion })
  return {
    name: 'app-version',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'app-version', content: appVersion }, injectTo: 'head' }],
    configureServer(server) {
      server.middlewares.use('/version.json', (_request, response) => { response.setHeader('Content-Type', 'application/json'); response.end(json) })
    },
    generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: json }) },
  }
}

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [
    codeInspectorPlugin({
      bundler: 'vite',
      editor: 'code', // Abre directamente en VS Code
    }),
    react(),
    uiboardValidator(),
    appVersionFile(),
    VitePWA({
      registerType: 'prompt',
      workbox: {
        // La versión nueva espera a Archivo › Actualizar (features/update) o a que se cierren todas las ventanas.
        skipWaiting: false,
        // Controla también la primera instalación; el hecho de reclamarla no elimina el tiempo de espera.
        clientsClaim: true,
        // .gsb: rejillas NTv2 del IGN para pasar de ED50 a ETRS89 (Coordenadas), también sin conexión.
        globPatterns: ['**/*.{js,css,html}', 'assets/*.{png,jpg,jpeg,svg,webp,avif,wasm,gsb}'],
        // La base de datos geográfica de zonas horarias sin conexión es un recurso WASM independiente de 4,3 MB.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Los recursos públicos reciben sus actualizaciones a través de includeAssets.
        // No incluyas la hoja de estilo de fuentes pública por segunda vez.
        globIgnores: ['assets/fonts/**'],
      },
      includeAssets: ['assets/pwa/*.png', 'assets/fonts/roboto-condensed/*', 'assets/pins/**/*.svg', 'assets/elements/icon_chincheta.png', 'assets/audio/alarm.mp3', 'assets/licenses/*'],
      manifest: {
        id: '/',
        name: 'Angie Dashboard',
        short_name: 'Angie',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#0C0D0E',
        background_color: '#0C0D0E',
        icons: [
          { src: '/assets/pwa/favicon-16.png', sizes: '16x16', type: 'image/png', purpose: 'any' },
          { src: '/assets/pwa/favicon-32.png', sizes: '32x32', type: 'image/png', purpose: 'any' },
          { src: '/assets/pwa/apple-touch-icon-180.png', sizes: '180x180', type: 'image/png', purpose: 'any' },
          { src: '/assets/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/assets/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/assets/pwa/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/assets/pwa/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // The document worker validates too.
  worker: { plugins: () => [uiboardValidator()] },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'ui', test: /node_modules[\\/](@radix-ui[\\/]|@floating-ui[\\/]|sonner[\\/])/ },
            { name: 'windows', test: /node_modules[\\/](react-grid-layout|react-draggable|react-resizable)[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'canvas', test: /node_modules[\\/](konva|react-konva|react-reconciler)[\\/]/ },
            { name: 'coordinates', test: /node_modules[\\/](proj4|mgrs|wkt-parser)[\\/]/ },
            { name: 'validation', test: /node_modules[\\/](ajv|ajv-formats|fast-uri|fast-deep-equal|json-schema-traverse|require-from-string)[\\/]/ },
            { name: 'storage', test: /node_modules[\\/]dexie[\\/]/ },
          ],
        },
      },
    },
  },
})

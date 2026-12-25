// Servidor de desarrollo con HTTPS para abrir la app desde la tablet por la red local.
// Por http:// el navegador bloquea funciones que la app necesita fuera de localhost.
import { X509Certificate } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Fuera de Git. El certificado se reutiliza para que la tablet no repita el aviso en cada arranque.
const certDir = path.join(root, '.vite', 'https')
const keyFile = path.join(certDir, 'key.pem')
const certFile = path.join(certDir, 'cert.pem')
// Fijo: el navegador separa los datos guardados por dirección y puerto.
const port = 5174
const dayMs = 86_400_000

// IP de la interfaz con salida a la red, sin adaptadores virtuales. Conectar un socket UDP no envía nada.
function lanAddress() {
  return new Promise((resolve, reject) => {
    const socket = createSocket('udp4')
    const fail = () => {
      socket.close()
      reject(new Error('El PC no tiene conexión a la red local.'))
    }
    socket.connect(9, '192.0.2.1', error => {
      if (error) return fail()
      const { address } = socket.address()
      socket.close()
      resolve(address)
    })
  })
}

function certificateIsValid(address) {
  try {
    const certificate = new X509Certificate(fs.readFileSync(certFile))
    return fs.existsSync(keyFile)
      && certificate.checkIP(address) !== undefined
      && Date.parse(certificate.validTo) > Date.now() + dayMs
  } catch {
    return false
  }
}

function openssl(args) {
  const options = { stdio: ['ignore', 'ignore', 'pipe'] }
  try {
    execFileSync('openssl', args, options)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    // Git para Windows incluye OpenSSL aunque no esté en el PATH.
    const gitCore = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim()
    execFileSync(path.resolve(gitCore, '../../bin/openssl'), args, options)
  }
}

function createCertificate(address) {
  fs.mkdirSync(certDir, { recursive: true })
  openssl([
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '825',
    '-keyout', keyFile, '-out', certFile,
    '-subj', '/CN=Angie Dashboard (desarrollo)',
    '-addext', `subjectAltName=IP:${address},IP:127.0.0.1,DNS:localhost`,
    '-addext', 'extendedKeyUsage=serverAuth',
  ])
}

try {
  const address = await lanAddress()
  if (!certificateIsValid(address)) createCertificate(address)
  const server = await createServer({
    root,
    // Caché propia: puede estar abierto a la vez que `npm run dev`.
    cacheDir: path.join(root, 'node_modules', '.vite-tablet'),
    server: {
      host: true,
      port,
      strictPort: true,
      https: { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) },
    },
  })
  await server.listen()
  process.stdout.write(`\nEn la tablet: https://${address}:${port}\n`)
} catch (error) {
  process.stderr.write(`No se ha podido arrancar: ${error.message}\n`)
  process.exit(1)
}

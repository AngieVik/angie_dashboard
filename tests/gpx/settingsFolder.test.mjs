import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSettingsFolderSync } from '../../src/features/settings/settingsFolderSync.ts'
import { emptySettings } from '../../src/features/settings/appSettings.ts'

const { File } = globalThis
// Carpeta en memoria con lo mínimo de File System Access.
function folder(id) {
  const map = new Map(), missing = () => { throw Object.assign(new Error('no está'), { name: 'NotFoundError' }) }
  const handle = { map, writes: 0, fail: false, async getFileHandle(key, { create } = {}) {
    if (handle.fail) throw new Error('disco')
    if (!map.has(key)) { if (!create) missing(); map.set(key, '') }
    return { getFile: async () => new File([map.get(key)], key),
      createWritable: async () => { let data; return { write: async value => { data = value }, close: async () => { handle.writes++; map.set(key, data) }, abort: async () => {} } } }
  } }
  return { id, handle, read: () => JSON.parse(map.get('ajustes.json')) }
}
let clock = Date.parse('2026-12-26T10:00:00.000Z')
const tick = () => new Date(clock += 1000).toISOString()

/** Un navegador con sus ajustes y su clave de enrutado. */
function browser(orsKey = '') {
  let record = null, current = null, snapshot = { ready: true, revision: null }, previewing = false
  const own = () => record?.settings ?? emptySettings()
  const sync = createSettingsFolderSync({
    repository: {
      loadShared: async () => ({ settings: own(), revision: record?.revision ?? null, savedAt: record?.savedAt ?? null, folders: record?.folders ?? [] }),
      async share(id, savedAt, expected, settings) {
        if ((record?.revision ?? null) !== expected) return false
        record = { settings: settings ?? record.settings, revision: settings ? (expected ?? 0) + 1 : expected, savedAt, folders: [id, ...record?.folders ?? []] }
        return true
      },
    },
    store: { getSnapshot: () => snapshot, previewing: () => previewing, reload: async () => { snapshot = { ready: true, revision: record?.revision ?? null } }, subscribe: () => () => {} },
    folder: () => current,
  })
  return { get step() { return own().zoomStep }, get key() { return own().routing.orsKey }, get shownRevision() { return snapshot.revision }, get revision() { return record?.revision ?? null },
    save(zoomStep, savedAt = tick()) { record = { settings: { ...own(), zoomStep, routing: { orsKey } }, revision: (record?.revision ?? 0) + 1, savedAt, folders: record?.folders ?? [] }; snapshot = { ready: true, revision: record.revision } },
    edit: value => { previewing = value }, connect: value => { current = value; return sync.sync() }, sync: () => sync.sync() }
}

test('carpeta sin ajustes: recibe los del navegador, sin la clave; sin nada guardado no se crea', async () => {
  const pc = browser('secreta'), f = folder('uno')
  await pc.connect(f); assert.equal(f.handle.map.size, 0)
  pc.save(15); await pc.sync()
  assert.equal(f.read().settings.zoomStep, 15); assert.equal(f.handle.map.get('ajustes.json').includes('secreta'), false); assert.equal('routing' in f.read().settings, false)
  await pc.sync(); assert.equal(f.handle.writes, 1)
})

test('ajustes de antes, sin hora de guardado: también pasan a la carpeta', async () => {
  const pc = browser(), f = folder('uno')
  pc.save(15, null); await pc.connect(f); assert.equal(f.read().settings.zoomStep, 15)
  await pc.sync(); assert.equal(f.handle.writes, 1)
})

test('primera conexión: valen los de la carpeta aunque sean más antiguos, y la clave local se queda', async () => {
  const pc = browser(), host = browser('mía'), f = folder('uno')
  pc.save(15); await pc.connect(f)
  host.save(20); await host.connect(f)
  assert.equal(host.step, 15); assert.equal(host.key, 'mía'); assert.equal(host.shownRevision, host.revision); assert.equal(f.handle.writes, 1)
})

test('después valen los últimos guardados, también los hechos sin permiso', async () => {
  const pc = browser(), host = browser(), f = folder('uno')
  pc.save(15); await pc.connect(f); await host.connect(f)
  await host.connect(null); pc.save(20); await pc.sync(); host.save(25)
  await host.connect(f); assert.equal(f.read().settings.zoomStep, 25)
  await pc.sync(); assert.equal(pc.step, 25)
  const { writes } = f.handle; await pc.sync(); await host.sync(); assert.equal(f.handle.writes, writes)
})

test('volver a una carpeta conocida compara horas, no la trata como nueva', async () => {
  const pc = browser(), a = folder('a'), b = folder('b')
  pc.save(15); await pc.connect(a); await pc.connect(b); pc.save(20); await pc.sync()
  await pc.connect(a); assert.equal(pc.step, 20); assert.equal(a.read().settings.zoomStep, 20)
})

test('con Configuración abierta no se traen ajustes, pero sí se escribe lo aplicado', async () => {
  const pc = browser(), host = browser(), f = folder('uno')
  pc.save(15); await pc.connect(f); await host.connect(f)
  host.edit(true); pc.save(20); await pc.sync(); await host.sync(); assert.equal(host.step, 15)
  host.edit(false); await host.sync(); assert.equal(host.step, 20)
  host.edit(true); host.save(25); await host.sync(); assert.equal(f.read().settings.zoomStep, 25)
})

test('archivo dañado se aparta; el de otra versión no se toca; un fallo del disco no rompe nada', async () => {
  const pc = browser(), f = folder('uno'), { map } = f.handle
  pc.save(15); await pc.connect(f)
  map.set('ajustes.json', '{roto'); await pc.sync()
  assert.equal(f.read().settings.zoomStep, 15); assert.equal([...map].find(([name]) => name.includes('_dañado_'))[1], '{roto')
  for (const other of [{ ...f.read(), version: 2 }, { ...f.read(), settings: { ...f.read().settings, nuevo: 1 } }]) {
    const text = JSON.stringify(other); map.set('ajustes.json', text); pc.save(20); await pc.sync()
    assert.equal(map.get('ajustes.json'), text); assert.equal(pc.step, 20)
  }
  map.delete('ajustes.json'); f.handle.fail = true; await pc.sync(); f.handle.fail = false
  await pc.sync(); assert.equal(f.read().settings.zoomStep, 20)
})

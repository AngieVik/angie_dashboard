import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseAeds, parseHospitals } from '../../src/features/map/mapPointData.ts'

const hospital = { type: 'node', id: 7, lat: 40.4, lon: -3.7, tags: { name: 'Hospital' } }
const aed = { id: 'node/9', geometry: { type: 'Point', coordinates: [-3.7, 40.4] }, properties: { access: 'yes' } }
test('hospitales y DEA: una respuesta buena da sus puntos', () => {
  assert.deepEqual(parseHospitals({ elements: [hospital] }).map(point => point.key), ['hospital-node7'])
  assert.deepEqual(parseAeds({ features: [aed] }).map(point => point.key), ['aed-9'])
  assert.equal(parseHospitals({ remark: 'runtime remark: aviso', elements: [hospital] }).length, 1)
})
test('hospitales y DEA: una respuesta 200 dudosa no vale, para que siga la copia anterior', () => {
  for (const data of [null, {}, { error: 'x' }, { elements: [] }, { elements: [{ id: 1 }] }, { elements: [hospital], remark: 'runtime error: Query timed out in "query" at line 1' }]) assert.throws(() => parseHospitals(data), undefined, JSON.stringify(data))
  for (const data of [null, {}, { features: {} }, { features: [] }, { features: [{ geometry: null }] }]) assert.throws(() => parseAeds(data), undefined, JSON.stringify(data))
})

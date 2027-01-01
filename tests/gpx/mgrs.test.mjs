import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCoordinate } from '../../src/features/coordinates/parseCoordinate.ts'

const error = text => { const result = parseCoordinate(text); return result.ok ? null : result.error }
test('MGRS: se aceptan el formato compacto, con espacios y con menos cifras', () => {
  for (const text of ['30TVK 40290 74257', '30TVK4029074257', '30tvk 4029 7425', '30TVK', '31SDA 10 20', '30TWL 00000 00000']) assert.equal(error(text), null, text)
})
test('MGRS: se rechaza lo que no cuadra, y se dice por qué', () => {
  assert.match(error('30TVK 402 97425'), /misma longitud/)
  assert.match(error('30TVK 402909742'), /número par/)
  assert.match(error('30CVK 40290 74257'), /banda C/)
  assert.match(error('30TAA 40290 74257'), /cuadrado AA/)
})

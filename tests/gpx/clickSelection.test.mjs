import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clickSelection } from '../../src/hooks/clickSelection.ts'

test('un clic elige, otro en lo mismo lo quita y en otro cambia', () => {
  assert.equal(clickSelection(null, 'a', 1), 'a')
  assert.equal(clickSelection('a', 'a', 1), null)
  assert.equal(clickSelection('a', 'b', 1), 'b')
})
test('con el teclado (sin número de clic) también se quita', () => assert.equal(clickSelection('a', 'a', 0), null))
test('el segundo clic de un doble clic deja elegido: abre Edición', () => {
  assert.equal(clickSelection('a', 'a', 2), 'a')
  assert.equal(clickSelection(null, 'a', 2), 'a')
})

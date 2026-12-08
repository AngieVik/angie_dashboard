import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { reorder, withLock } from '../../src/features/drawing/drawingOrder.ts'

const list = ['a', 'b', 'c', 'd'].map(id => ({ id }))
const ids = items => items.map(item => item.id).join('')

describe('orden', () => {
  test('traer al frente y enviar atrás conservan el orden entre los elegidos', () => {
    assert.equal(ids(reorder(list, new Set(['a', 'c']), 'front')), 'bdac')
    assert.equal(ids(reorder(list, new Set(['b', 'd']), 'back')), 'bdac')
  })
  test('subir y bajar un puesto', () => {
    assert.equal(ids(reorder(list, new Set(['b']), 'up')), 'acbd')
    assert.equal(ids(reorder(list, new Set(['c', 'd']), 'up')), 'abcd')
    assert.equal(ids(reorder(list, new Set(['c']), 'down')), 'acbd')
    assert.equal(ids(reorder(list, new Set(['a', 'c']), 'down')), 'acbd')
  })
  test('sin cambios devuelve la misma lista', () => {
    assert.equal(reorder(list, new Set(['d']), 'front'), list)
    assert.equal(reorder(list, new Set(['x']), 'up'), list)
  })
})
describe('bloqueo', () => {
  test('bloquear y desbloquear', () => {
    assert.deepEqual(withLock(undefined, ['a'], true), ['a'])
    assert.deepEqual(withLock(['a'], ['a', 'b'], true), ['a', 'b'])
    assert.equal(withLock(['a'], ['a'], false), undefined)
  })
})

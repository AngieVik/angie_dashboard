import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { besideInList, besideInStack, reorder, restack, stacked, withLock } from '../../src/features/drawing/drawingOrder.ts'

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

test('stacked keeps unlisted items below, in their order', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.deepEqual(stacked(list, ['a'], i => i.id).map(i => i.id), ['b', 'c', 'a'])
  assert.equal(stacked(list, undefined, i => i.id), list)
})

test('restack moves pins among pins and notes among notes', () => {
  const pins = ['p1', 'p2', 'p3'], notes = ['n1', 'n2']
  assert.deepEqual(restack(undefined, [pins, notes], new Set(['p1']), 'front'), ['p2', 'p3', 'p1', 'n1', 'n2'])
  assert.deepEqual(restack(['p2', 'p3', 'p1'], [pins, notes], new Set(['n2']), 'back'), ['p2', 'p3', 'p1', 'n2', 'n1'])
  assert.equal(restack(undefined, [pins, notes], new Set(['x']), 'up'), undefined)
})

test('besideInList y besideInStack: justo encima o debajo de otro de su clase', () => {
  assert.equal(ids(besideInList(list, 'a', 'c', true)), 'bcad')
  assert.equal(ids(besideInList(list, 'd', 'b', false)), 'adbc')
  assert.equal(besideInList(list, 'a', 'x', true), null)
  assert.deepEqual(besideInStack(undefined, [['p1', 'p2', 'p3'], ['n1']], 'p1', 'p3', true), ['p2', 'p3', 'p1', 'n1'])
  assert.equal(besideInStack(undefined, [['p1'], ['n1']], 'p1', 'n1', true), null)
})

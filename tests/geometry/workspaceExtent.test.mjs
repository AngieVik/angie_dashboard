import { test } from 'node:test'
import assert from 'node:assert/strict'
import { measureWorkspaceExtent } from '../../src/layout/workspaceExtent.ts'

const visible = { width: 1000, height: 600 }, at = (x, y, width, height) => ({ x, y, width, height })
test('sin desbordar, el escritorio mide lo visible y no hay barras', () => {
  assert.deepEqual(measureWorkspaceExtent(visible, [at(0, 0, 1000, 600)], 1), visible)
})
test('con una sola barra, el escritorio acaba en la última ventana', () => {
  assert.deepEqual(measureWorkspaceExtent(visible, [at(0, 0, 400, 900)], 1), { width: 1000, height: 900 })
})
test('con las dos barras, cada eje deja libre el sitio de la otra, a cualquier zoom', () => {
  assert.deepEqual(measureWorkspaceExtent(visible, [at(0, 0, 1200, 900)], 1), { width: 1208, height: 908 })
  assert.deepEqual(measureWorkspaceExtent(visible, [at(0, 0, 1200, 900)], 2), { width: 1204, height: 904 })
  assert.deepEqual(measureWorkspaceExtent(visible, [at(0, 0, 1200, 900)], .25), { width: 1232, height: 932 })
})
test('una ventana pegada al borde no queda debajo de la única barra', () => {
  assert.deepEqual(measureWorkspaceExtent(visible, [at(0, 0, 1000, 900)], 1), { width: 1008, height: 908 })
  assert.deepEqual(measureWorkspaceExtent(visible, [at(0, 0, 1200, 598)], 1), { width: 1208, height: 606 })
})

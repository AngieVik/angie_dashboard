import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitModulesInView, inView } from '../../src/layout/repositionModules.ts'

const open = sizes => Object.entries(sizes).map(([id, [width, height]]) => ({ id, layout: { x: 0, y: 0, width, height } }))
const heights = modules => Object.fromEntries(modules.map(module => [module.id, module.layout.height]))
test('si todo cabe, nada se pliega', () => {
  const visible = { width: 1000, height: 700 }, placed = fitModulesInView(open({ board: [400, 420], map: [400, 420], clock: [150, 135] }), visible)
  assert.deepEqual(heights(placed), { board: 420, map: 420, clock: 135 })
  assert.ok(placed.every(module => inView(module, visible)))
})
test('si no cabe, se pliegan los más grandes, solo los necesarios, y todo queda a la vista', () => {
  const visible = { width: 1000, height: 700 }, placed = fitModulesInView(open({ board: [400, 420], map: [400, 420], plan: [510, 420], clock: [150, 135], timeline: [240, 100] }), visible)
  assert.deepEqual(heights(placed), { board: 420, map: 420, plan: 27, clock: 135, timeline: 100 })
  assert.ok(placed.every(module => inView(module, visible)))
})
test('en una pantalla mínima quedan todos en barras', () => {
  assert.ok(fitModulesInView(open({ board: [400, 420], map: [400, 420] }), { width: 300, height: 40 }).every(module => module.layout.height === 27))
})

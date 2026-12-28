import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFollowPause } from '../../src/features/map/followPause.ts'

/** Posición a `north` metros al norte del punto de partida. */
const at = (north, accuracy = 10) => ({ latitude: 42.6 + north / 111195, longitude: 0.52, accuracy })

test('sin mover el mapa a mano no hay pausa', () => { assert.equal(createFollowPause().holds(at(500)), false) })
test('quieto, la posición baila y la pausa sigue', () => {
  const pause = createFollowPause()
  pause.start(at(0))
  for (const north of [8, -12, 19, 3, -18, 14]) assert.equal(pause.holds(at(north)), true)
})
test('un salto suelto no la termina; moverse sí, y después sigue cada posición', () => {
  const pause = createFollowPause()
  pause.start(at(0))
  assert.deepEqual([90, 4, 25, 32, 33].map(north => pause.holds(at(north))), [true, true, true, false, false])
})
test('con mucho margen hace falta moverse más, hasta que la posición mejora', () => {
  const pause = createFollowPause()
  pause.start(at(0, 500))
  assert.equal(pause.holds(at(300, 400)), true)
  assert.equal(pause.holds(at(300, 10)), true)
  assert.deepEqual([330, 340].map(north => pause.holds(at(north))), [true, false])
})
test('volver a mover el mapa a mano empieza otra pausa desde donde está', () => {
  const pause = createFollowPause()
  pause.start(at(0)); pause.holds(at(40)); pause.start(at(40))
  assert.equal(pause.holds(at(45)), true)
})

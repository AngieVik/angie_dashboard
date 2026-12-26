import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BOARD_ZOOM_MAX, BOARD_ZOOM_MIN, zoomBoardAt } from '../../src/features/board/boardViewport.ts'
import { formatBearing, geographicBearing } from '../../src/features/drawing/measure.ts'
import { near } from './helpers.mjs'

const size = { width: 800, height: 600 }, bounds = { left: 0, top: 0, right: 800, bottom: 600 }
test('el zoom de la Pizarra deja quieto el punto bajo el puntero', () => {
  const view = { scale: 1, offsetX: -120, offsetY: 40 }, point = { x: 300, y: 200 }
  const before = { x: (point.x - view.offsetX) / view.scale, y: (point.y - view.offsetY) / view.scale }
  const next = zoomBoardAt(view, 2.5, point, size, bounds)
  near(assert, { x: (point.x - next.offsetX) / next.scale, y: (point.y - next.offsetY) / next.scale }, before)
})
test('el zoom de la Pizarra se queda entre 25 % y 1600 %', () => {
  assert.equal(zoomBoardAt({ scale: 1, offsetX: 0, offsetY: 0 }, 20, { x: 0, y: 0 }, size, bounds).scale, BOARD_ZOOM_MAX)
  assert.equal(zoomBoardAt({ scale: 1, offsetX: 0, offsetY: 0 }, .01, { x: 0, y: 0 }, size, bounds).scale, BOARD_ZOOM_MIN)
})
test('rumbo geográfico: norte 0°, este 90°', () => {
  near(assert, geographicBearing({ x: -3, y: 40 }, { x: -3, y: 41 }), 0, 1e-9)
  near(assert, geographicBearing({ x: 0, y: 0 }, { x: 1, y: 0 }), 90, 1e-9)
  assert.equal(formatBearing(-10, true), '350° M')
  assert.equal(formatBearing(5), '005° G')
})

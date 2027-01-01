import assert from 'node:assert/strict'
import { test } from 'node:test'
import { followContent, NATURAL_GROWTH } from '../../src/layout/contentGrowth.ts'

const size = (width, height) => ({ width, height })

test('grows with its content and goes back to the size it had', () => {
  const open = followContent(size(200, 220), null, size(0, 100))
  assert.deepEqual(open.at, size(200, 320))
  const closed = followContent(open.at, open, size(0, -100))
  assert.deepEqual([closed.at, closed.by], [size(200, 220), size(0, 0)])
})
test('a size set by hand does not shrink', () => {
  const open = followContent(size(200, 220), null, size(0, 100))
  assert.deepEqual(followContent(size(200, 400), open, size(0, -100)).at, size(200, 400))
})
test('each side on its own: a width set by hand keeps the height it grew', () => {
  const open = followContent(size(200, 220), null, size(80, 100))
  assert.deepEqual(followContent(size(300, 320), open, size(-80, -100)).at, size(300, 220))
})
test('it only shrinks what it grew, never more', () => {
  const open = followContent(size(200, 220), null, size(0, 30))
  assert.deepEqual(followContent(open.at, open, size(0, -100)).at, size(200, 220))
})
test('a window with its opening size follows its content both ways', () => {
  assert.deepEqual(followContent(size(240, 300), { by: NATURAL_GROWTH, at: size(240, 300) }, size(0, -40)).at, size(240, 260))
})

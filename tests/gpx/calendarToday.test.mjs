import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { createCalendarStore } from '../../src/features/calendar/calendarStore.ts'

const zone = 'Europe/Madrid'
function setup(now) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse(now) })
  const target = () => new globalThis.EventTarget()
  globalThis.window = Object.assign(target(), { setTimeout: (...a) => globalThis.setTimeout(...a), clearTimeout: id => globalThis.clearTimeout(id) })
  globalThis.document = target()
  const store = createCalendarStore({ loadEvents: async () => [] })
  const stop = store.followToday(zone)
  return { store, days: () => [store.getSnapshot().today, store.getSnapshot().selectedDate], end: () => { stop(); mock.timers.reset(); delete globalThis.window; delete globalThis.document } }
}

test('today moves to the new day at 00:00 of the Reloj zone', () => {
  const { days, end } = setup('2026-12-31T22:58:30Z')
  assert.deepEqual(days(), ['2026-12-31', '2026-12-31'])
  mock.timers.tick(89_000)
  assert.deepEqual(days(), ['2026-12-31', '2026-12-31'])
  mock.timers.tick(1_100)
  assert.deepEqual(days(), ['2027-01-01', '2027-01-01'])
  end()
})

test('another chosen day stays', () => {
  const { store, days, end } = setup('2026-12-31T22:59:30Z')
  store.selectDate('2027-01-06')
  mock.timers.tick(31_000)
  assert.deepEqual(days(), ['2027-01-01', '2027-01-06'])
  end()
})

test('after a sleep the day changes as soon as the app is seen', () => {
  const { days, end } = setup('2026-12-30T20:00:00Z')
  mock.timers.setTime(Date.parse('2027-01-01T07:00:00Z'))
  globalThis.document.dispatchEvent(new globalThis.Event('visibilitychange'))
  assert.deepEqual(days(), ['2027-01-01', '2027-01-01'])
  end()
})

test('an event being written holds only a change of week', () => {
  const { store, days, end } = setup('2027-01-02T22:59:30Z')
  const release = store.holdWeek()
  mock.timers.tick(31_000)
  assert.deepEqual(days(), ['2027-01-03', '2027-01-03'])
  mock.timers.setTime(Date.parse('2027-01-03T23:00:01Z'))
  globalThis.window.dispatchEvent(new globalThis.Event('focus'))
  assert.deepEqual(days(), ['2027-01-03', '2027-01-03'])
  release()
  assert.deepEqual(days(), ['2027-01-04', '2027-01-04'])
  end()
})

test('with no day chosen the other modules use today, and it follows the new day', () => {
  const { store, days, end } = setup('2026-12-31T22:59:30Z')
  assert.equal(store.getSnapshot().chosenDate, null)
  store.selectDate('2027-01-06')
  assert.equal(store.getSnapshot().chosenDate, '2027-01-06')
  store.selectDate(null)
  assert.deepEqual([store.getSnapshot().chosenDate, ...days()], [null, '2026-12-31', '2026-12-31'])
  mock.timers.tick(31_000)
  assert.deepEqual([store.getSnapshot().chosenDate, ...days()], [null, '2027-01-01', '2027-01-01'])
  end()
})

test('today chosen by hand follows the new day and stays chosen', () => {
  const { store, days, end } = setup('2026-12-31T22:59:30Z')
  store.selectDate('2026-12-31')
  mock.timers.tick(31_000)
  assert.deepEqual([store.getSnapshot().chosenDate, ...days()], ['2027-01-01', '2027-01-01', '2027-01-01'])
  end()
})

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { endTowards, joinAt, looseEnds, separateAt } from '../../src/features/drawing/junction.ts'
import { nearestOnCurve } from '../../src/features/drawing/curveGeometry.ts'
import { closestOnRing } from '../../src/features/drawing/shapeRing.ts'
import { nodeOf } from '../../src/features/drawing/shapeLinks.ts'
import { near, projection as linear, shape } from './helpers.mjs'

const P = (x, y) => ({ x, y })
const projection = linear(), all = () => true, at = P(50, 50)
const across = () => shape({ points: [P(0, 50), P(100, 50)] })
const down = () => shape({ points: [P(50, 0), P(50, 100)] })
const slant = () => shape({ points: [P(0, 0), P(100, 100)] })
const nodesHere = list => list.flatMap(s => s.points.flatMap((q, i) => Math.hypot(q.x - 50, q.y - 50) < 1 ? [nodeOf(s, i)] : []))

describe('Conexión en un cruce', () => {
  test('une tres líneas en un solo nodo y después no queda nada por unir', () => {
    const list = joinAt([across(), down(), slant()], at, projection, all)
    const nodes = nodesHere(list)
    assert.equal(nodes.length, 3)
    assert.ok(nodes[0])
    assert.equal(new Set(nodes).size, 1)
    assert.equal(joinAt(list, at, projection, all), null)
  })
  test('suelta las tres líneas: seis tramos sin nodos comunes', () => {
    const list = joinAt([across(), down(), slant()], at, projection, all)
    const done = separateAt(list, at, projection, all)
    assert.equal(done.shapes.length, 6)
    assert.ok(nodesHere(done.shapes).every(node => !node))
    assert.equal(done.added.size, 3)
    assert.equal(new Set(done.shapes.map(s => s.id)).size, 6)
    assert.equal(separateAt(done.shapes, at, projection, all), null)
  })
  test('una línea que pasa dos veces por el punto se corta las dos veces', () => {
    const loop = shape({ points: [P(0, 50), at, P(100, 50), P(100, 0), P(50, 0), at, P(50, 100)] })
    const done = separateAt([loop], at, projection, all)
    assert.equal(done.shapes.length, 3)
    assert.deepEqual(done.added.get(loop.id).length, 2)
  })
  test('un polígono y una curva cerrada se abren ahí', () => {
    const square = shape({ kind: 'polygon', points: [at, P(100, 50), P(100, 100), P(50, 100)] })
    const curve = shape({ kind: 'curve', closed: true, points: [at, P(60, 30), P(90, 30), P(100, 50), P(100, 80), P(50, 80)] })
    const done = separateAt([square, curve], at, projection, all)
    assert.equal(done.shapes.length, 2)
    for (const s of done.shapes) { near(assert, s.points[0], at); near(assert, s.points.at(-1), at) }
  })
  test('una circunferencia que pasa por el punto entra en el nodo y se suelta', () => {
    const circle = shape({ kind: 'circle', points: [P(20, 50)], radii: P(30, 30) })
    const list = joinAt([across(), circle], at, projection, all), node = nodesHere([list[0]])[0]
    assert.ok(node)
    assert.ok(list[1].ring.includes(node))
    const done = separateAt(list, at, projection, all)
    assert.ok(!done.shapes.find(s => s.id === circle.id).ring?.includes(node))
  })
  test('las figuras bloqueadas u ocultas no se tocan', () => {
    const lines = [across(), down(), slant()], locked = lines[2].id
    const list = joinAt(lines, at, projection, s => s.id !== locked)
    assert.equal(list[2], lines[2])
    assert.equal(nodesHere(list).length, 2)
  })
  test('tras soltar, el extremo es el de la línea hacia la que se apunta', () => {
    const { shapes } = separateAt(joinAt([across(), down(), slant()], at, projection, all), at, projection, all)
    const ends = looseEnds(shapes, P(52, 51), 8, projection, all)
    assert.equal(ends.length, 6)
    for (const [to, end] of [[P(60, 50), P(100, 50)], [P(40, 50), P(0, 50)], [P(50, 60), P(50, 100)], [P(57, 57), P(100, 100)]]) {
      const s = shapes.find(item => item.id === endTowards(ends, to).id)
      assert.ok(s.points.some(q => q.x === end.x && q.y === end.y))
    }
    assert.equal(endTowards(ends, at), null)
  })
})

describe('imán a curvas y elipses', () => {
  test('en una curva larga da el punto más cercano con menos de 0,05 px', () => {
    const points = [P(0, 0), P(600, 900), P(1400, -900), P(2000, 0)]
    for (const p of [P(300, 250), P(1000, 10), P(1777, -140)]) {
      const found = nearestOnCurve(points, p)
      let best = Infinity
      for (let i = 0; i <= 200000; i++) { const t = i / 200000, u = 1 - t; best = Math.min(best, Math.hypot(3 * u * u * t * 600 + 3 * u * t * t * 1400 + t * t * t * 2000 - p.x, 3 * u * u * t * 900 - 3 * u * t * t * 900 - p.y)) }
      near(assert, found.d, best, .05)
    }
  })
  test('en una elipse alargada, el punto de verdad más cercano y no el de la dirección del centro', () => {
    const ellipse = shape({ kind: 'circle', points: [P(0, 0)], radii: P(200, 40) }), p = P(150, 34)
    const found = closestOnRing(ellipse, p, projection)
    let best = Infinity
    for (let i = 0; i < 100000; i++) { const a = i / 100000 * 2 * Math.PI; best = Math.min(best, Math.hypot(200 * Math.cos(a) - p.x, 40 * Math.sin(a) - p.y)) }
    near(assert, found.d, best, .05)
    near(assert, (found.at.x / 200) ** 2 + (found.at.y / 40) ** 2, 1, .001)
  })
})

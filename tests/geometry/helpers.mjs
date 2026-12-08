// Proyección lineal como la de la Pizarra: pantalla = mundo × escala + desplazamiento.
export function projection(scale = 1, offset = { x: 0, y: 0 }) {
  return {
    screen: p => ({ x: p.x * scale + offset.x, y: p.y * scale + offset.y }),
    world: p => ({ x: (p.x - offset.x) / scale, y: (p.y - offset.y) / scale }),
    pixelsPerUnit: () => scale,
  }
}
let next = 0
export const shape = (fields) => ({ id: `s${++next}`, kind: 'line', color: '#000000', width: 2, unit: 'world', ...fields })
export const near = (assert, actual, expected, tolerance = 1e-6) => {
  if (typeof expected === 'number') return assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`)
  for (const key of Object.keys(expected)) near(assert, actual[key], expected[key], tolerance)
}

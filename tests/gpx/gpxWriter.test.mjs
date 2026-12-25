import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { URL, fileURLToPath } from 'node:url'
import { TextDecoder } from 'node:util'
import { parseGpxDocument } from '../../src/features/map/gpxDocument.ts'
import { writeGpxDocument } from '../../src/features/map/gpxWriter.ts'
import * as gpx from './fixtures.mjs'

const samples = { basic: gpx.basic, compegps: gpx.compegps, strava: gpx.strava, wikilocPlanned: gpx.wikilocPlanned, reversedTimes: gpx.reversedTimes,
  repeatedPoints: gpx.repeatedPoints, segmentsAndRoute: gpx.segmentsAndRoute }
const withoutCreator = document => { const copy = { ...document }; delete copy.creator; return copy }

// Validación contra el esquema oficial (docs/.temp/gpx_xsd/gpx.xsd) con xmllint, si están los dos (no en Windows).
const schema = new URL('../../docs/.temp/gpx_xsd/gpx.xsd', import.meta.url)
const xmllint = spawnSync('xmllint', ['--version']).status === 0
const canValidate = xmllint && existsSync(schema)
function assertValid(text, label) {
  const result = spawnSync('xmllint', ['--noout', '--schema', fileURLToPath(schema), '-'], { input: text, encoding: 'utf8' })
  assert.equal(result.status, 0, `${label}: ${result.stderr}`)
}

describe('escritor GPX 1.1 (paso 2)', () => {
  test('leer → escribir → leer da el mismo modelo', () => {
    for (const [name, sample] of Object.entries(samples)) {
      const first = parseGpxDocument(sample), again = parseGpxDocument(writeGpxDocument(first))
      assert.deepEqual(withoutCreator(again), withoutCreator(first), name)
    }
  })
  test('reescribe las extensiones (color, grosor, TwoNav) dentro de <extensions>', () => {
    const text = writeGpxDocument(parseGpxDocument(gpx.compegps))
    assert.match(text, /<trk><name>Desértica de prueba<\/name><extensions>\s*<line xmlns="http:\/\/www\.topografix\.com\/GPX\/gpx_style\/0\/2">/)
    assert.match(text, /<gpxx:TrackExtension xmlns:gpxx="http:\/\/www\.garmin\.com\/xmlschemas\/GpxExtensions\/v3"><gpxx:DisplayColor>Red</)
  })
  test('sin horas: ningún punto lleva <time>; la fecha del archivo se conserva', () => {
    const text = writeGpxDocument(parseGpxDocument(gpx.wikilocPlanned), { times: false })
    assert.doesNotMatch(text, /<(trkpt|wpt)[^>]*>[^]*?<time>[^]*?<\/\1>/)
    const compe = writeGpxDocument(parseGpxDocument(gpx.compegps), { times: false })
    assert.match(compe, /<metadata><time>2023-10-21T10:47:45.000Z<\/time>/)
    assert.equal(parseGpxDocument(compe).tracks[0].segments[0].points.every(point => point.time === undefined), true)
  })
  test('campos de GPX 1.1 sin modelo vuelven a su sitio; los de GPX 1.0 sin equivalente van a <extensions>', () => {
    const v11 = writeGpxDocument(parseGpxDocument('<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="1" lon="2"><ele>3</ele><name>A</name><sym>Flag</sym><sat>7</sat><hdop>1.2</hdop></wpt></gpx>'))
    assert.match(v11, /<wpt lat="1" lon="2"><ele>3<\/ele><name>A<\/name><sym>Flag<\/sym><sat>7<\/sat><hdop>1\.2<\/hdop><\/wpt>/)
    const v10 = writeGpxDocument(parseGpxDocument('<gpx version="1.0" xmlns="http://www.topografix.com/GPX/1/0"><name>Viejo</name><url>http://a.es</url><wpt lat="1" lon="2"><hdop>2</hdop><speed>3</speed></wpt></gpx>'))
    assert.match(v10, /<metadata><name>Viejo<\/name><\/metadata>/)
    assert.match(v10, /<hdop>2<\/hdop><extensions><speed xmlns="http:\/\/www\.topografix\.com\/GPX\/1\/0">3<\/speed><\/extensions>/)
    assert.match(v10, /<extensions><url xmlns="http:\/\/www\.topografix\.com\/GPX\/1\/0">http:\/\/a\.es<\/url><\/extensions>\n<\/gpx>/)
  })
  test('escapa los textos (&, <, comillas)', () => {
    const text = writeGpxDocument(parseGpxDocument('<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="1" lon="2"><name>A &amp; B &lt;C&gt;</name><link href="http://a.es/?x=1&amp;y=&quot;2&quot;"/></wpt></gpx>'))
    assert.match(text, /<name>A &amp; B &lt;C&gt;<\/name><link href="http:\/\/a\.es\/\?x=1&amp;y=&quot;2&quot;"><\/link>/)
    assert.equal(parseGpxDocument(text).waypoints[0].name, 'A & B <C>')
  })
  test('válido contra el esquema oficial de GPX 1.1', { skip: canValidate ? false : 'sin xmllint o sin docs/.temp/gpx_xsd/gpx.xsd' }, () => {
    for (const [name, sample] of Object.entries(samples)) {
      assertValid(writeGpxDocument(parseGpxDocument(sample)), name)
      assertValid(writeGpxDocument(parseGpxDocument(sample), { times: false }), name + ' sin horas')
    }
    assertValid(writeGpxDocument(parseGpxDocument(gpx.gpx10)), 'GPX 1.0')
  })
})

const folder = new URL('../../docs/.temp/gpx_prueba/', import.meta.url)
describe('escritor con la batería real', { skip: existsSync(folder) ? false : 'no está docs/.temp/gpx_prueba/' }, () => {
  for (const name of existsSync(folder) ? readdirSync(folder).filter(file => file.endsWith('.gpx')).sort() : []) {
    test(name, () => {
      const first = parseGpxDocument(new TextDecoder().decode(readFileSync(new URL(name, folder))))
      const text = writeGpxDocument(first)
      assert.deepEqual(withoutCreator(parseGpxDocument(text)), withoutCreator(first))
      if (canValidate) assertValid(text, name)
    })
  }
})

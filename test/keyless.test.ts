/* Copyright (c) 2026 Richard Rodger, MIT License */


import Fs from 'node:fs'
import Path from 'node:path'
import { describe, test } from 'node:test'
import { deepEqual, equal, match, ok, throws } from 'node:assert'


const Keyless = require('../build/keyless-check.js')

const FIXTURE = Path.resolve(__dirname, '..', 'test', 'fixture', 'keyless')

const load = (file: string) => JSON.parse(Fs.readFileSync(Path.join(FIXTURE, file), 'utf8'))

const templateMatches = (template: string, path: string) =>
  new RegExp('^' + template.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(path)

function operationFor(entry: any) {
  const def = load(entry.file)
  const found = Object.entries(def.paths)
    .filter(([template]) => templateMatches(template, entry.path))
  equal(found.length, 1, entry.shape + ': one path template matches ' + entry.path)
  const [template, item]: [string, any] = found[0] as any
  ok(item.get, entry.shape + ': ' + template + ' has a GET operation')
  return { def, template, op: item.get }
}

const opensWithout = (security: any[] | undefined) =>
  null == security || 0 === security.length || security.some((s) => 0 === Object.keys(s).length)


describe('keyless', () => {

  test('the table names every fixture once, by its shape', () => {
    const files = Fs.readdirSync(FIXTURE).filter((f) => f.endsWith('.json')).sort()
    deepEqual(Keyless.DEFINITIONS.map((e: any) => e.file).sort(), files)
    deepEqual(Keyless.DEFINITIONS.map((e: any) => e.shape),
      ['no-scheme', 'optional-key', 'mixed', 'all-required'])
    for (const entry of Keyless.DEFINITIONS) {
      ok(entry.file.startsWith(entry.shape + '.'), entry.file)
      match(entry.name, /^[a-z][a-z0-9-]*$/)
      match(entry.entity, /^[A-Z]/)
    }
  })

  test('each fixture has the auth shape its name says, at the operation called', () => {
    const byShape: Record<string, any> = {}
    for (const entry of Keyless.DEFINITIONS) {
      byShape[entry.shape] = operationFor(entry)
    }

    const fox = byShape['no-scheme']
    equal(undefined, fox.def.components?.securitySchemes)
    equal(undefined, fox.def.security)

    const agify = byShape['optional-key']
    ok(0 < Object.keys(agify.def.components.securitySchemes).length)
    ok(opensWithout(agify.def.security))
    for (const item of Object.values(agify.def.paths) as any[]) {
      for (const op of Object.values(item) as any[]) {
        ok(opensWithout(op.security), 'no agify operation requires the key')
      }
    }

    const mixed = byShape['mixed']
    ok(opensWithout(mixed.op.security), 'the operation called is open')
    const closed = (Object.values(mixed.def.paths) as any[])
      .flatMap((item) => Object.values(item) as any[])
      .filter((op) => !opensWithout(op.security))
    ok(0 < closed.length, 'another operation requires the key')

    const hq = byShape['all-required']
    ok(!opensWithout(hq.def.security), 'the definition requires its scheme globally')
    equal(undefined, hq.op.security)
  })

  test('the carriers checked include every one a fixture declares', () => {
    const carriers = (file: string) => Keyless.carriersFor(load(file))
    ok(carriers('optional-key.agifyio.json').query.includes('apikey'))
    ok(carriers('mixed.ip-intelligence.json').header.includes('x-api-key'))
    ok(carriers('mixed.ip-intelligence.json').query.includes('api_key'))
    ok(carriers('all-required.hq-live-sports.json').header.includes('authorization'))
    deepEqual(carriers('no-scheme.random-fox.json'), {
      header: ['authorization', 'x-api-key'],
      query: ['api_key', 'apikey'],
      cookie: [],
    })
    deepEqual(Keyless.declaredCarriers({
      components: { securitySchemes: { c: { type: 'apiKey', in: 'cookie', name: 'SID' } } },
    }), { header: [], query: [], cookie: ['sid'] })
  })

  test('a request is inspected for every carrier, set or empty', () => {
    const carriers = Keyless.carriersFor({})
    const inspect = (url: string, headers: any = {}) =>
      Keyless.credentialsIn({ url, headers }, carriers)
    deepEqual(inspect('/floof?name=a'), [])
    deepEqual(inspect('/', { authorization: 'Bearer k' }), ['header authorization'])
    deepEqual(inspect('/', { authorization: '' }), ['header authorization'])
    deepEqual(inspect('/', { 'x-api-key': 'k' }), ['header x-api-key'])
    deepEqual(inspect('/?name=a&apikey=k'), ['query parameter apikey'])
    deepEqual(inspect('/?APIKEY=k'), ['query parameter apikey'])
    deepEqual(inspect('/?api_key='), ['query parameter api_key'])
    deepEqual(Keyless.credentialsIn({ url: '/', headers: { cookie: 'a=1; sid=2' } },
      { header: [], query: [], cookie: ['sid'] }), ['cookie sid'])
  })

  test('the verdict fails each way a keyless call can go wrong', () => {
    const entry = Keyless.DEFINITIONS.find((e: any) => 'optional-key' === e.shape)
    const carriers = Keyless.carriersFor(load(entry.file))
    const sent = (url: string, headers: any = {}) => [{ method: 'GET', url, headers }]
    const done = { constructed: true, resolved: true }
    const refusal = 'auth_required: Agifyio: the API requires a credential'

    deepEqual(Keyless.verdict(entry, carriers, done, sent('/?name=michael')), [])
    deepEqual(Keyless.verdict(entry, carriers, { constructed: false, error: refusal }, []),
      ['construction threw: ' + refusal])
    deepEqual(Keyless.verdict(entry, carriers,
      { constructed: true, resolved: false, error: 'boom' }, sent('/')),
    ['the call failed: boom'])
    match(Keyless.verdict(entry, carriers, done, [])[0], /no request reached/)
    match(Keyless.verdict(entry, carriers, done, sent('/other'))[0], /is not the open operation/)
    deepEqual(Keyless.verdict(entry, carriers, done, sent('/?name=michael&apikey=k')),
      ['GET /?name=michael&apikey=k carried the query parameter apikey'])
  })

  test('a shape names a definition, or the run refuses it', () => {
    deepEqual(Keyless.selectDefinitions([]).length, Keyless.DEFINITIONS.length)
    deepEqual(Keyless.selectDefinitions(['mixed']).map((e: any) => e.shape), ['mixed'])
    throws(() => Keyless.selectDefinitions(['nope']), /no definition has the shape nope/)
  })
})

/* Copyright (c) 2024-2025 Richard Rodger, MIT License */


import { test, describe } from 'node:test'
import assert from 'node:assert'

import * as Fs from 'node:fs'
import Path from 'node:path'

import { Aontu } from 'aontu'

import { TARGETS } from '../dist/create-sdkgen'


const PRIMARY = Path.resolve(
  __dirname, '..', 'project', 'standard', '.sdk', 'test', 'primary')

const INDEX = Path.join(PRIMARY, 'primary-test-index.aontu')

const FEATURE = Path.resolve(
  __dirname, '..', 'project', 'standard', '.sdk', 'test', 'feature')

const FEATURE_INDEX = Path.join(FEATURE, 'feature-test-index.aontu')

const OPTION = Path.resolve(
  __dirname, '..', 'project', 'standard', '.sdk', 'test', 'option')

const TEST_AONTU = Path.resolve(
  __dirname, '..', 'project', 'standard', '.sdk', 'test', 'test.aontu')

// The COMPILED corpus every generated SDK actually executes. It is a
// committed artefact produced by `npm run test-model`, so it can silently
// fall behind the .aontu sources it is built from — which is exactly what
// happened: preparePath's fixture and test.json disagreed and no test knew.
const TEST_JSON = Path.resolve(
  __dirname, '..', 'project', 'standard', '.sdk', 'test', 'test.json')

const CI = Path.resolve(
  __dirname, '..', 'project', 'standard', '.github', 'workflows', 'ci.yml')


const PENDING = [
  'fetcher', 'makeFetchDef', 'makeResult',
  'featureAdd', 'featureHook', 'featureInit',
]


function namesIn(dir: string, index: string): string[] {
  return Fs.readdirSync(dir)
    .filter((f) => f.endsWith('.aontu') && index !== f)
    .map((f) => f.replace(/\.aontu$/, ''))
    .sort()
}


function fixtureNames(): string[] {
  return namesIn(PRIMARY, 'primary-test-index.aontu')
}


function featureNames(): string[] {
  return namesIn(FEATURE, 'feature-test-index.aontu')
}


function optionNames(): string[] {
  return namesIn(OPTION, 'option-test-index.aontu')
}


function canonical(v: any): any {
  if (Array.isArray(v)) {
    return v.map(canonical)
  }
  if (null != v && 'object' === typeof v) {
    return Object.fromEntries(
      Object.keys(v).sort().map((k) => [k, canonical(v[k])]))
  }
  return v
}


function compileIn(dir: string, name: string): any {
  const p = Path.join(dir, name + '.aontu')
  const errs: any[] = []
  const model: any = new Aontu().generate(Fs.readFileSync(p, 'utf8'), { path: p, errs })
  assert.equal(errs.length, 0,
    `${name}.aontu: ${errs.map((e: any) => `[${e.why}] ${e.msg}`).join(' | ')}`)
  return model
}


function compile(name: string): any {
  return compileIn(PRIMARY, name)
}


function compileFeature(name: string): any {
  return compileIn(FEATURE, name)
}


function compileOption(name: string): any {
  return compileIn(OPTION, name)
}


describe('shared test corpus', () => {

  test('every fixture compiles and declares basic.set', () => {
    for (const name of fixtureNames()) {
      const m = compile(name)
      assert.ok(m?.basic, `${name}: no 'basic' section`)
      assert.ok(Array.isArray(m.basic.set), `${name}: basic.set is not a list`)
    }
  })


  test('no fixture is silently empty', () => {
    // An empty set runs ZERO cases in every language runner. That is only
    // acceptable when declared, because a runner cannot tell "deferred" from
    // "accidentally blanked".
    const empty = fixtureNames().filter((n) => 0 === compile(n).basic.set.length)
    const undeclared = empty.filter((n) => !PENDING.includes(n))
    assert.deepEqual(undeclared, [],
      'these fixtures compile to zero cases — add cases, or add a PENDING ' +
      'header and list them in PENDING here and in the language runners')
  })


  test('every PENDING fixture explains itself, in data', () => {
    // Checked on the COMPILED fixture, not the source text: the reason has to
    // reach test.json, or the runners executing the corpus cannot see it.
    for (const name of PENDING) {
      const pending = compile(name).basic.pending
      assert.equal(typeof pending, 'string',
        `${name}.aontu is deliberately empty but declares no ` +
        `\`basic: pending\` reason — a comment alone does not reach test.json`)
      assert.ok(20 < pending.length,
        `${name}.aontu: pending needs a reason, not just a marker`)
    }
  })


  test('the PENDING list and the fixtures agree', () => {
    const declared = [...PENDING].sort()
    const marked = fixtureNames()
      .filter((n) => 'string' === typeof compile(n).basic.pending)
      .sort()
    assert.deepEqual(marked, declared,
      'a fixture carries `basic: pending` without being listed in PENDING ' +
      '(or vice versa) — update both, and the language runners')
  })


  test('a PENDING entry that gained cases is promoted', () => {
    const stale = PENDING.filter((n) => 0 < compile(n).basic.set.length)
    assert.deepEqual(stale, [],
      'these fixtures now have cases — remove them from PENDING here and in ' +
      'the language runners so an accidental re-blanking fails again')
  })


  test('makePoint is covered — it selects the endpoint every call uses', () => {
    // Regression pin, in the same spirit as preparePath below: this shipped as
    // `set: []` behind a deferral note that was simply wrong.
    const set = compile('makePoint').basic.set
    assert.ok(5 <= set.length, 'makePoint needs its branches covered')
    const codes = set
      .map((e: any) => e.match?.out?.code)
      .filter((c: any) => null != c)
    for (const code of ['point_op_allow', 'point_no_points', 'point_action_invalid',
      'point_action_required', 'point_no_match']) {
      assert.ok(codes.includes(code),
        `makePoint: the ${code} branch is not asserted`)
    }
    const nomatch = set.filter((e: any) => 'point_no_match' === e.match?.out?.code)
    for (const acting of [false, true]) {
      assert.ok(nomatch.some((e: any) => acting === (null != e.ctx.reqmatch?.$action)),
        `makePoint: point_no_match ${acting ? 'with' : 'without'} an action is not asserted`)
    }
  })


  test('the default headers leave room for those a project sets', () => {
    // A client sends what main.kit.config.headers holds, so an exact answer
    // would fail a project that adds a header of its own.
    for (const entry of compile('prepareHeaders').basic.set) {
      assert.equal(entry.out, undefined, 'prepareHeaders compares the whole set of headers')
      assert.ok('content-type' in entry.match.out, 'prepareHeaders does not ask for the default header')
    }
  })


  test('every fixture is registered in the index', () => {
    const index = Fs.readFileSync(INDEX, 'utf8')
    for (const name of fixtureNames()) {
      assert.match(index, new RegExp(`@"(?:\\./)?${name}\\.aontu"`),
        `primary-test-index.aontu missing @"${name}.aontu" — the fixture ` +
        `would never reach test.json`)
    }
  })


  test('the index registers nothing that does not exist', () => {
    const index = Fs.readFileSync(INDEX, 'utf8')
    const referenced = [...index.matchAll(/@"(?:\.\/)?([\w.-]+)\.aontu"/g)].map((m) => m[1])
    const missing = referenced.filter((n) => !fixtureNames().includes(n))
    assert.deepEqual(missing, [], 'index references fixtures that do not exist')
  })


  test('the compiled test.json matches its .aontu sources', () => {
    const compiled = JSON.parse(Fs.readFileSync(TEST_JSON, 'utf8'))
    assert.ok(compiled?.primary, 'test.json has no primary section')

    const drift: string[] = []
    for (const name of fixtureNames()) {
      const wantWhole = compile(name)
      const gotWhole = compiled.primary?.[name]
      if (JSON.stringify(canonical(wantWhole)) === JSON.stringify(canonical(gotWhole))) {
        continue
      }

      // Name what actually differs, so the failure says which edit was not
      // recompiled rather than just "they differ".
      const wn = wantWhole?.basic?.set?.length
      const gn = gotWhole?.basic?.set?.length
      const wkeys = Object.keys(wantWhole || {}).sort().join(',')
      const gkeys = Object.keys(gotWhole || {}).sort().join(',')

      if (wkeys !== gkeys) {
        drift.push(`${name}: fixture has keys [${wkeys}], test.json has [${gkeys}]`)
      }
      else if (wn !== gn) {
        drift.push(`${name}: fixture has ${wn} case(s), test.json has ${gn}`)
      }
      else {
        drift.push(`${name}: same shape and ${wn} case(s), but the DATA differs`)
      }
    }
    assert.deepEqual(drift, [],
      'test.json is out of date — run `npm run test-model` in a scaffolded ' +
      'project and copy the result back, patching only the changed sections')
  })


  test('resultBasic pins what a 401 or 403 says where the auth step placed no credential', () => {
    const set = compile('resultBasic').basic.set
    const message = (status: number, mark: any) => set.find((e: any) =>
      status === e.ctx?.response?.status && null == e.ctx?.result?.err &&
      JSON.stringify(canonical(mark)) === JSON.stringify(canonical(e.ctx?.out?.credential)))
      ?.match?.out?.err?.message
    const none = (needs: string[], unset: string[], off = false) => ({ needs, off, sent: false, unset })
    const pins: [string, boolean][] = [
      ['401 with the one option unset names it',
        'request: 401: Unauthorized: the apikey option is not set' ===
        message(401, none(['apikey'], ['apikey']))],
      ['403 with both options unset names both',
        'request: 403: Forbidden: the username and password options are not set' ===
        message(403, none(['username', 'password'], ['username', 'password']))],
      ['only the unset option of two is named',
        'request: 401: Unauthorized: the username option is not set' ===
        message(401, none(['username', 'password'], ['username']))],
      ['auth switched off says so, whatever is unset',
        'request: 401: Unauthorized: auth is switched off for this client' ===
        message(401, none(['apikey'], ['apikey'], true)) &&
        'request: 403: Forbidden: auth is switched off for this client' ===
        message(403, none(['username', 'password'], [], true))],
      ['every option set adds nothing',
        'request: 401: Unauthorized' === message(401, none(['apikey'], []))],
      ['a credential placed leaves the message as it was',
        'request: 401: Unauthorized' === message(401, { sent: true }) &&
        'request: 403: Forbidden' === message(403, { sent: true })],
      ['no mark leaves the message as it was',
        'request: 401: Unauthorized' === message(401, undefined) &&
        'request: 403: Forbidden' === message(403, undefined)],
      ['another status, or a scheme that takes no option, adds nothing',
        'request: 500: r01' === message(500, none(['apikey'], ['apikey'])) &&
        'request: 404: Not Found' === message(404, none(['apikey'], ['apikey'])) &&
        'request: 401: Unauthorized' === message(401, none([], []))],
    ]
    assert.deepEqual(pins.filter(([, holds]) => !holds).map(([what]) => what), [])
  })


  test('preparePath is covered — it is the riskiest shaping step', () => {
    // Regression pin: this shipped as `set: []` while go/py/rust/csharp each
    // kept private hand-written cases that had drifted apart.
    const set = compile('preparePath').basic.set
    assert.ok(3 <= set.length, 'preparePath needs real cases')
    const outs = set.map((e: any) => e.out)
    assert.ok(outs.includes('a/b'), 'blank segments must collapse, not double the separator')
  })
})


// The feature corpus. Same failure modes as primary/ — a section that
// compiles to zero cases, or a fixture the index never registers — with one
// extra of its own: a feature section is only run by an SDK that was
// GENERATED with that feature, so a section naming a feature no target
// implements would skip everywhere and report green forever.
describe('shared feature corpus', () => {

  test('every fixture compiles and declares basic.set', () => {
    for (const name of featureNames()) {
      const m = compileFeature(name)
      assert.ok(m?.basic, `${name}: no 'basic' section`)
      assert.ok(Array.isArray(m.basic.set), `${name}: basic.set is not a list`)
    }
  })


  test('no fixture is silently empty', () => {
    // Nothing is deferred here, so unlike primary/ there is no PENDING list:
    // a feature fixture exists because its feature has behaviour to pin.
    const empty = featureNames().filter((n) => 0 === compileFeature(n).basic.set.length)
    assert.deepEqual(empty, [],
      'these feature fixtures compile to zero cases — every language runner ' +
      'would report the section as passing while asserting nothing')
  })


  test('a `partial` note gives a real reason', () => {
    // `partial` marks a section that RUNS but leaves something to the
    // per-language suites (a callback option, say, which JSON cannot carry).
    // It is data, not a comment, for the same reason `basic: pending` is:
    // a comment never reaches test.json, so no consumer can see it.
    for (const name of featureNames()) {
      const partial = compileFeature(name).partial
      if (null == partial) { continue }
      assert.equal(typeof partial, 'string', `${name}: partial must be a string`)
      assert.ok(20 < partial.length,
        `${name}.aontu: partial needs a reason, not just a marker`)
    }
  })


  test('a section that runs does not also claim to be deferred', () => {
    // `basic: pending` means "this whole section is a hole". A section with
    // cases that carries it is lying, and the primary guards would excuse it.
    const stale = featureNames().filter((n) => {
      const basic = compileFeature(n).basic
      return null != basic.pending && 0 < basic.set.length
    })
    assert.deepEqual(stale, [],
      'these sections have cases and still carry `basic: pending` — use ' +
      '`partial` for a section that runs but defers part of its subject')
  })


  test('every fixture is registered in the index', () => {
    const index = Fs.readFileSync(FEATURE_INDEX, 'utf8')
    for (const name of featureNames()) {
      assert.match(index, new RegExp(`@"(?:\\./)?${name}\\.aontu"`),
        `feature-test-index.aontu missing @"${name}.aontu" — the fixture would ` +
        `never reach test.json`)
    }
  })


  test('the index registers nothing that does not exist', () => {
    const index = Fs.readFileSync(FEATURE_INDEX, 'utf8')
    const referenced = [...index.matchAll(/@"(?:\.\/)?([\w.-]+)\.aontu"/g)].map((m) => m[1])
    const missing = referenced.filter((n) => !featureNames().includes(n))
    assert.deepEqual(missing, [], 'index references fixtures that do not exist')
  })


  test('the compiled test.json matches its .aontu sources', () => {
    const compiled = JSON.parse(Fs.readFileSync(TEST_JSON, 'utf8'))
    assert.ok(compiled?.feature,
      'test.json has no feature section — is feature-test-index.aontu included ' +
      'from test.aontu?')

    const drift: string[] = []
    for (const name of featureNames()) {
      const wantWhole = compileFeature(name)
      const gotWhole = compiled.feature?.[name]
      if (JSON.stringify(canonical(wantWhole)) === JSON.stringify(canonical(gotWhole))) {
        continue
      }

      // Name what actually differs, so the failure says which edit was not
      // recompiled rather than just "they differ".
      const wn = wantWhole?.basic?.set?.length
      const gn = gotWhole?.basic?.set?.length
      const wkeys = Object.keys(wantWhole || {}).sort().join(',')
      const gkeys = Object.keys(gotWhole || {}).sort().join(',')

      if (wkeys !== gkeys) {
        drift.push(`${name}: fixture has keys [${wkeys}], test.json has [${gkeys}]`)
      }
      else if (wn !== gn) {
        drift.push(`${name}: fixture has ${wn} case(s), test.json has ${gn}`)
      }
      else if (JSON.stringify(canonical(wantWhole.basic)) !==
        JSON.stringify(canonical(gotWhole?.basic))) {
        drift.push(`${name}: ${wn} case(s) both sides, but the case DATA differs`)
      }
      else {
        drift.push(`${name}: the cases match, but the section METADATA differs`)
      }
    }
    assert.deepEqual(drift, [],
      'test.json is out of date — recompile the corpus and copy the result ' +
      'back, patching only the changed sections')
  })


  test('cost is covered — it is the case the corpus route was proved on', () => {
    const set = compileFeature('cost').basic.set
    assert.ok(10 <= set.length, 'cost needs its branches covered')

    const names = set.map((e: any) => String(e.name || ''))
    for (const [what, re] of [
      ['the budget deny path', /deny/],
      ['per-attempt charging under retry', /retry attempt/],
      ['ordering against the cache', /cache/],
      ['per-actor attribution', /actor/],
    ] as [string, RegExp][]) {
      assert.ok(names.some((n: string) => re.test(n)),
        `cost: ${what} is not asserted`)
    }

    for (const e of set) {
      if (null != e.refused) { continue }
      assert.ok(Array.isArray(e.op) && 0 < e.op.length,
        `cost: case "${e.name}" runs no operation`)
      assert.ok(null != e.out, `cost: case "${e.name}" asserts nothing`)
    }
  })


  // A runner ignores a field it does not read, so a misspelt one weakens its
  // case without failing it. project/standard/.sdk/test/README.md lists them.
  test('every case uses only the fields and tokens the runners read', () => {
    assert.deepEqual(featureNames().flatMap((name: string) =>
      sectionFaults(name, compileFeature(name), GRAMMAR)), [])
  })


  // The converse: a field or token no case uses holds no runner to it.
  test('every field and token the runners read is exercised', () => {
    const sections = [
      ...featureNames().map((name: string) => compileFeature(name)),
      ...optionNames().map((name: string) => compileOption(name)),
    ]
    const used = new Set(sections.flatMap((section: any) => section.basic.set.flatMap(grammarUsed)))
    const unused = [GRAMMAR, OPTION_GRAMMAR].flatMap((grammar) => Object.entries(grammar))
      .flatMap(([part, fields]) => fields.map((field: string) => part + ' ' + field))
      .filter((use: string) => !used.has(use))
    assert.deepEqual(unused, [])
  })


  test('each section pins the behaviour it was written for', () => {
    const cases = (name: string): any[] => compileFeature(name).basic.set
    const steps = (name: string): any[] => cases(name).flatMap((k: any) => k.op ?? [])
    const answers = (name: string): any[] => cases(name).flatMap((k: any) => k.res ?? [])
    const header = (r: any, h: string): string | undefined =>
      own(r.headers, h) ? String(r.headers[h]) : undefined
    const headed = (name: string, h: string, re: RegExp) =>
      answers(name).some((r: any) => own(r.headers, h) && re.test(header(r, h) as string))

    const pins: [string, () => boolean][] = [
      ['cost: actors named like prototype members', () => cases('cost').some((k: any) =>
        k.op.some((s: any) => '__proto__' === s.ctrl?.actor) && own(k.out.actors, 'constructor'))],
      ['cache: a request header selects its entry', () =>
        steps('cache').some((s: any) => null != s.headers)],
      ['cache: writes, an item write and another collection', () =>
        ['#WRITE', '#ITEM', '#OTHER'].every((t: string) => steps('cache').some((s: any) => t === s.op))],
      ['cache: Cache-Control no-store and max-age', () =>
        headed('cache', 'Cache-Control', /^no-store$/) && headed('cache', 'Cache-Control', /^max-age=\d+$/)],
      ['retry: an empty statuses list', () => cases('retry').some((k: any) =>
        k.feature.some((f: any) => Array.isArray(f.statuses) && 0 === f.statuses.length))],
      ['retry: Retry-After as seconds, as dates, and as neither', () =>
        ['', '-5', '0x10', '1e3', 'nan', '1'].every((v: string) =>
          answers('retry').some((r: any) => v === header(r, 'Retry-After'))) &&
        2 <= answers('retry').filter((r: any) => / GMT$/.test(header(r, 'Retry-After') ?? '')).length],
      ['retry and netsim: a cancel ends the wait', () => ['retry', 'netsim'].every((n: string) =>
        steps(n).some((s: any) => null != s.cancel && 'request_aborted' === s.err))],
      ['ratelimit: overlapping calls are paced', () => cases('ratelimit').some((k: any) =>
        null != k.pace && k.op.some((s: any) => 1 < s.together))],
      ['paging: walks of three pages', () => 3 <= cases('paging')
        .filter((k: any) => null != k.ctrl?.paging && 3 === k.sent?.length).length],
      ['paging: query-only, path-relative and foreign links', () =>
        [/^<\?/, /^<[a-z][^:>]*\?/, /^<[a-z]+:\/\//].every((re: RegExp) => headed('paging', 'Link', re))],
      ['streaming: a whole, an empty and a cut body', () =>
        steps('streaming').some((s: any) => true === s.stream && 0 < s.items) &&
        steps('streaming').some((s: any) => true === s.stream && 0 === s.items) &&
        answers('streaming').some((r: any) => true === r.cut)],
      ['retry, telemetry and netsim: max keeps the last records', () =>
        Object.entries({ retry: 'retries', telemetry: 'spans', netsim: 'applied' })
          .every(([name, list]) => cases(name).some((k: any) => k.feature.some((f: any) =>
            name === f.name && null != f.max && f.max === k.out?.[list]?.length && f.max < k.op.length + (k.res ?? []).length)))],
      ['cache: size.max evicts, is given back, and passes a longer answer by', () => {
        const bounded = cases('cache').filter((k: any) => null != k.feature[0].size?.max)
        return bounded.some((k: any) => 0 < k.out.hit && k.op.some((s: any) => '#WRITE' === s.op)) &&
          bounded.some((k: any) => 0 < k.out.hit && k.sent?.length === k.out.miss) &&
          bounded.some((k: any) => k.op.length === k.out.bypass)
      }],
      ['retry: a misspelt option is refused by its name', () => cases('retry').some((k: any) =>
        'string' === typeof k.refused && k.feature.some((f: any) => own(f, k.refused)))],
      ['metrics: the sink is called once per operation', () => cases('metrics').some((k: any) =>
        callbackTokens(k.feature).includes('#SINK') && 1 < k.op.length && k.op.length === k.sink?.length)],
      ['metrics: a refusal at PrePoint sends nothing', () => cases('metrics').some((k: any) =>
        0 === k.sent?.length && k.op.some((s: any) => 'rbac_denied' === s.err))],
      ['cost, debug, metrics and telemetry: a callback failing on every call', () =>
        ['cost', 'debug', 'metrics', 'telemetry'].every((n: string) => cases(n).some((k: any) =>
          callbackTokens(k.feature).includes('#FAILSINK') && Array.isArray(k.sink)))],
      ['debug: an entry names its operation', () => cases('debug').some((k: any) =>
        (k.out.entries ?? []).some((e: any) => OPERATIONS.includes(e.op)))],
      ['debug: the client accept, a call accept, and the call accept over the client', () =>
        [[true, false], [false, true], [true, true]].every(([client, call]) =>
          steps('debug').some((s: any) => '#ALT' === s.op &&
            client === own(s.headers, 'accept') && call === ('#ACCEPT' === s.ctrl?.accept)))],
      ['cost: an undeclared action or accept is refused before anything is sent', () =>
        ['point_no_match', 'point_action_invalid', 'spec_accept_undeclared'].every((code: string) =>
          cases('cost').some((k: any) => 0 === k.sent?.length && 0 === k.out.total?.amount &&
            k.op.some((s: any) => code === s.err && ['#ACTION', '#ALT'].includes(s.op))))],
      ['secrets: a client credentials and a refresh scheme each send the token their endpoint answers', () =>
        ['#CLIENT', '#REFRESH'].every((tok: string) => cases('secrets').some((k: any) =>
          tok === k.options?.auth?.scheme && own(k.credential, tok) && 0 < k.exchange?.sent?.length &&
          k.feature.some((f: any) => 'secrets' === f.name && true === f['exchange.active']) &&
          undefined !== k.exchange.res[0].body?.access_token &&
          k.exchange.res[0].body.access_token === k.sent?.[0]?.credential?.[tok]))],
      ['secrets: an active secrets feature stands in for a credential a required set needs', () =>
        cases('secrets').some((k: any) => true === k.required && false === k.options?.test?.active &&
          null == k.credential && k.feature.some((f: any) => 'secrets' === f.name && true === f.active) &&
          1 === k.sent?.length && own(k.sent[0], 'credential') && null === k.sent[0].credential)],
      ['hmac: a scheme that signs is signed with the signer on', () => cases('hmac').some((k: any) =>
        '#HMAC' === k.options?.auth?.scheme && own(k.credential, '#HMAC') &&
        k.feature.some((f: any) => 'hmac' === f.name && true === f.active) &&
        true === k.sent?.[0]?.credential?.['#HMAC'] && 1 === k.out.signed)],
    ]
    assert.deepEqual(pins.filter(([, holds]) => !holds()).map(([what]) => what), [])
  })

})


// An option section belongs to no feature, so every SDK whose target has a
// corpus runner runs it.
describe('shared option corpus', () => {

  const registered = (): any => compileOption('option-test-index').option ?? {}


  test('every fixture is registered in an index that test.aontu includes', () => {
    assert.match(Fs.readFileSync(TEST_AONTU, 'utf8'), /^@"\.\/option\/option-test-index\.aontu"$/m)
    assert.deepEqual(Object.keys(registered()).sort(), optionNames(),
      'option-test-index.aontu and the fixtures beside it differ — a fixture ' +
      'the index does not name would never reach test.json')
  })


  test('no fixture is silently empty', () => {
    const empty = optionNames().filter((n) => !(0 < compileOption(n).basic?.set?.length))
    assert.deepEqual(empty, [],
      'these option fixtures compile to zero cases — every language runner fails such a section')
  })


  test('the compiled test.json matches its .aontu sources', () => {
    const want = registered()
    const got = JSON.parse(Fs.readFileSync(TEST_JSON, 'utf8')).option ?? {}
    const drift = [...new Set([...Object.keys(want), ...Object.keys(got)])].filter((name) =>
      JSON.stringify(canonical(want[name])) !== JSON.stringify(canonical(got[name])))
    assert.deepEqual(drift, [],
      'these sections of test.json are out of date — recompile the corpus and ' +
      'copy the option section back')
  })


  test('every case uses only the fields and tokens the runners read', () => {
    assert.deepEqual(optionNames().flatMap((name: string) =>
      sectionFaults(name, compileOption(name), OPTION_GRAMMAR)), [])
  })


  // Where every operation needs an argument, a runner skips each case that
  // calls one, and fails a section it has cases for and runs none of.
  test('each section runs a case in an SDK with no operation to call', () => {
    const calls = (k: any): boolean =>
      tokensIn(k).some((token: string) => token.startsWith('#OP')) || 0 < (k.feature ?? []).length
    // #WAS and #NOW are two paths of one option.
    const options = (k: any): string[] => tokensIn(k)
      .filter((token: string) => !GRAMMAR.token.includes(token))
      .map((token: string) => '#NOW' === token ? '#WAS' : token)
    const stuck = optionNames().flatMap((name: string) => {
      const cases: any[] = compileOption(name).basic.set
      return cases.filter((k: any) => calls(k) && !cases.some((other: any) =>
        !calls(other) && options(other).every((token: string) => options(k).includes(token))))
        .map((k: any) => `${name}: "${k.name}"`)
    })
    assert.deepEqual(stuck, [], 'each needs a case beside it that calls no operation, uses no ' +
      'feature and needs no other option')
  })


  test('each section pins the behaviour it was written for', () => {
    const cases = (name: string): any[] => compileOption(name).basic.set
    const live = (k: any): boolean => false === k.options?.test?.active
    const says = (text: any, ...words: string[]): boolean =>
      'string' === typeof text && words.every((word: string) => text.includes(word))
    const passes = (k: any): boolean =>
      0 < (k.op ?? []).length && k.op.every((s: any) => null == s.err)

    const pins: [string, () => boolean][] = [
      ['rename: a header set by the id of its option is on the request', () => cases('rename').some((k: any) =>
        passes(k) && Object.entries(k.options?.headers ?? {}).some(([name, value]) =>
          (k.sent ?? []).some((r: any) => value === r.headers?.[name])))],
      // The count alone lets the call outlast the failures: retry's own is lower.
      ['rename: a retry count and a delay set by id reach the feature', () => cases('rename').some((k: any) => {
        const [netsim, retry] = ['netsim', 'retry'].map((name: string) =>
          (k.feature ?? []).find((f: any) => name === f.name))
        return passes(k) && RETRY_COUNT < netsim?.['fail.times'] && netsim['fail.times'] <= retry?.count &&
          own(retry, 'delay.min')
      })],
      ['rename: a value of the wrong type, set by the id of its option, is refused', () => cases('rename').some((k: any) =>
        'string' === typeof k.options?.headers && says(k.refused, 'to be map', k.options.headers))],
      ['required: a live client without the option is refused, by its name', () => cases('required').some((k: any) =>
        live(k) && !own(k.options, '#REQUIRED') && says(k.refused, '#REQUIRED', 'required'))],
      // Only its name holds the token that skips it where no option is required.
      ['required: in test mode the option may be left unset', () => cases('required').some((k: any) =>
        !live(k) && !own(k.options, '#REQUIRED') && says(k.name, '#REQUIRED') && passes(k))],
      ['was: an option set at an earlier path is refused, naming both', () => cases('was').some((k: any) =>
        own(k.options, '#WAS') && says(k.refused, '#WAS', 'moved', '#NOW'))],
      ['was: a retired option is refused, by its name', () => cases('was').some((k: any) =>
        own(k.options, '#RETIRED') && says(k.refused, '#RETIRED', 'retired'))],
      ['credential: an API key, a bearer token and HTTP Basic each reach the request', () =>
        ['#APIKEY', '#BEARER', '#BASIC'].every((tok: string) => cases('credential').some((k: any) =>
          passes(k) && tok === k.options?.auth?.scheme && own(k.credential, tok) &&
          'string' === typeof k.sent?.[0]?.credential?.[tok])) &&
        cases('credential').some((k: any) => own(k.credential, '#BASIC') &&
          Buffer.from(k.credential['#BASIC'].user + ':' + k.credential['#BASIC'].pass).toString('base64') ===
          k.sent?.[0]?.credential?.['#BASIC'])],
      ['credential: a live client with no credential is refused where a set is required', () =>
        cases('credential').some((k: any) => true === k.required && live(k) && null == k.credential &&
          null == k.options?.auth && says(k.refused, 'requires a credential'))],
      ['credential: the refusal names the options of the scheme the client chose', () =>
        cases('credential').some((k: any) => true === k.required && live(k) && null == k.credential &&
          SCHEMES.includes(k.options?.auth?.scheme) && says(k.refused, 'requires a credential', 'set the '))],
      ['credential: auth off, test mode and an active station each send no credential a required set needs', () =>
        [(k: any) => live(k) && false === k.options?.auth?.active,
          (k: any) => true === k.options?.test?.active,
          (k: any) => live(k) && (k.options?.extend ?? []).some((f: any) => 'station' === f.name) &&
            (k.feature ?? []).some((f: any) => 'station' === f.name && true === f.active),
        ].every((exempt: (k: any) => boolean) => cases('credential').some((k: any) =>
          true === k.required && exempt(k) && passes(k) && sentNone(k)))],
      ['credential: with no set required, a live client of a declared scheme sends no credential', () =>
        cases('credential').some((k: any) => false === k.required && live(k) && null == k.credential &&
          null == k.feature && passes(k) && sentNone(k))],
      ['credential: with no set required, a client whose scheme needs a feature that is off is built', () =>
        [['#HMAC', 'hmac'], ['#CLIENT', 'secrets']].every(([tok, feature]) =>
          cases('credential').some((k: any) => false === k.required && live(k) &&
            tok === k.options?.auth?.scheme && own(k.credential, tok) &&
            (k.feature ?? []).some((f: any) => feature === f.name && false === f.active) &&
            passes(k) && sentNone(k)))],
      ['credential: a scheme that signs is refused with the signer off where a set is required', () =>
        cases('credential').some((k: any) => true === k.required && live(k) &&
          '#HMAC' === k.options?.auth?.scheme && own(k.credential, '#HMAC') &&
          (k.feature ?? []).some((f: any) => 'hmac' === f.name && false === f.active) &&
          says(k.refused, 'signs every request'))],
    ]
    assert.deepEqual(pins.filter(([, holds]) => !holds()).map(([what]) => what), [])
  })

})


// Each names a declared scheme of one kind, read from the client's config.
const SCHEMES = ['#APIKEY', '#BEARER', '#BASIC', '#CLIENT', '#REFRESH', '#HMAC']

// What the corpus runners read in a feature case, by where it sits in one.
// A credential names its values by the slot of the scheme they fill.
const GRAMMAR: Record<string, string[]> = {
  case: ['name', 'feature', 'options', 'refused', 'required', 'credential', 'exchange', 'res',
    'ctrl', 'op', 'sent', 'sink', 'pace', 'out'],
  res: ['status', 'headers', 'body', 'throw', 'cut', 'delay'],
  step: ['op', 'err', 'ctrl', 'args', 'headers', 'wait', 'cancel', 'within', 'together',
    'stream', 'items'],
  sent: ['path', 'query', 'headers', 'body', 'credential'],
  pace: ['ms', 'max'],
  exchange: ['res', 'sent'],
  credential: ['key', 'token', 'user', 'pass', 'id', 'secret', 'scope', 'refresh'],
  token: ['#OP1', '#OP2', '#READ', '#WRITE', '#ITEM', '#OTHER', '#ACTION', '#ALT',
    '#ACTNAME', '#ACCEPT', '#SINK', '#FAILSINK', ...SCHEMES],
}

// An option case has no feature whose record `out` names, and its runner
// replaces these tokens alone.
const OPTION_GRAMMAR: Record<string, string[]> = {
  ...GRAMMAR,
  case: GRAMMAR.case.filter((field: string) => 'out' !== field),
  token: ['#OP1', '#OP2', '#SINK', '#FAILSINK', '#WAS', '#NOW', '#RETIRED', '#REQUIRED', ...SCHEMES],
}

// How often the retry feature tries again when no option says.
const RETRY_COUNT = 2

// The tokens a step's `op` may name; the others stand for values.
const OPERATIONS = ['#OP1', '#OP2', '#READ', '#WRITE', '#ITEM', '#OTHER', '#ACTION', '#ALT']

const CALLBACKS = ['#SINK', '#FAILSINK']

// A refused case builds no client, so a runner reads nothing else in it.
const REFUSED_CASE = ['name', 'feature', 'options', 'refused', 'required', 'credential']


function own(map: any, key: string): boolean {
  return null != map && Object.prototype.hasOwnProperty.call(map, key)
}


// The option values a runner replaces with a function: whole values only.
function callbackTokens(node: any): string[] {
  if (Array.isArray(node)) { return node.flatMap(callbackTokens) }
  if (null != node && 'object' === typeof node) { return Object.values(node).flatMap(callbackTokens) }
  return CALLBACKS.includes(node) ? [node] : []
}


function tokensIn(kase: any): string[] {
  return JSON.stringify(kase).match(/#[A-Z][A-Z0-9]*/g) ?? []
}


function grammarUsed(kase: any): string[] {
  const fields = (part: string, maps: any[]) =>
    maps.flatMap((m: any) => Object.keys(m ?? {}).map((field: string) => part + ' ' + field))
  return [
    ...fields('case', [kase]),
    ...fields('res', [...(kase.res ?? []), ...(kase.exchange?.res ?? [])]),
    ...fields('step', kase.op ?? []),
    ...fields('sent', [...(kase.sent ?? []), ...(kase.exchange?.sent ?? [])]),
    ...fields('pace', null == kase.pace ? [] : [kase.pace]),
    ...fields('exchange', null == kase.exchange ? [] : [kase.exchange]),
    ...fields('credential', Object.values(kase.credential ?? {})),
    ...tokensIn(kase).map((t: string) => 'token ' + t),
  ]
}


// A case that sends one request, carrying nothing where a declared scheme
// places a credential.
function sentNone(kase: any): boolean {
  return 1 === kase.sent?.length && own(kase.sent[0], 'credential') && null === kase.sent[0].credential
}


// A map whose keys are scheme tokens.
function bySchemes(map: any): boolean {
  return null != map && 'object' === typeof map && !Array.isArray(map) &&
    Object.keys(map).every((key: string) => SCHEMES.includes(key))
}


function sectionFaults(section: string, compiled: any, grammar: Record<string, string[]>): string[] {
  const names = compiled.basic.set.map((kase: any) => kase.name)
  return compiled.basic.set.flatMap((kase: any, i: number) => [
    ...grammarFaults(kase, grammar),
    ...(i === names.indexOf(kase.name) ? [] : ['the name is not unique']),
  ].map((fault: string) => `${section}: "${kase.name}": ${fault}`))
}


function grammarFaults(kase: any, grammar: Record<string, string[]>): string[] {
  const recorded = grammar.case.includes('out')
  const faults = grammarUsed(kase)
    .filter((use: string) => !grammar[use.split(' ')[0]].includes(use.slice(use.indexOf(' ') + 1)))
    .map((use: string) => use + ' is read by no runner')

  if ('string' !== typeof kase.name || '' === kase.name) {
    faults.push('the case has no name')
  }
  if ((recorded || null != kase.feature) &&
    (!Array.isArray(kase.feature) || !kase.feature.every((f: any) => 'string' === typeof f?.name))) {
    faults.push('feature is not a list of named features')
  }
  const callbacks = callbackTokens(kase.feature)
  if (tokensIn(kase).filter((t: string) => CALLBACKS.includes(t)).length !== callbacks.length) {
    faults.push('#SINK and #FAILSINK are read only as a whole option value in feature')
  }
  if (null != kase.required && 'boolean' !== typeof kase.required) {
    faults.push('required is not true or false')
  }
  if (null != kase.credential && (!bySchemes(kase.credential) ||
    !Object.values(kase.credential).every((slots: any) =>
      null != slots && 'object' === typeof slots && !Array.isArray(slots)))) {
    faults.push('credential is not a map of scheme tokens, each to the values of its slots')
  }
  const sent = [...(kase.sent ?? []), ...(kase.exchange?.sent ?? [])]
  if (sent.some((r: any) => null != r?.credential && !bySchemes(r.credential))) {
    faults.push('a credential in sent is not null or a map of scheme tokens')
  }
  if (null != kase.exchange && (!Array.isArray(kase.exchange.res) || 0 === kase.exchange.res.length)) {
    faults.push('exchange scripts no answer in res')
  }

  if (null != kase.refused) {
    if ('string' !== typeof kase.refused || '' === kase.refused) {
      faults.push('refused is not the text the refusal must name')
    }
    faults.push(...Object.keys(kase).filter((field: string) => !REFUSED_CASE.includes(field))
      .map((field: string) => 'case ' + field + ' is read by no runner in a refused case'))
    return faults
  }

  if (!Array.isArray(kase.op) || 0 === kase.op.length ||
    !kase.op.every((s: any) => OPERATIONS.includes(s?.op))) {
    faults.push('op is not a list of steps, each naming an operation token')
  }
  if (recorded && (null == kase.out || 'object' !== typeof kase.out || Array.isArray(kase.out))) {
    faults.push('out is not a map')
  }
  if (null != kase.pace && !GRAMMAR.pace.every((f: string) => 'number' === typeof kase.pace[f])) {
    faults.push('pace needs both ms and max')
  }
  if (null != kase.sink && (!Array.isArray(kase.sink) || 0 === callbacks.length)) {
    faults.push('sink is not a list of what a #SINK or #FAILSINK was called with')
  }
  return faults
}


// The body codec sections sit beside `basic` in their primary fixtures. A
// runner skips one its project's test.json lacks, so a missing one passes
// silently.
const CODEC_SECTIONS: [string, string][] = [
  ['prepareBody', 'form'], ['prepareBody', 'multipart'], ['prepareBody', 'raw'],
  ['makeFetchDef', 'encoded'], ['resultBody', 'raw'], ['clean', 'binary'],
]

const CODEC_ENTRY = ['name', 'ctx', 'args', 'out', 'err', 'match']

const CODEC_MARKERS = ['source$', 'bytes$']

// The rust and zig runners skip these by name: their data holds no source.
const INEXPRESSIBLE = [
  'multipart: a source nested in other data is refused',
  'multipart: a source in the match is refused',
  'a source in a record',
]


function codecSet(fn: string, kind: string): any[] {
  return compile(fn)[kind]?.set ?? []
}


function markersIn(node: any): [string, any][] {
  if (Array.isArray(node)) { return node.flatMap(markersIn) }
  if (null == node || 'object' !== typeof node) { return [] }
  return Object.keys(node).flatMap((key: string) => [
    ...(CODEC_MARKERS.includes(key) ? [[key, node[key]] as [string, any]] : []),
    ...markersIn(node[key]),
  ])
}


function stringsIn(node: any): string[] {
  if ('string' === typeof node) { return [node] }
  if (Array.isArray(node)) { return node.flatMap(stringsIn) }
  if (null == node || 'object' !== typeof node) { return [] }
  return Object.keys(node).flatMap((key: string) => [key, ...stringsIn(node[key])])
}


describe('the body codec sections', () => {

  test('each section has cases', () => {
    const empty = CODEC_SECTIONS.filter(([fn, kind]) => 0 === codecSet(fn, kind).length)
      .map(([fn, kind]) => fn + '.' + kind)
    assert.deepEqual(empty, [])
  })


  test('every entry uses only the fields and markers the runners read', () => {
    const bad: string[] = []
    for (const [fn, kind] of CODEC_SECTIONS) {
      const named = new Set<string>()
      for (const entry of codecSet(fn, kind)) {
        const at = `${fn}.${kind}: "${entry.name}": `
        bad.push(...Object.keys(entry).filter((field: string) => !CODEC_ENTRY.includes(field))
          .map((field: string) => at + field + ' is read by no runner'))
        if ('string' !== typeof entry.name || '' === entry.name) { bad.push(at + 'no name') }
        if (named.has(entry.name)) { bad.push(at + 'the name is not unique') }
        named.add(entry.name)
        if ((null == entry.ctx) === (null == entry.args)) { bad.push(at + 'needs ctx or args') }
        if (null == entry.out && null == entry.err && null == entry.match) {
          bad.push(at + 'asserts nothing')
        }
        for (const [marker, bytes] of markersIn([entry.ctx, entry.args])) {
          if ('string' !== typeof bytes || [...bytes].some((c: string) => 0xff < c.codePointAt(0)!)) {
            bad.push(at + marker + ' is not latin1 text')
          }
        }
        const spec = (entry.args ?? []).indexOf('spec$')
        if (-1 !== spec && ('clean.binary' !== fn + '.' + kind || 1 !== spec)) {
          bad.push(at + 'spec$ is read only as the second argument in clean.binary')
        }
      }
    }
    assert.deepEqual(bad, [])
  })


  test('no string holds U+0000, which the c runner\'s reader refuses', () => {
    const compiled = JSON.parse(Fs.readFileSync(TEST_JSON, 'utf8'))
    const nul = stringsIn(compiled).filter((s: string) => s.includes('\u0000'))
    assert.deepEqual(nul, [])
  })


  test('each name the rust and zig runners skip names one entry', () => {
    const names = CODEC_SECTIONS.flatMap(([fn, kind]) =>
      codecSet(fn, kind).map((entry: any) => entry.name))
    assert.deepEqual(INEXPRESSIBLE.filter((name: string) =>
      1 !== names.filter((n: string) => name === n).length), [])
  })


  test('each section pins the behaviour it was written for', () => {
    const errs = (fn: string, kind: string): string[] =>
      codecSet(fn, kind).map((e: any) => e.err).filter((e: any) => 'string' === typeof e)
    const bodies = (fn: string, kind: string): any[] =>
      codecSet(fn, kind).map((e: any) => e.out?.body).filter((b: any) => null != b)
    const described = (type: string) => bodies('clean', 'binary')
      .some((b: any) => 'bytes' === b['binary$'] && type === b.type && 0 < b.size)

    const pins: [string, () => boolean][] = [
      ['prepareBody.form: escaping, a file field, and a source refused', () =>
        bodies('prepareBody', 'form').some((b: string) => b.includes('%C3%A9+')) &&
        bodies('prepareBody', 'form').some((b: string) => /^file=RIFF%FF/.test(b)) &&
        errs('prepareBody', 'form').some((e: string) => e.includes('"name"'))],
      ['prepareBody.multipart: no header breaks out of a part', () =>
        bodies('prepareBody', 'multipart').some((b: string) =>
          b.includes('name="a%22b%0D%0AX-Evil: 1%5C"') && b.includes('filename="we%22ird%0D%0A.wav"'))],
      ['prepareBody.multipart: a file part keeps its base name only', () =>
        bodies('prepareBody', 'multipart').some((b: string) => b.includes('filename="take two.wav"'))],
      ['prepareBody.multipart: each refusal', () =>
        ['line break', '"title"', '"meta.inner.0"', '"id"'].every((part: string) =>
          errs('prepareBody', 'multipart').some((e: string) => e.includes(part)))],
      ['prepareBody.raw: a source, bytes, text, and a source refused', () =>
        3 <= bodies('prepareBody', 'raw').length &&
        errs('prepareBody', 'raw').some((e: string) => e.includes('"cover"'))],
      ['makeFetchDef.encoded: each body kind, and JSON for a JSON point', () =>
        ['form', 'multipart', 'raw', 'json'].every((kind: string) =>
          codecSet('makeFetchDef', 'encoded').some((e: any) => kind === e.ctx.point?.body?.kind)) &&
        bodies('makeFetchDef', 'encoded').includes('"x"')],
      ['resultBody.raw: text under $body, a binary read, and both bounds', () =>
        codecSet('resultBody', 'raw').some((e: any) => null != e.match?.ctx?.result?.body?.['$body']) &&
        codecSet('resultBody', 'raw').some((e: any) => null != e.match?.ctx?.ctrl?.transfer?.bytes) &&
        errs('resultBody', 'raw').some((e: string) => /bytes exceeds limit\.buffer/.test(e)) &&
        errs('resultBody', 'raw').some((e: string) => /is longer than limit\.buffer/.test(e))],
      ['clean.binary: a raw, a multipart and a form body described, text kept', () =>
        described('audio/wav') && described('multipart/form-data; boundary=BOUNDARY') &&
        described('application/x-www-form-urlencoded') &&
        bodies('clean', 'binary').some((b: any) => 'string' === typeof b)],
    ]
    assert.deepEqual(pins.filter(([, holds]) => !holds()).map(([what]) => what), [])
  })
})


// The sets for the secrets inside a text, each with the fields its runners read.
// A runner skips one its project's test.json lacks.
const MASKING: Record<string, string[]> = {
  text: ['value', 'clean'],
  link: ['value', 'clean', 'links', 'result', 'response', 'reqdata', 'data'],
}

const MASKING_CLEAN = ['active', 'values', 'hint', 'mask']


describe('the masking sets', () => {

  const kases = (kind: string): any[] => codecSet('clean', kind)
  const others = (node: any, known: string[]): string[] =>
    Object.keys(node ?? {}).filter((field) => !known.includes(field))


  test('every case uses only the fields the runners read', () => {
    const bad: string[] = []
    for (const kind of Object.keys(MASKING)) {
      const names = kases(kind).map((kase) => kase.name)
      if (0 === names.length) { bad.push(kind + ' has no case') }
      bad.push(...names.filter((name, i) => i !== names.indexOf(name)).map((name) => name + ': not unique'))
      for (const kase of kases(kind)) {
        const unread = [
          ...others(kase, ['name', 'in', 'out']), ...others(kase.in, MASKING[kind]),
          ...others(kase.in.clean, MASKING_CLEAN), ...others(kase.in.result, ['body', 'text']),
          ...others(kase.in.response, ['headers']),
        ]
        bad.push(...unread.map((field) => `${kase.name}: ${field} is read by no runner`))
        if (null == kase.in.value || null == kase.out) { bad.push(kase.name + ': needs value and out') }
        if (null != kase.in.clean?.hint && /[^\x00-\x7f]/.test(JSON.stringify(kase))) {
          bad.push(kase.name + ': a hint counts characters, or bytes, by the target')
        }
      }
    }
    assert.deepEqual(bad, [])
  })


  test('each set pins the behaviour it was written for', () => {
    const MASK = '[redacted]'
    const pins: [string, string, (held: any, out: any) => boolean][] = [
      ['text', 'a number', ({ value }, out) => /token": *\d/.test(value) && !/token": *\d/.test(out)],
      ['text', 'a null stays', ({ value }, out) => value === out && value.includes('"token":null')],
      ['text', 'JSON in a JSON string', (_held, out) => String(out).includes('\\":\\"' + MASK)],
      ['text', 'a text cut inside a value', ({ value }, out) =>
        /"[^"]*token":"[^"]+$/.test(value) && out.endsWith(MASK + '"')],
      ['text', 'a registered value hides no field', ({ clean }, out) =>
        !!clean?.values?.includes('token') && String(out).includes(`"${MASK}":"${MASK}"`)],
      ['link', 'percent-encoded', ({ value }, out) => /%3A%2F%2F/.test(value) && !/%3A%2F%2F/.test(out)],
      ['link', 'in base64', ({ value }, out) => /Basic aHR0c/.test(value) && !/Basic aHR0c/.test(out)],
      ['link', 'its slashes escaped', ({ value }, out) =>
        String(value).includes('https:\\/') && !String(out).includes('https:\\/')],
      ['link', 'another URL stays', (_held, out) => /https:.*\[redacted\]/.test(String(out))],
      ...['result', 'response', 'reqdata', 'data'].map((from) =>
        ['link', 'a link held in ' + from, (held: any, out: any) =>
          null != held[from] && String(out).includes(MASK)] as [string, string, (held: any, out: any) => boolean]),
    ]
    assert.deepEqual(pins.filter(([kind, , holds]) => !kases(kind).some((kase) => holds(kase.in, kase.out)))
      .map(([kind, what]) => kind + ': ' + what), [])
  })
})


// The lines of one job of the scaffold's ci.yml, comments left out.
function ciJob(job: string): string[] {
  const lines = Fs.readFileSync(CI, 'utf8').split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('#'))
  const start = lines.indexOf(`  ${job}:`)
  assert.notEqual(start, -1, 'ci.yml has no job ' + job)
  const end = lines.findIndex((line, i) => start < i && /^ {2}[\w-]+:$/.test(line))
  return lines.slice(start, -1 === end ? lines.length : end)
}


function ciSteps(job: string[]): string[][] {
  const steps: string[][] = []
  for (const line of job) {
    if (/^ {6}- /.test(line)) {
      steps.push([line])
    }
    else if (0 < steps.length && /^ {8}/.test(line)) {
      steps[steps.length - 1].push(line)
    }
  }
  return steps
}


// A `with:` input of a step: an inline value, or the lines of a `|` block.
function ciInput(step: string[], input: string): string[] {
  const at = step.findIndex((line) => line.startsWith(' '.repeat(10) + input + ':'))
  if (-1 === at) {
    return []
  }
  const inline = step[at].slice(step[at].indexOf(':') + 1).trim()
  if ('|' !== inline) {
    return [inline]
  }
  const end = step.findIndex((line, i) => at < i && !line.startsWith(' '.repeat(12)))
  return step.slice(at + 1, -1 === end ? step.length : end).map((line) => line.trim())
}


describe('generated-SDK CI covers every target', () => {

  // TARGETS is the list the CLI takes a positional target from. A target with
  // no CI job is generated into consumer repos and never compiled there.
  test('each target has a job', () => {
    assert.ok(TARGETS.includes('py-data') && TARGETS.includes('lean'),
      'the packaged and data targets are targets too')
    const ci = Fs.readFileSync(CI, 'utf8')
    const jobs = [...ci.matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1])
    const missing = TARGETS.filter((t) => !jobs.includes(t))
    assert.deepEqual(missing, [],
      'these targets are generated but never built or tested in a consumer ' +
      'repo — add a job to project/standard/.github/workflows/ci.yml')
  })

  test('the advisory tier is documented, not implicit', () => {
    const ci = Fs.readFileSync(CI, 'utf8')
    assert.match(ci, /COVERAGE TIERS/,
      'continue-on-error jobs must be explained, or a permanently-red ' +
      'advisory job becomes an invisible blind spot')
  })


  // A library a generated suite loads that its job leaves out either fails
  // the suite or leaves its tests pending, which still reads as green.
  test('each job installs the libraries its suite loads, before the suite', () => {
    const libraries: Record<string, string[]> = {
      lua: ['luarocks install busted', 'luarocks install luasocket',
        'luarocks install luasec'],
      py: ['pip install pytest'],
      'py-data': ['pip install pytest pandas'],
      c: ['libssl-dev'],
    }
    const lines = Fs.readFileSync(CI, 'utf8').split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('#'))
    const missing = Object.entries(libraries).flatMap(([job, installs]) => {
      const start = lines.indexOf(`  ${job}:`)
      const end = lines.findIndex((line, i) => start < i && /^ {2}[\w-]+:$/.test(line))
      const steps = lines.slice(start, -1 === end ? lines.length : end)
      const suite = steps.findIndex((line) => line.includes(`make -C ${job} test`))
      return installs
        .filter((install) => {
          const at = steps.findIndex((line) => line.includes(install))
          return -1 === start || -1 === suite || -1 === at || suite < at
        })
        .map((install) => `${job}: ${install}`)
    })
    assert.deepEqual(missing, [])
  })

  // Their go.mod requires the SDK at its release version, which a go.work
  // replaces with the checkout's go/; `go mod tidy` reads no workspace.
  test('go-cli and go-mcp build against the go/ of the same commit', () => {
    for (const job of ['go-cli', 'go-mcp']) {
      const steps = ciJob(job)
      const work = steps.findIndex((line) => /^\s*make go\.work$/.test(line))
      const build = steps.findIndex((line) => /^\s*go build \.\/\.\.\.$/.test(line))
      assert.ok(-1 < work && work < build, job + ': make go.work before go build')
      assert.ok(!steps.some((line) => /go mod tidy/.test(line)), job + ': no go mod tidy')
      assert.ok(!steps.some((line) => /GOSUMDB/.test(line)), job + ': no GOSUMDB')
    }
  })

  test('the java job keeps the Maven repository between runs', () => {
    const steps = ciJob('java')
    const setup = steps.findIndex((line) => /uses: actions\/setup-java@/.test(line))
    const cache = steps.findIndex((line) => /^\s*cache: maven$/.test(line))
    const suite = steps.findIndex((line) => line.includes('make -C java test'))
    assert.ok(-1 < setup && setup < cache && cache < suite, 'java: setup-java with cache: maven')
  })

  // A hung job would otherwise hold its runner for GitHub's six-hour default,
  // and every superseded push would run to the end.
  test('every job has a timeout, and a pull request cancels its superseded run', () => {
    const ci = Fs.readFileSync(CI, 'utf8')
    const jobs = [...ci.split(/^jobs:$/m)[1].matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1])
    assert.ok(TARGETS.every((t) => jobs.includes(t)))
    const untimed = jobs.filter((job) =>
      !ciJob(job).some((line) => /^ {4}timeout-minutes: 60$/.test(line)))
    assert.deepEqual(untimed, [])
    // A group shared by the pushes to main would cancel a run still waiting
    // when the next push arrives, so only `pull_request` runs share one.
    assert.ok(ci.includes([
      'concurrency:',
      "  group: ci-${{ github.event_name == 'pull_request' && github.ref || github.run_id }}",
      "  cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
      '',
    ].join('\n')), 'ci.yml: a concurrency group per pull request, and per run otherwise')
  })

  // setup-go keys its default cache on a go.mod at the repository root, which
  // an SDK repository does not have.
  test('the lean job caches elan and .lake, and every setup-go names its cache', () => {
    const lean = ciJob('lean').join('\n')
    assert.match(lean, /uses: actions\/cache@[0-9a-f]{40} .*\n.*\n\s+path: ~\/\.elan\n\s+key: \S+/,
      'lean: cache ~/.elan')
    assert.match(lean, /restore-keys:/, 'lean: .lake falls back to the last build')
    const goJobs: Record<string, RegExp> = {
      go: /^\s+cache: false$/,
      'go-cli': /^\s+cache-dependency-path: go-cli\/go\.sum$/,
      'go-mcp': /^\s+cache-dependency-path: go-mcp\/go\.sum$/,
    }
    for (const [job, setting] of Object.entries(goJobs)) {
      const steps = ciJob(job)
      const setup = steps.findIndex((line) => /uses: actions\/setup-go@/.test(line))
      const run = steps.findIndex((line, i) => setup < i && /^\s+- /.test(line))
      assert.ok(steps.slice(setup, run).some((line) => setting.test(line)), job + ': ' + setting)
    }
  })

  // Lake does not relink an executable when an object its response file names
  // changes, and the secrets stubs reach the link that way.
  test('the lean job caches compiled modules and no linked executable', () => {
    const paths = ciSteps(ciJob('lean'))
      .filter((step) => step.some((line) => /uses: actions\/cache@/.test(line)))
      .flatMap((step) => ciInput(step, 'path'))
      .filter((path) => path.startsWith('lean/'))
    assert.deepEqual(paths, ['lean/.lake/build/lib', 'lean/.lake/build/ir'])
  })

  // setup-go's cache restores GOCACHE, where go test keeps its results.
  test('no go test in a job with a setup-go cache reports a cached result', () => {
    const cached = ['go', 'go-cli', 'go-mcp'].filter((job) => ciSteps(ciJob(job)).some((step) =>
      step.some((line) => /uses: actions\/setup-go@/.test(line)) &&
      'false' !== ciInput(step, 'cache')[0]))
    const stale = cached.filter((job) => ciJob(job).some((line) =>
      /\bgo test\b/.test(line) && !/\bgo test -count=1\b/.test(line)))
    assert.deepEqual({ cached, stale }, { cached: ['go-cli', 'go-mcp'], stale: [] })
  })

  // The generated ts package builds in its pretest script, from an empty
  // dist-test/, so a build step before npm test compiles the SDK twice.
  test('the ts job leaves the build to npm test', () => {
    const runs = ciSteps(ciJob('ts')).flatMap((step) => step
      .filter((line) => /^ {8}run: /.test(line))
      .map((line) => line.replace(/^ {8}run: /, '')))
    assert.deepEqual(runs, ['cd ts && npm install --no-audit --no-fund', 'cd ts && npm test'])
  })
})

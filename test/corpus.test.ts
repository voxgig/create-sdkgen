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
      'point_action_required']) {
      assert.ok(codes.includes(code),
        `makePoint: the ${code} branch is not asserted`)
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
    const bad: string[] = []
    for (const name of featureNames()) {
      const named = new Set<string>()
      for (const kase of compileFeature(name).basic.set) {
        const at = `${name}: "${kase.name}": `
        bad.push(...grammarFaults(kase).map((fault: string) => at + fault))
        if (named.has(kase.name)) { bad.push(at + 'the name is not unique') }
        named.add(kase.name)
      }
    }
    assert.deepEqual(bad, [])
  })


  // The converse: a field or token no case uses holds no runner to it.
  test('every field and token the runners read is exercised', () => {
    const used = new Set(featureNames().flatMap((name: string) =>
      compileFeature(name).basic.set.flatMap(grammarUsed)))
    const unused = Object.entries(GRAMMAR)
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
    ]
    assert.deepEqual(pins.filter(([, holds]) => !holds()).map(([what]) => what), [])
  })

})


// What the feature corpus runners read, by where it sits in a case.
const GRAMMAR: Record<string, string[]> = {
  case: ['name', 'feature', 'refused', 'res', 'ctrl', 'op', 'sent', 'sink', 'pace', 'out'],
  res: ['status', 'headers', 'body', 'throw', 'cut', 'delay'],
  step: ['op', 'err', 'ctrl', 'args', 'headers', 'wait', 'cancel', 'within', 'together',
    'stream', 'items'],
  sent: ['path', 'query'],
  pace: ['ms', 'max'],
  token: ['#OP1', '#OP2', '#READ', '#WRITE', '#ITEM', '#OTHER', '#ACTION', '#ALT',
    '#ACTNAME', '#ACCEPT', '#SINK', '#FAILSINK'],
}

// The tokens a step's `op` may name; the others stand for values.
const OPERATIONS = ['#OP1', '#OP2', '#READ', '#WRITE', '#ITEM', '#OTHER', '#ACTION', '#ALT']

const CALLBACKS = ['#SINK', '#FAILSINK']

// A refused case builds no client, so a runner reads nothing else in it.
const REFUSED_CASE = ['name', 'feature', 'refused']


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
    ...fields('res', kase.res ?? []),
    ...fields('step', kase.op ?? []),
    ...fields('sent', kase.sent ?? []),
    ...fields('pace', null == kase.pace ? [] : [kase.pace]),
    ...tokensIn(kase).map((t: string) => 'token ' + t),
  ]
}


function grammarFaults(kase: any): string[] {
  const faults = grammarUsed(kase)
    .filter((use: string) => !GRAMMAR[use.split(' ')[0]].includes(use.slice(use.indexOf(' ') + 1)))
    .map((use: string) => use + ' is read by no runner')

  if ('string' !== typeof kase.name || '' === kase.name) {
    faults.push('the case has no name')
  }
  if (!Array.isArray(kase.feature) || !kase.feature.every((f: any) => 'string' === typeof f?.name)) {
    faults.push('feature is not a list of named features')
  }
  const callbacks = callbackTokens(kase.feature)
  if (tokensIn(kase).filter((t: string) => CALLBACKS.includes(t)).length !== callbacks.length) {
    faults.push('#SINK and #FAILSINK are read only as a whole option value in feature')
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
  if (null == kase.out || 'object' !== typeof kase.out || Array.isArray(kase.out)) {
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
})

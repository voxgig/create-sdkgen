/* Copyright (c) 2026 Richard Rodger, MIT License */


import { describe, test } from 'node:test'
import { deepEqual, equal, match, ok, throws } from 'node:assert'


const Toolchain = require('../build/toolchain.js')


type Peers = Record<string, string>
type Pkg = {
  latest: string
  versions: string[]
  peers?: Record<string, Peers>
  optional?: Record<string, string[]>
}


// Stands in for the registry: `admits` answers from a table of the
// versions each range admits, exactly as `npm view <name>@<range>` would.
function registry(pkgs: Record<string, Pkg>, admits: Record<string, string[]>,
  fail?: (kind: string, args: string[]) => void) {
  const guard = (kind: string, args: string[]) => fail && fail(kind, args)
  return {
    latest: (name: string) => (guard('latest', [name]), pkgs[name].latest),
    versions: (name: string) => (guard('versions', [name]), pkgs[name].versions),
    admits: (name: string, range: string) => {
      guard('admits', [name, range])
      const tilde = /^~(\d+\.\d+)\.(\d+)$/.exec(range)
      if (tilde) {
        return pkgs[name].versions.filter((v) =>
          v.startsWith(tilde[1] + '.') && Number(v.split('.')[2]) >= Number(tilde[2]))
      }
      const key = name + '@' + range
      if (!(key in admits)) throw new Error('no table row for ' + key)
      return admits[key]
    },
    peers: (name: string, version: string) => {
      guard('peers', [name, version])
      const meta: Record<string, { optional: boolean }> = {}
      for (const p of (pkgs[name].optional || {})[version] || []) meta[p] = { optional: true }
      return {
        peerDependencies: (pkgs[name].peers || {})[version] || {},
        peerDependenciesMeta: meta,
      }
    },
  }
}


function manifest(pins: Record<string, string>) {
  return JSON.stringify({ devDependencies: pins }, null, 2) + '\n'
}


function runWith(args: string[], text: string, reg: any, names?: string[]) {
  const lines: string[] = []
  let written: string | null = null
  const code = Toolchain.run(args, {
    registry: reg,
    names,
    read: () => text,
    write: (t: string) => { written = t },
    log: (l: string) => lines.push(l),
  })
  return { code, lines, written: written as string | null, out: lines.join('\n') }
}


const A = '@voxgig/apidef'
const M = '@voxgig/model'
const S = '@voxgig/sdkgen'
const D = '@voxgig/docgen'


// The registry as it stood when apidef 9.0.0 was published.
function today(): { pkgs: Record<string, Pkg>, admits: Record<string, string[]> } {
  return {
    pkgs: {
      [A]: {
        latest: '9.0.0',
        versions: ['8.24.0', '8.25.0', '8.39.0', '8.40.0', '9.0.0'],
        peers: {
          '9.0.0': { aontu: '>=0.76.0', graphql: '>=16' },
          '8.40.0': { aontu: '>=0.76.0', graphql: '>=16' },
        },
        optional: { '9.0.0': ['graphql'], '8.40.0': ['graphql'] },
      },
      [M]: {
        latest: '12.0.3',
        versions: ['12.0.0', '12.0.3'],
        peers: { '12.0.3': { pino: '>=10' } },
      },
      [S]: {
        latest: '4.66.1',
        versions: ['4.25.0', '4.66.0', '4.66.1'],
        peers: {
          '4.66.1': { aontu: '>=0.76.3', [A]: '>=8.25.0 <9.0.0', [D]: '>=0.27.0' },
        },
        optional: { '4.66.1': [D] },
      },
      [D]: {
        latest: '0.30.11',
        versions: ['0.27.0', '0.30.10', '0.30.11'],
        peers: { '0.30.11': { aontu: '>=0.75.0', [S]: '>=4.25.0' } },
      },
    },
    admits: {
      [A + '@>=8.25.0 <9.0.0']: ['8.25.0', '8.39.0', '8.40.0'],
      [D + '@>=0.27.0']: ['0.27.0', '0.30.10', '0.30.11'],
      [S + '@>=4.25.0']: ['4.25.0', '4.66.0', '4.66.1'],
    },
  }
}

const PINNED = { [A]: '~8.40.0', [M]: '~12.0.3', [S]: '~4.66.1', [D]: '~0.30.11' }


describe('toolchain', () => {

  test('a set whose latest versions accept each other moves to them', () => {
    const { pkgs, admits } = today()
    pkgs[S].peers!['4.66.1'][A] = '>=8.25.0'
    admits[A + '@>=8.25.0'] = ['8.25.0', '8.39.0', '8.40.0', '9.0.0']
    const r = runWith([], manifest(PINNED), registry(pkgs, admits))
    equal(r.code, Toolchain.EXIT.ok)
    deepEqual(JSON.parse(r.written!).devDependencies, { ...PINNED, [A]: '~9.0.0' })
    match(r.out, /@voxgig\/apidef ~8\.40\.0 -> ~9\.0\.0/)
    ok(!/held/.test(r.out))
  })

  test('today: apidef 9.0.0 is held at ~8.40.0 by sdkgen, and the pins stay as they are', () => {
    const { pkgs, admits } = today()
    const r = runWith([], manifest(PINNED), registry(pkgs, admits))
    equal(r.code, Toolchain.EXIT.ok)
    equal(r.written, null)
    match(r.out, /^@voxgig\/apidef ~8\.40\.0 held: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/apidef >=8\.25\.0 <9\.0\.0, which excludes the latest 9\.0\.0$/m)
  })

  test('today, checked: a held pin is reported as held, not as lagging', () => {
    const { pkgs, admits } = today()
    const r = runWith(['--check'], manifest(PINNED), registry(pkgs, admits))
    equal(r.code, Toolchain.EXIT.ok)
    match(r.out, /the manifest's pins accept each other/)
    match(r.out, /apidef ~8\.40\.0 held: .*excludes the latest 9\.0\.0/)
    ok(!/lag the registry/.test(r.out))
  })

  test('a pin behind its held version is written at the held version', () => {
    const { pkgs, admits } = today()
    const r = runWith([], manifest({ ...PINNED, [A]: '~8.39.0' }), registry(pkgs, admits))
    equal(r.code, Toolchain.EXIT.ok)
    equal(JSON.parse(r.written!).devDependencies[A], '~8.40.0')
    match(r.out, /held/)

    const c = runWith(['--check'], manifest({ ...PINNED, [A]: '~8.39.0' }), registry(pkgs, admits))
    equal(c.code, Toolchain.EXIT.lag)
    match(c.out, /@voxgig\/apidef ~8\.39\.0 -> ~8\.40\.0/)
  })

  test('a pinned set that refuses itself fails the check, naming both packages and the range', () => {
    const { pkgs, admits } = today()
    pkgs[A].peers!['9.0.1'] = {}
    pkgs[A].versions.push('9.0.1')
    const r = runWith(['--check'], manifest({ ...PINNED, [A]: '~9.0.0' }), registry(pkgs, admits))
    equal(r.code, Toolchain.EXIT.conflict)
    match(r.out, /conflict: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/apidef >=8\.25\.0 <9\.0\.0, which excludes the pinned 9\.0\.1/)
  })

  test('no admissible version writes nothing and fails with the facts', () => {
    const { pkgs, admits } = today()
    pkgs[S].peers!['4.66.1'][A] = '>=10.0.0'
    admits[A + '@>=10.0.0'] = []
    const r = runWith([], manifest(PINNED), registry(pkgs, admits))
    equal(r.code, Toolchain.EXIT.conflict)
    equal(r.written, null)
    match(r.out, /no version of @voxgig\/apidef is accepted by every pin: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/apidef >=10\.0\.0; nothing written/)

    const c = runWith(['--check'], manifest(PINNED), registry(pkgs, admits))
    equal(c.code, Toolchain.EXIT.conflict)
    match(c.out, /conflict: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/apidef >=10\.0\.0, which excludes the pinned 8\.40\.0/)
  })

  // Each of docgen and sdkgen refuses the other's latest line: both are held
  // in the same round, then the older pair is checked again.
  function bothWays() {
    const { pkgs, admits } = today()
    pkgs[S].peers!['4.66.1'][D] = '>=0.27.0 <0.30.0'
    pkgs[S].peers!['4.25.0'] = { [A]: '>=8.25.0 <9.0.0', [D]: '>=0.27.0' }
    pkgs[D].peers!['0.30.11'][S] = '>=4.25.0 <4.66.0'
    pkgs[D].peers!['0.27.0'] = { [S]: '>=4.25.0' }
    admits[D + '@>=0.27.0 <0.30.0'] = ['0.27.0']
    admits[S + '@>=4.25.0 <4.66.0'] = ['4.25.0']
    return registry(pkgs, admits)
  }

  test('ranges both ways settle the same, whatever order the packages are listed in', () => {
    const orders = [
      [A, M, S, D],
      [D, S, M, A],
      [S, A, D, M],
    ]
    const results = orders.map((names) =>
      JSON.parse(runWith([], manifest(PINNED), bothWays(), names).written!).devDependencies)
    deepEqual(results[0], { ...PINNED, [S]: '~4.25.0', [D]: '~0.27.0' })
    deepEqual(results[1], results[0])
    deepEqual(results[2], results[0])

    const r = runWith([], manifest(PINNED), bothWays())
    match(r.out, /@voxgig\/sdkgen ~4\.25\.0 held: @voxgig\/docgen 0\.30\.11 accepts @voxgig\/sdkgen >=4\.25\.0 <4\.66\.0/)
    match(r.out, /@voxgig\/docgen ~0\.27\.0 held: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/docgen >=0\.27\.0 <0\.30\.0 \(optional peer\)/)
  })

  test('an optional peer that is not pinned is not looked up', () => {
    const { pkgs, admits } = today()
    const asked: string[] = []
    const r = runWith(['--check'], manifest(PINNED),
      registry(pkgs, admits, (kind, args) => asked.push(kind + ' ' + args.join(' '))))
    equal(r.code, Toolchain.EXIT.ok)
    ok(!asked.some((a) => /graphql|aontu|pino/.test(a)), asked.join('\n'))
  })

  test('an optional peer that is pinned is still held to its range', () => {
    const { pkgs, admits } = today()
    pkgs[S].peers!['4.66.1'][D] = '>=0.27.0 <0.30.11'
    admits[D + '@>=0.27.0 <0.30.11'] = ['0.27.0', '0.30.10']
    const r = runWith(['--check'], manifest(PINNED), registry(pkgs, admits))
    equal(r.code, Toolchain.EXIT.conflict)
    match(r.out, /accepts @voxgig\/docgen >=0\.27\.0 <0\.30\.11 \(optional peer\), which excludes the pinned 0\.30\.11/)
  })

  test('a lookup that fails or times out stops the run before anything is written', () => {
    const { pkgs, admits } = today()
    for (const why of ['E404', 'no answer within 20s']) {
      let written = false
      throws(() => Toolchain.run([], {
        registry: registry(pkgs, admits, (kind, args) => {
          if ('peers' === kind && S === args[0]) throw new Error('npm view ' + S + ': ' + why)
        }),
        read: () => manifest(PINNED),
        write: () => { written = true },
        log: () => {},
      }), new RegExp(why))
      equal(written, false)
    }
  })

  test('every lookup prints one status line with a count and a percentage', () => {
    const { pkgs, admits } = today()
    const r = runWith(['--check'], manifest(PINNED), registry(pkgs, admits))
    const status = r.lines.filter((l) => l.startsWith('toolchain: lookup '))
    ok(status.length > 0)
    status.forEach((l, i) =>
      match(l, new RegExp('^toolchain: lookup ' + (i + 1) + ' of about \\d+ \\(\\d+%\\) ')))
  })

  test('only the head of a minor line is a candidate, since a tilde pin installs it', () => {
    deepEqual(Toolchain.lineHeads(['1.0.0', '1.0.2', '1.0.1', '1.1.0', '2.0.0-rc.1', '0.9.9']),
      ['0.9.9', '1.0.2', '1.1.0'])
  })

  test('a range reaches npm whole where a shell launches it', () => {
    const range = '@voxgig/apidef@>=8.25.0 <9.0.0'
    equal(Toolchain.shellArg(range, true), '"' + range + '"')
    equal(Toolchain.shellArg(range, false), range)
  })
})

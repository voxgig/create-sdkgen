// Move the scaffold's Voxgig toolchain pins to the latest published patch
// line of each package that the other pinned packages accept, or with
// --check report the pins that lag it and any pair that refuses the other.
// Reads the npm registry; the tests stand a table in for it.

'use strict'

const Fs = require('node:fs')
const Path = require('node:path')
const { execFileSync } = require('node:child_process')

const MANIFEST = Path.join(__dirname, '..', 'project', 'standard', '.sdk', 'package.json')

const TOOLCHAIN = ['@voxgig/apidef', '@voxgig/model', '@voxgig/sdkgen', '@voxgig/docgen']

// A registry lookup that has not answered by then is reported, so a stalled
// registry fails inside the status cadence rather than hanging in silence.
const LOOKUP_MS = 20_000

// npm is npm.cmd on Windows, which only a shell can launch.
const SHELL = 'win32' === process.platform

const EXIT = { ok: 0, lag: 1, error: 2, conflict: 3 }

const STABLE_RE = /^(\d+)\.(\d+)\.(\d+)$/

class Conflict extends Error {}

// A shell joins the arguments unquoted, and a range holds spaces and the
// shell's own redirection characters.
const shellArg = (arg, shell) => shell ? '"' + arg + '"' : arg

function npmView(args) {
  try {
    return execFileSync('npm', ['view', ...args, '--json'].map((a) => shellArg(a, SHELL)), {
      encoding: 'utf8',
      shell: SHELL,
      timeout: LOOKUP_MS,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  }
  catch (err) {
    let code
    try { code = JSON.parse(err.stdout).error.summary } catch (_) { code = null }
    if (null != code && code.startsWith('No match found for version')) {
      return '[]'
    }
    const why = null != err.signal
      ? 'no answer within ' + (LOOKUP_MS / 1000) + 's'
      : String(err.stderr || err.message).trim().split('\n')[0]
    throw new Error('npm view ' + args.join(' ') + ': ' + why)
  }
}

const list = (text) => {
  const value = '' === text ? [] : JSON.parse(text)
  return Array.isArray(value) ? value : [value]
}

const npmRegistry = {
  latest: (name) => JSON.parse(npmView([name, 'version'])),
  versions: (name) => list(npmView([name, 'versions'])),
  admits: (name, range) => list(npmView([name + '@' + range, 'version'])),
  peers: (name, version) => {
    const text = npmView([name + '@' + version])
    const doc = '' === text ? {} : JSON.parse(text)
    return {
      peerDependencies: doc.peerDependencies || {},
      peerDependenciesMeta: doc.peerDependenciesMeta || {},
    }
  },
}

function parse(version) {
  const m = STABLE_RE.exec(version)
  return null == m ? null : m.slice(1).map(Number)
}

function compare(a, b) {
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] - y[i]
  }
  return 0
}

const line = (version) => parse(version).slice(0, 2).join('.')

// The newest stable version of each minor line: a tilde pin installs the
// head of its line, so only a head can be what a project resolves.
function lineHeads(versions) {
  const heads = new Map()
  for (const v of versions.filter((v) => null != parse(v))) {
    const key = line(v)
    if (!heads.has(key) || compare(v, heads.get(key)) > 0) heads.set(key, v)
  }
  return [...heads.values()].sort(compare)
}

function tildeVersion(range) {
  const m = /^~(\d+\.\d+\.\d+)$/.exec(range)
  if (null == m) throw new Error('pin ' + range + ' is not a tilde range')
  return m[1]
}

// Counts lookups, caches them, and prints one status line for each.
function lookups(registry, log, estimate) {
  const cache = new Map()
  let done = 0
  return (kind, ...args) => {
    const key = kind + ' ' + args.join(' ')
    if (cache.has(key)) return cache.get(key)
    done++
    const total = Math.max(estimate, done + 1)
    log('toolchain: lookup ' + done + ' of about ' + total +
      ' (' + Math.min(99, Math.round(100 * done / total)) + '%) ' + key)
    const value = registry[kind](...args)
    cache.set(key, value)
    return value
  }
}

// The ranges the chosen set declares for each pinned package: every peer of
// one pinned package that names another, optional or not, since npm holds an
// optional peer to its range whenever it is installed.
function declared(names, chosen, look) {
  const out = new Map(names.map((n) => [n, []]))
  for (const by of names) {
    const { peerDependencies, peerDependenciesMeta } = look('peers', by, chosen[by])
    for (const [name, range] of Object.entries(peerDependencies)) {
      if (name === by || !out.has(name)) continue
      out.get(name).push({
        by,
        at: chosen[by],
        range,
        optional: true === (peerDependenciesMeta[name] || {}).optional,
      })
    }
  }
  return out
}

const admitted = (look, name, version, decl) =>
  look('admits', name, decl.range).includes(version)

const describe = (name, d) =>
  d.by + ' ' + d.at + ' accepts ' + name + ' ' + d.range + (d.optional ? ' (optional peer)' : '')

// Each refusal in a set: a pinned version outside a range another pinned
// package declares for it.
function conflicts(names, chosen, look) {
  const found = []
  for (const [name, decls] of declared(names, chosen, look)) {
    for (const d of decls) {
      if (!admitted(look, name, chosen[name], d)) found.push({ name, version: chosen[name], ...d })
    }
  }
  return found
}

// Start every package at its latest line head. In each round, every package
// that a range of the current set refuses moves down to the newest line head
// at or below it that every range admits; all moves of a round apply
// together, and rounds repeat until none moves. A package only ever moves
// down, so this ends, and since no package is settled before another, the
// order of the names does not matter.
function resolve(names, look) {
  const latest = {}
  const heads = {}
  const chosen = {}
  for (const name of names) {
    latest[name] = look('latest', name)
    heads[name] = lineHeads(look('versions', name))
    chosen[name] = heads[name].filter((v) => line(v) === line(latest[name])).pop() || latest[name]
  }

  const held = {}
  for (;;) {
    const decls = declared(names, chosen, look)
    const moves = {}
    for (const name of names) {
      const against = decls.get(name)
      if (against.every((d) => admitted(look, name, chosen[name], d))) continue
      const fits = heads[name].filter((v) =>
        compare(v, chosen[name]) <= 0 && against.every((d) => admitted(look, name, v, d)))
      const refusing = against.filter((d) => !admitted(look, name, latest[name], d))
      if (0 === fits.length) {
        throw new Conflict('no version of ' + name + ' is accepted by every pin: ' +
          against.map((d) => describe(name, d)).join('; '))
      }
      moves[name] = fits[fits.length - 1]
      held[name] = { latest: latest[name], by: refusing.length ? refusing : against }
    }
    if (0 === Object.keys(moves).length) break
    Object.assign(chosen, moves)
  }

  for (const name of Object.keys(held)) held[name].version = chosen[name]
  return { latest, chosen, held }
}

function pinLine(name) {
  return new RegExp('("' + name.replace(/[/@.]/g, '\\$&') + '":\\s*")([^"]*)(")')
}

function readPins(text, names) {
  const pins = {}
  for (const name of names) {
    const match = text.match(pinLine(name))
    if (null == match) throw new Error(name + ' is not in ' + MANIFEST)
    pins[name] = match[2]
  }
  return pins
}

function heldLine(name, h) {
  return name + ' ~' + h.version + ' held: ' +
    h.by.map((d) => describe(name, d)).join('; ') + ', which excludes the latest ' + h.latest
}

function conflictLine(c) {
  return 'toolchain: conflict: ' + describe(c.name, c) + ', which excludes the pinned ' + c.version
}

function run(args, deps) {
  const { registry, read, write, log } = deps
  const names = deps.names || TOOLCHAIN
  const check = args.includes('--check')
  let text = read()
  const pins = readPins(text, names)
  const look = lookups(registry, log, names.length * (check ? 5 : 4))

  if (check) {
    const installs = {}
    for (const name of names) {
      const v = tildeVersion(pins[name])
      installs[name] = lineHeads(look('admits', name, pins[name])).pop() || v
    }
    const found = conflicts(names, installs, look)
    if (found.length) {
      found.forEach((c) => log(conflictLine(c)))
      log('toolchain: the manifest pins a set that does not install')
      return EXIT.conflict
    }
    log('toolchain: the manifest\'s pins accept each other')
  }

  let result
  try {
    result = resolve(names, look)
  }
  catch (err) {
    if (!(err instanceof Conflict)) throw err
    log('toolchain: ' + err.message + (check ? '' : '; nothing written'))
    return EXIT.conflict
  }

  const lagging = []
  for (const name of names) {
    const want = '~' + result.chosen[name]
    if (null != result.held[name]) log(heldLine(name, result.held[name]))
    if (pins[name] === want) {
      if (null == result.held[name]) log(name + ' ' + want)
      continue
    }
    lagging.push(name)
    log(name + ' ' + pins[name] + ' -> ' + want)
    text = text.replace(pinLine(name), '$1' + want + '$3')
  }

  if (0 === lagging.length) {
    log('toolchain: every pin names the latest patch line the other pins accept')
    return EXIT.ok
  }

  if (check) {
    log('toolchain: ' + lagging.join(', ') + ' lag the registry; `npm run toolchain` moves them')
    return EXIT.lag
  }

  write(text)
  log('toolchain: moved ' + lagging.join(', ') + '; scaffold a project against the result before releasing')
  return EXIT.ok
}

module.exports = { TOOLCHAIN, EXIT, lineHeads, resolve, conflicts, run, npmRegistry, shellArg }

if (require.main === module) {
  try {
    process.exit(run(process.argv.slice(2), {
      registry: npmRegistry,
      read: () => Fs.readFileSync(MANIFEST, 'utf8'),
      write: (text) => Fs.writeFileSync(MANIFEST, text),
      log: (line) => console.log(line),
    }))
  }
  catch (err) {
    console.error('toolchain: ' + err.message)
    process.exit(EXIT.error)
  }
}

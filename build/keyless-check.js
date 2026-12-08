// The keyless check: for each definition in test/fixture/keyless/, scaffold a
// project with this checkout, generate and build it with the toolchain the
// scaffold pins, then build each target's client with no credential and
// outside test mode and send one call to a local server. A client that
// refuses to construct, a call that fails, and a request that carries a
// credential all fail the check. Reads the npm registry; `npm test` does not
// run it.
//
//   node build/keyless-check.js [shape...] [--keep]
//
// KEYLESS_FACT_OVERLAY names a fact.aontu copied over the installed
// generator's before generating, to try a generator fix before it is
// released. Test-only: refused under GitHub Actions.

'use strict'

const Fs = require('node:fs')
const Http = require('node:http')
const Os = require('node:os')
const Path = require('node:path')
const { spawn } = require('node:child_process')

const ROOT = Path.join(__dirname, '..')
const BIN = Path.join(ROOT, 'bin', 'create-sdkgen')
const FIXTURE = Path.join(ROOT, 'test', 'fixture', 'keyless')

// One open operation per definition, as its generated README calls it.
const DEFINITIONS = [
  {
    shape: 'no-scheme', file: 'no-scheme.random-fox.json', name: 'random-fox',
    entity: 'Floof', op: 'load', args: null, path: '/floof',
  },
  {
    shape: 'optional-key', file: 'optional-key.agifyio.json', name: 'agifyio',
    entity: 'Age', op: 'load', args: { name: 'michael' }, path: '/',
  },
  {
    shape: 'mixed', file: 'mixed.ip-intelligence.json', name: 'ip-intelligence',
    entity: 'IpIntelligence', op: 'load', args: { ip: '192.0.2.1' }, path: '/api/192.0.2.1',
  },
  {
    shape: 'all-required', file: 'all-required.hq-live-sports.json', name: 'hq-live-sports',
    entity: 'Feature', op: 'load', args: { sport: 'football', feature: 'scores' },
    path: '/api/v1/football/scores',
  },
]

const TARGETS = ['ts', 'js']

// Checked on every request, beside the carriers a definition declares.
const CARRIERS = {
  header: ['authorization', 'x-api-key'],
  query: ['apikey', 'api_key'],
  cookie: [],
}

const REPLY = { keyless: true }

const PHASES = ['scaffold', 'generate', 'ts install', 'ts build', 'ts call', 'js call']

const MINUTE = 60_000
const PHASE_MS = {
  scaffold: 15 * MINUTE,
  generate: 10 * MINUTE,
  'ts install': 10 * MINUTE,
  'ts build': 10 * MINUTE,
  call: MINUTE,
}
const TICK_MS = 20_000
const TAIL_LINES = 40

// npm is npm.cmd on Windows, which only a shell can launch.
const SHELL = 'win32' === process.platform


function declaredCarriers(definition) {
  const found = { header: [], query: [], cookie: [] }
  const schemes = (definition && definition.components &&
    definition.components.securitySchemes) || {}
  for (const scheme of Object.values(schemes)) {
    const type = String(scheme && scheme.type || '').toLowerCase()
    if ('apikey' === type && found[String(scheme.in).toLowerCase()]) {
      found[String(scheme.in).toLowerCase()].push(String(scheme.name).toLowerCase())
    }
    else if (['http', 'oauth2', 'openidconnect'].includes(type)) {
      found.header.push('authorization')
    }
  }
  return found
}


function carriersFor(definition) {
  const declared = declaredCarriers(definition)
  const union = {}
  for (const place of Object.keys(CARRIERS)) {
    union[place] = [...new Set([...CARRIERS[place], ...declared[place]])].sort()
  }
  return union
}


function credentialsIn(request, carriers) {
  const found = []
  const headers = request.headers || {}
  for (const name of carriers.header) {
    if (undefined !== headers[name]) {
      found.push('header ' + name)
    }
  }
  const query = new URL(request.url, 'http://keyless.invalid').searchParams
  const params = [...query.keys()].map((name) => name.toLowerCase())
  for (const name of carriers.query) {
    if (params.includes(name)) {
      found.push('query parameter ' + name)
    }
  }
  const cookies = String(headers.cookie || '').split(';')
    .map((part) => part.split('=')[0].trim().toLowerCase())
  for (const name of carriers.cookie) {
    if (cookies.includes(name)) {
      found.push('cookie ' + name)
    }
  }
  return found
}


// An empty list is a pass. `outcome` is what the call reported; `requests`
// are those the local server recorded during it.
function verdict(entry, carriers, outcome, requests) {
  if (!outcome.constructed) {
    return ['construction threw: ' + outcome.error]
  }
  if (!outcome.resolved) {
    return ['the call failed: ' + outcome.error]
  }
  if (0 === requests.length) {
    return ['no request reached the local server, so the call never left the client']
  }
  const problems = []
  for (const request of requests) {
    const path = new URL(request.url, 'http://keyless.invalid').pathname
    if (path !== entry.path) {
      problems.push(request.method + ' ' + request.url + ' is not the open operation ' + entry.path)
    }
    for (const credential of credentialsIn(request, carriers)) {
      problems.push(request.method + ' ' + request.url + ' carried the ' + credential)
    }
  }
  return problems
}


function selectDefinitions(names) {
  if (0 === names.length) {
    return DEFINITIONS
  }
  const unknown = names.filter((name) => !DEFINITIONS.some((entry) => entry.shape === name))
  if (0 < unknown.length) {
    throw new Error('no definition has the shape ' + unknown.join(', ') + '; the shapes are ' +
      DEFINITIONS.map((entry) => entry.shape).join(', '))
  }
  return DEFINITIONS.filter((entry) => names.includes(entry.shape))
}


// Runs in the child, so a refusing or hanging client cannot take the check down.
const CALL = `'use strict'
const spec = JSON.parse(process.argv[2])
const say = (outcome) => {
  process.stdout.write('KEYLESS ' + JSON.stringify(outcome) + '\\n')
  setTimeout(() => process.exit(0), 200).unref()
}
const describe = (err) => (err && err.code ? err.code + ': ' : '') +
  (err && err.message ? err.message : String(err))
let client
try {
  const SDK = require(spec.entry)[spec.sdk]
  client = new SDK({ base: spec.base })
}
catch (err) {
  say({ constructed: false, error: describe(err) })
  return
}
const entity = client[spec.entity]()
const call = null == spec.args ? entity[spec.op]() : entity[spec.op](spec.args)
Promise.resolve(call).then(
  () => say({ constructed: true, resolved: true }),
  (err) => say({ constructed: true, resolved: false, error: describe(err) }))
`


function startServer() {
  const requests = []
  const server = Http.createServer((req, res) => {
    requests.push({ method: req.method, url: req.url, headers: req.headers })
    req.resume()
    req.on('end', () => {
      const body = JSON.stringify(REPLY)
      res.writeHead(200, {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(body),
      })
      res.end(body)
    })
  })
  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => resolve({
      server,
      requests,
      base: 'http://127.0.0.1:' + server.address().port,
    }))
  })
}


function run(command, args, options) {
  return new Promise((resolve) => {
    const lines = []
    const keep = (chunk) => {
      lines.push(...String(chunk).split(/\r?\n/))
      lines.splice(0, Math.max(0, lines.length - 4 * TAIL_LINES))
    }
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      shell: options.shell || false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let stdout = ''
    child.stdout.on('data', (chunk) => {
      stdout += chunk
      keep(chunk)
    })
    child.stderr.on('data', keep)
    let late = false
    const timer = setTimeout(() => {
      late = true
      child.kill()
    }, options.timeout)
    child.on('error', (err) => {
      clearTimeout(timer)
      resolve({ code: -1, stdout, tail: err.message })
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      const tail = lines.filter((line) => '' !== line.trim()).slice(-TAIL_LINES).join('\n')
      const status = late ? 'timed out after ' + Math.round(options.timeout / 1000) + 's'
        : null == code ? signal : code
      resolve({ code: status, stdout, tail })
    })
  })
}


function makeStatus(total) {
  let done = 0
  let current = ''
  let since = Date.now()
  const started = Date.now()
  const percent = () => Math.round(100 * done / total) + '%'
  const timer = setInterval(() => {
    console.log('keyless: [' + percent() + '] ' + current + ' still running (' +
      Math.round((Date.now() - since) / 1000) + 's)')
  }, TICK_MS)
  timer.unref()
  return {
    begin(label) {
      current = label
      since = Date.now()
      console.log('keyless: [' + percent() + '] ' + label)
    },
    end(count) {
      done += count
    },
    elapsed: () => Math.round((Date.now() - started) / 1000) + 's',
    stop: () => clearInterval(timer),
  }
}


function overlayFrom(env) {
  const overlay = env.KEYLESS_FACT_OVERLAY
  if (null == overlay || '' === overlay) {
    return null
  }
  if ('true' === env.GITHUB_ACTIONS) {
    throw new Error('KEYLESS_FACT_OVERLAY is a local test hook and is refused in CI')
  }
  if (!Fs.statSync(overlay).isFile()) {
    throw new Error('KEYLESS_FACT_OVERLAY is not a file: ' + overlay)
  }
  return Path.resolve(overlay)
}


async function checkDefinition(entry, ctx) {
  const results = []
  const fail = (targets, problem) => targets.forEach((target) =>
    results.push({ shape: entry.shape, target, problems: [problem] }))
  const work = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'keyless-' + entry.shape + '-'))
  const folder = Path.join(work, entry.name + '-sdk')
  const sdk = Path.join(folder, '.sdk')
  let left = PHASES.length

  const phase = async (label, command, args, options) => {
    ctx.status.begin(entry.shape + ': ' + label)
    const out = await run(command, args, Object.assign({ env: ctx.env }, options))
    ctx.status.end(1)
    left--
    if (0 === out.code) {
      return null
    }
    return label + ' failed: ' + out.code + '\n' + out.tail
  }

  try {
    const def = Path.join(FIXTURE, entry.file)
    const carriers = carriersFor(JSON.parse(Fs.readFileSync(def, 'utf8')))

    let problem = await phase('scaffold', process.execPath,
      [BIN, entry.name, '-d', def, '-o', folder, '-t', TARGETS.join(','), '-f', 'test'],
      { cwd: work, timeout: PHASE_MS.scaffold })

    if (null == problem && null != ctx.overlay) {
      const fact = Path.join(sdk, 'node_modules', '@voxgig', 'sdkgen', 'model', 'fact.aontu')
      if (!Fs.existsSync(fact)) {
        throw new Error('the installed generator has no ' + fact + ' to overlay')
      }
      console.log('keyless: TEST-ONLY overlay of ' + fact + ' from ' + ctx.overlay)
      Fs.copyFileSync(ctx.overlay, fact)
    }

    problem = problem || await phase('generate', 'npm', ['run', 'generate'],
      { cwd: sdk, shell: SHELL, timeout: PHASE_MS.generate })
    problem = problem || await phase('ts install', 'npm', ['install'],
      { cwd: Path.join(folder, 'ts'), shell: SHELL, timeout: PHASE_MS['ts install'] })
    problem = problem || await phase('ts build', 'npm', ['run', 'build'],
      { cwd: Path.join(folder, 'ts'), shell: SHELL, timeout: PHASE_MS['ts build'] })

    if (null != problem) {
      fail(TARGETS, problem)
      return results
    }

    const caller = Path.join(work, 'keyless-call.js')
    Fs.writeFileSync(caller, CALL)

    for (const target of TARGETS) {
      const pkg = JSON.parse(Fs.readFileSync(Path.join(folder, target, 'package.json'), 'utf8'))
      const entryFile = Path.join(folder, target, pkg.main)
      const spec = {
        entry: entryFile,
        sdk: Path.basename(pkg.main, '.js'),
        entity: entry.entity,
        op: entry.op,
        args: entry.args,
        base: ctx.server.base,
      }
      ctx.server.requests.length = 0
      ctx.status.begin(entry.shape + ': ' + target + ' call ' + entry.entity + '().' + entry.op +
        '(' + (null == entry.args ? '' : JSON.stringify(entry.args)) + ')')
      const out = await run(process.execPath, [caller, JSON.stringify(spec)],
        { cwd: work, env: ctx.env, timeout: PHASE_MS.call })
      ctx.status.end(1)
      left--
      const line = out.stdout.split(/\r?\n/).find((text) => text.startsWith('KEYLESS '))
      const outcome = null == line
        ? { constructed: false, error: 'the call ended (' + out.code + ') without a report\n' + out.tail }
        : JSON.parse(line.slice('KEYLESS '.length))
      results.push({
        shape: entry.shape,
        target,
        problems: verdict(entry, carriers, outcome, ctx.server.requests.slice()),
      })
    }
    return results
  }
  finally {
    ctx.status.end(left)
    if (ctx.keep) {
      console.log('keyless: kept ' + work)
    }
    else {
      try {
        Fs.rmSync(work, { recursive: true, force: true, maxRetries: 3 })
      }
      catch (err) {
        console.log('keyless: could not remove ' + work + ': ' + err.message)
      }
    }
  }
}


async function main(argv) {
  const keep = argv.includes('--keep')
  const entries = selectDefinitions(argv.filter((arg) => !arg.startsWith('--')))
  const overlay = overlayFrom(process.env)
  const env = Object.assign({}, process.env, {
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
  })
  delete env.KEYLESS_FACT_OVERLAY

  const server = await startServer()
  const status = makeStatus(entries.length * PHASES.length)
  const ctx = { env, keep, overlay, server, status }
  const results = []

  console.log('keyless: ' + entries.length + ' definition(s), targets ' + TARGETS.join(', ') +
    ', local server ' + server.base + (null == overlay ? '' : ', TEST-ONLY overlay ' + overlay))

  try {
    for (const entry of entries) {
      results.push(...await checkDefinition(entry, ctx))
    }
  }
  finally {
    status.stop()
    server.server.close()
  }

  for (const result of results) {
    console.log('keyless: ' + result.shape + ' ' + result.target + ' ' +
      (0 === result.problems.length ? 'ok' : 'FAIL'))
    for (const problem of result.problems) {
      console.log(problem.split('\n').map((text) => '  ' + text).join('\n'))
    }
  }

  const passed = results.filter((result) => 0 === result.problems.length).length
  console.log('keyless: ' + passed + ' of ' + results.length + ' ok, ' +
    (results.length - passed) + ' failed, in ' + status.elapsed())
  return passed === results.length ? 0 : 1
}


module.exports = {
  CARRIERS,
  DEFINITIONS,
  carriersFor,
  credentialsIn,
  declaredCarriers,
  selectDefinitions,
  verdict,
}


if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error('keyless: ' + (err && err.message ? err.message : err))
      process.exit(2)
    })
}

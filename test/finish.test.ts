/* Copyright (c) 2026 Richard Rodger, MIT License */


import Fs from 'node:fs'
import Os from 'node:os'
import Path from 'node:path'
import { after, describe, test } from 'node:test'
import { deepEqual, equal, match, ok, rejects } from 'node:assert'

import { CreateSdkGen, advice, defProblem, floorOf, prerequisites } from '../dist/create-sdkgen'


const TMP_ROOT = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'csdk-finish-'))
after(() => Fs.rmSync(TMP_ROOT, { recursive: true, force: true }))

const DEF = 'openapi: 3.0.0\ninfo:\n  title: Pet Store\n  version: 1.0.0\npaths: {}\n'

const INDEX = 'model/target/target-index.aontu'


function work(def = DEF): { dir: string, def: string, out: string, sdk: string } {
  const dir = Fs.mkdtempSync(Path.join(TMP_ROOT, 'p-'))
  const file = Path.join(dir, 'petstore.yml')
  Fs.writeFileSync(file, def)
  const out = Path.join(dir, 'out')
  return { dir, def: file, out, sdk: Path.join(out, '.sdk') }
}


// Stands in for npm: install makes node_modules, an add writes what a real
// one registers, and a step named in `fail` writes part of it, then fails.
function fakeNpm(fail: string[] = []) {
  const ran: string[] = []
  const npm = async (args: string[], cwd: string) => {
    const label = args.join(' ')
    ran.push(label)
    if ('install' === args[0]) {
      if (fail.includes('install')) {
        throw new Error('npm install exited with code 1')
      }
      Fs.mkdirSync(Path.join(cwd, 'node_modules', 'x'), { recursive: true })
      return null
    }
    const kind = 'add-target' === args[1] ? 'target' : 'feature'
    const name = args[2]
    Fs.mkdirSync(Path.join(cwd, 'model', kind), { recursive: true })
    Fs.writeFileSync(Path.join(cwd, 'model', kind, name + '.aontu'), '# ' + name + '\n')
    Fs.appendFileSync(Path.join(cwd, 'model', kind, kind + '-index.aontu'),
      '@"./' + name + '.aontu"\n')
    if (fail.includes(name)) {
      Fs.mkdirSync(Path.join(cwd, 'tm', name), { recursive: true })
      Fs.writeFileSync(Path.join(cwd, 'tm', name, 'half.txt'), 'half')
      throw new Error('npm ' + label + ' exited with code 1')
    }
    return null
  }
  return { ran, npm }
}


async function scaffold(w: any, npm: any, over: any = {}) {
  await CreateSdkGen({ debug: 'warn', npm } as any).generate({
    root: 'CreateRoot', name: 'petstore', def: w.def, project: 'standard',
    folder: w.out, install: true, target: ['ts', 'php', 'go'], feature: ['test'], ...over,
  } as any)
}


describe('scaffold-prerequisites', () => {

  const base = { folder: Path.join(TMP_ROOT, 'none'), install: true, node: '24.1.0', floor: 24 }

  // The toolchain runs on releases older than the floor it declares, so the
  // scaffold says so and goes on.
  test('a Node older than the toolchain declares is warned about, not refused', () => {
    deepEqual(prerequisites({ ...base, node: '22.11.0' }), [])
    deepEqual(advice({ ...base, node: '22.11.0' }),
      ['The project toolchain declares Node 24 or later, and this is Node 22.11.0: ' +
        'the install or an add may fail.'])
    deepEqual(advice({ ...base, node: '22.11.0', install: false, target: ['ts'] }).length, 1)
    deepEqual(advice({ ...base, node: '22.11.0', install: false }), [])
    deepEqual(advice({ ...base, node: '22.11.0', dryrun: true }), [])
    deepEqual(advice({ ...base, node: '24.0.0' }), [])
    deepEqual(advice({ ...base, node: '25.1.0' }), [])
    equal(floorOf('>=24'), 24)
    equal(floorOf(undefined), undefined)
  })

  test('npm that cannot run is refused', () => {
    match(prerequisites({ ...base, npm: () => false })[0], /npm cannot be run/)
    deepEqual(prerequisites({ ...base, npm: () => true }), [])
  })

  test('an add with --no-install needs the toolchain already installed', () => {
    match(prerequisites({ ...base, install: false, target: ['ts'] })[0],
      /--target needs the project toolchain/)
  })

  test('a definition the CLI can tell is not one is refused', () => {
    const w = work()
    const file = (name: string, text: string) => {
      const path = Path.join(w.dir, name)
      Fs.writeFileSync(path, text)
      return path
    }
    equal(defProblem(w.def), undefined)
    equal(defProblem(file('ok.json', '{"swagger":"2.0"}')), undefined)
    match(defProblem(file('none.json', '{"info":{}}')) as string, /names no openapi or swagger/)
    match(defProblem(file('blank.json', '{"openapi":""}')) as string, /names no openapi/)
    match(defProblem(file('list.json', '[{"openapi":"3.0.0"}]')) as string, /names no openapi/)
    match(defProblem(file('nested.json', '{"info":{"openapi":"3.0.0"}}')) as string, /names no openapi/)
    match(defProblem(file('marked.json', '\uFEFF{"info":{"openapi":"3.0.0"}}')) as string,
      /names no openapi/)
    match(defProblem(file('none.yml', 'info:\n  title: Pet Store\n')) as string, /names no openapi/)
    match(defProblem(file('page.yml', '<!DOCTYPE html>\n<html><body>Not found</body></html>\n')) as string,
      /names no openapi/)
    match(defProblem(file('empty.yml', '\n')) as string, /is empty/)
    match(defProblem(file('comment.yml', '# to do\n')) as string, /is empty/)
    match(defProblem(w.dir) as string, /is not a file/)
    match(defProblem(Path.join(w.dir, 'missing.yml')) as string, /cannot be read/)
  })

  // Each of these is a definition apidef reads, so none may be turned away.
  test('a definition apidef reads leniently is not refused', () => {
    const w = work()
    const file = (name: string, text: string) => {
      const path = Path.join(w.dir, name)
      Fs.writeFileSync(path, text)
      return path
    }
    const rest = '"info":{"title":"Pet Store","version":"1.0.0"},"paths":{}'
    const lenient: Record<string, string> = {
      'bom.yml': '\uFEFF' + DEF,
      'bom.json': '\uFEFF{"openapi":"3.0.0",' + rest + '}',
      'comma.json': '{"openapi":"3.0.0",' + rest + ',}',
      'flow.yml': '{openapi: 3.0.0, info: {title: Pet Store, version: 1.0.0}, paths: {}}',
      'flow.json': '{openapi: 3.0.0, info: {title: Pet Store, version: 1.0.0}, paths: {}}',
      'quoted.yml': '"openapi": 3.0.0\ninfo:\n  title: Pet Store\n  version: 1.0.0\npaths: {}\n',
      'start.yml': '---\n# a comment\n' + DEF,
      'late.yml': 'info:\n  title: Pet Store\n  version: 1.0.0\nopenapi: 3.0.0\npaths: {}\n',
      'explicit.yml': '? openapi\n: 3.0.0\ninfo:\n  title: Pet Store\n  version: 1.0.0\npaths: {}\n',
      'crlf.yml': DEF.replace(/\n/g, '\r\n'),
      'swagger.yml': 'swagger: "2.0"\ninfo:\n  title: Pet Store\n  version: 1.0.0\npaths: {}\n',
    }
    for (const [name, text] of Object.entries(lenient)) {
      equal(defProblem(file(name, text)), undefined, name)
    }
  })

  test('an output folder under a file is refused', () => {
    const w = work()
    match(prerequisites({ ...base, folder: Path.join(w.def, 'out'), install: false })[0],
      /is not a folder/)
  })

  test('a failed check writes nothing and runs nothing', async () => {
    const w = work('info: {}\n')
    const fake = fakeNpm()
    await rejects(() => scaffold(w, fake.npm), /names no openapi or swagger[^]*Nothing was written/)
    equal(Fs.existsSync(w.out), false)
    deepEqual(fake.ran, [])
  })
})


describe('scaffold-recovery', () => {

  test('an install that fails leaves the scaffold, and says how to finish or undo it', async () => {
    const w = work()
    const fake = fakeNpm(['install'])
    const err: any = await scaffold(w, fake.npm).catch((err) => err)
    ok(err instanceof Error)
    const msg = err.message
    match(msg, /^npm install exited with code 1$/m)
    match(msg, /stopped at npm install\.$/m)
    match(msg, /Done: the scaffold files\.$/m)
    match(msg, /Not done: npm install, target ts, target php, target go, feature test\.$/m)
    ok(msg.includes('cd ' + JSON.stringify(w.sdk) +
      ' && npm install && npm run add-target ts,php,go && npm run add-feature test'), msg)
    ok(msg.includes('rm -rf ' + JSON.stringify(w.out)), msg)
    ok(Fs.existsSync(Path.join(w.sdk, 'log', 'scaffold.jsonl')))
    deepEqual(fake.ran, ['install'])
  })

  test('a target add that fails is rolled back, and the rest is reported', async () => {
    const w = work()
    const fake = fakeNpm(['php'])
    const err: any = await scaffold(w, fake.npm).catch((err) => err)

    const msg = err.message
    match(msg, /stopped at target php\.$/m)
    match(msg, /Done: the scaffold files, npm install, target ts\.$/m)
    match(msg, /Not done: target php, target go, feature test\.$/m)
    match(msg, /target php was rolled back, so nothing of it is registered\.$/m)
    ok(msg.includes(' && npm run add-target php,go && npm run add-feature test'), msg)
    ok(!msg.includes('npm install &&'), msg)

    const index = Fs.readFileSync(Path.join(w.sdk, INDEX), 'utf8')
    match(index, /ts\.aontu/)
    ok(!/php\.aontu/.test(index), index)
    equal(Fs.existsSync(Path.join(w.sdk, 'model/target/php.aontu')), false)
    equal(Fs.existsSync(Path.join(w.sdk, 'tm/php')), false)
    ok(Fs.existsSync(Path.join(w.sdk, 'node_modules', 'x')), 'dependencies stay')
    deepEqual(fake.ran, ['install', 'run add-target ts', 'run add-target php'])
  })

  test('the same command again completes a half-written project', async () => {
    const w = work()
    await scaffold(w, fakeNpm(['php']).npm).catch(() => null)

    const fake = fakeNpm()
    await scaffold(w, fake.npm)
    deepEqual(fake.ran, ['install', 'run add-target ts', 'run add-target php',
      'run add-target go', 'run add-feature test'])
    const index = Fs.readFileSync(Path.join(w.sdk, INDEX), 'utf8')
    for (const name of ['ts', 'php', 'go']) {
      ok(Fs.existsSync(Path.join(w.sdk, 'model/target', name + '.aontu')), name)
      match(index, new RegExp(name + '\\.aontu'))
    }
  })

  // A link is neither copied nor put back: copying one that names a folder
  // would stop the add before it ran.
  test('a rollback leaves a symbolic link in .sdk alone', async () => {
    const w = work()
    await scaffold(w, fakeNpm().npm, { target: [], feature: [] })
    const shared = Path.join(w.dir, 'shared')
    Fs.mkdirSync(shared)
    Fs.writeFileSync(Path.join(shared, 'note.txt'), 'kept')
    Fs.symlinkSync(shared, Path.join(w.sdk, 'shared'), 'junction')

    const err: any = await scaffold(w, fakeNpm(['php']).npm).catch((err) => err)
    match(err.message, /stopped at target php\.$/m)
    match(err.message, /target php was rolled back/)
    equal(Fs.existsSync(Path.join(w.sdk, 'model/target/php.aontu')), false)
    ok(Fs.lstatSync(Path.join(w.sdk, 'shared')).isSymbolicLink())
    equal(Fs.readFileSync(Path.join(w.sdk, 'shared', 'note.txt'), 'utf8'), 'kept')
  })

  test('a failure in a project that existed points at version control, not removal', async () => {
    const w = work()
    await scaffold(w, fakeNpm().npm, { target: [], feature: [] })

    const err: any = await scaffold(w, fakeNpm(['go']).npm).catch((err) => err)
    match(err.message, /stopped at target go\.$/m)
    match(err.message, /To undo, restore the project from version control/)
    ok(!err.message.includes('rm -rf'), err.message)
  })
})

/* Copyright (c) 2026 Richard Rodger, MIT License */


import ChildProcess from 'node:child_process'
import Fs from 'node:fs'
import Os from 'node:os'
import Path from 'node:path'
import { after, describe, test } from 'node:test'
import { deepEqual, equal, match, ok, rejects } from 'node:assert'

import { Aontu } from 'aontu'

import { CreateSdkGen, askIdentity, declared } from '../dist/create-sdkgen'


const BIN = Path.resolve(__dirname, '..', 'bin', 'create-sdkgen')

const TMP_ROOT = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'csdk-identity-'))
after(() => Fs.rmSync(TMP_ROOT, { recursive: true, force: true }))

const DEF = 'openapi: 3.0.0\ninfo:\n  title: Pet Store\n  version: 1.0.0\npaths: {}\n'

const SDK_REL = '.sdk/model/sdk.aontu'
const PROJECT_REL = '.sdk/model/project.aontu'

const ACME = {
  origin: 'acme-sdk',
  publisher: { name: 'Acme Ltd', url: 'https://acme.example', security: 'security@acme.example' },
  repo: 'acme/petstore-sdk',
}


function work(): { dir: string, def: string, out: string } {
  const dir = Fs.mkdtempSync(Path.join(TMP_ROOT, 'p-'))
  const def = Path.join(dir, 'petstore.yml')
  Fs.writeFileSync(def, DEF)
  return { dir, def, out: Path.join(dir, 'out') }
}


async function scaffold(out: string, def: string, over: any = {}) {
  await CreateSdkGen({ debug: 'warn' } as any).generate({
    root: 'CreateRoot', name: 'petstore', def, project: 'standard',
    folder: out, install: false, ...over,
  } as any)
}


const read = (out: string, rel: string) => Fs.readFileSync(Path.join(out, rel), 'utf8')


function kit(out: string): any {
  const errs: any[] = []
  const model: any = new Aontu().generate(read(out, PROJECT_REL), { errs })
  equal(errs.length, 0, String(errs[0]?.msg))
  return model?.main?.kit ?? {}
}


// Answers given in order; a question past the script fails the test.
function scripted(answers: string[]) {
  const asked: string[] = []
  const said: string[] = []
  return {
    asked,
    said,
    question: async (text: string) => {
      asked.push(text)
      const answer = answers.shift()
      if (undefined === answer) {
        throw new Error('asked more than the script answers: ' + text)
      }
      return answer
    },
    say: (text: string) => said.push(text),
  }
}


describe('publisher-scope-repository', () => {

  test('with no options the scaffold names Voxgig, as it always has', async () => {
    const w = work()
    await scaffold(w.out, w.def)
    match(read(w.out, SDK_REL), /^origin: 'voxgig-sdk'$/m)
    const project = read(w.out, PROJECT_REL)
    ok(!/^main: kit: (publisher|repo)/m.test(project), project)
    deepEqual(kit(w.out), {})
  })

  test('the options are written where sdkgen reads them', async () => {
    const w = work()
    await scaffold(w.out, w.def, ACME)
    match(read(w.out, SDK_REL), /^origin: 'acme-sdk'$/m)
    deepEqual(kit(w.out), { publisher: ACME.publisher, repo: { path: ACME.repo } })
    deepEqual(declared(Fs, w.out), { project: true, ...ACME })
  })

  test('a leading @ on the scope is dropped, and a scope npm refuses is refused', async () => {
    const w = work()
    await scaffold(w.out, w.def, { origin: '@acme' })
    match(read(w.out, SDK_REL), /^origin: 'acme'$/m)

    const v = work()
    await rejects(() => scaffold(v.out, v.def, { origin: 'Acme Corp' }), /not an npm scope/)
    equal(Fs.existsSync(v.out), false, 'a refused option writes nothing')
    await rejects(() => scaffold(v.out, v.def, { publisher: { security: 'nobody' } }),
      /neither an email address nor/)
    await rejects(() => scaffold(v.out, v.def, { repo: 'just-a-name' }), /not a path/)
  })

  test('a re-scaffold keeps what the project declares, without the options', async () => {
    const w = work()
    await scaffold(w.out, w.def, ACME)
    const project = read(w.out, PROJECT_REL)

    await scaffold(w.out, w.def)
    match(read(w.out, SDK_REL), /^origin: 'acme-sdk'$/m)
    equal(read(w.out, PROJECT_REL), project)

    await scaffold(w.out, w.def, ACME)
    equal(read(w.out, PROJECT_REL), project, 'the same options add nothing twice')
  })

  test('a re-scaffold adds what the project does not declare yet', async () => {
    const w = work()
    await scaffold(w.out, w.def)
    const stub = read(w.out, PROJECT_REL)

    await scaffold(w.out, w.def, { publisher: { name: 'Acme Ltd' } })
    equal(read(w.out, PROJECT_REL).slice(0, stub.length), stub)
    deepEqual(kit(w.out), { publisher: { name: 'Acme Ltd' } })
  })

  test('an option against what the project declares is refused, before anything is written', async () => {
    const w = work()
    await scaffold(w.out, w.def, ACME)
    const before = read(w.out, PROJECT_REL)
    const log = read(w.out, '.sdk/log/create.log')

    await rejects(() => scaffold(w.out, w.def, { publisher: { name: 'Other Ltd' } }),
      /already declares main\.kit\.publisher\.name is "Acme Ltd"/)
    await rejects(() => scaffold(w.out, w.def, { repo: 'other/repo' }),
      /main\.kit\.repo\.path is "acme\/petstore-sdk"/)

    equal(read(w.out, PROJECT_REL), before)
    equal(read(w.out, '.sdk/log/create.log'), log)
  })

  test('a scope option on a re-scaffold moves the scope', async () => {
    const w = work()
    await scaffold(w.out, w.def, ACME)
    await scaffold(w.out, w.def, { origin: 'acme-two' })
    match(read(w.out, SDK_REL), /^origin: 'acme-two'$/m)
  })
})


describe('publisher-prompt', () => {

  test('Enter at every question takes every default, and asks for no publisher detail', async () => {
    const ask = scripted(['', '', ''])
    deepEqual(await askIdentity(ask, 'petstore', { publisher: {} }),
      { origin: undefined, publisher: {}, repo: undefined })
    deepEqual(ask.asked, [
      'Package scope, the npm scope and registry prefix (voxgig-sdk): ',
      'Publisher name (Voxgig): ',
      'Repository (voxgig-sdk/petstore-sdk): ',
    ])
  })

  test('another publisher is asked for its URL and security contact', async () => {
    const ask = scripted(['@acme-sdk', 'Acme Ltd', 'https://acme.example',
      'security@acme.example', ''])
    const found = await askIdentity(ask, 'petstore', { publisher: {} })
    deepEqual(found, {
      origin: 'acme-sdk', publisher: ACME.publisher, repo: undefined,
    })
    equal(ask.asked[4], 'Repository (acme-sdk/petstore-sdk): ',
      'the repository default follows the scope just given')
  })

  test('an answer that would be refused as an option is asked again', async () => {
    const ask = scripted(['Acme Corp', 'acme', 'Acme', 'acme.example', '', 'nobody', '',
      'acme', 'acme/sdk'])
    const found = await askIdentity(ask, 'petstore', { publisher: {} })
    deepEqual(found, { origin: 'acme', publisher: { name: 'Acme' }, repo: 'acme/sdk' })
    equal(ask.said.length, 4, ask.said.join('\n'))
  })

  test('what an option gave is not asked for', async () => {
    const ask = scripted(['https://acme.example'])
    const found = await askIdentity(ask, 'petstore', {
      origin: 'acme', publisher: { name: 'Acme', security: 'security@acme.example' },
      repo: 'acme/petstore-sdk',
    })
    deepEqual(ask.asked, ['Publisher URL (none): '])
    deepEqual(found.publisher,
      { name: 'Acme', security: 'security@acme.example', url: 'https://acme.example' })
  })
})


describe('publisher-options-cli', () => {

  function runBin(args: string[], env: Record<string, string> = {}) {
    const cwd = Fs.mkdtempSync(Path.join(TMP_ROOT, 'cli-'))
    const clean: Record<string, string | undefined> = { ...process.env, ...env }
    for (const key of Object.keys(clean).filter((key) => key.startsWith('npm_config_') &&
      !(key in env))) {
      delete clean[key]
    }
    const run = ChildProcess.spawnSync(process.execPath, [BIN, ...args],
      { cwd, env: clean, encoding: 'utf8' })
    return { cwd, status: run.status, out: run.stdout + run.stderr }
  }

  test('the CLI writes its publisher options, and asks nothing off a terminal', () => {
    const w = work()
    const run = runBin(['petstore', '-d', w.def, '-o', w.out, '--no-install', '--debug', 'warn',
      '--origin', 'acme-sdk', '--publisher', 'Acme Ltd', '--publisher-url', 'https://acme.example',
      '--security', 'security@acme.example', '--repo', 'acme/petstore-sdk'])
    equal(run.status, 0, run.out)
    deepEqual(declared(Fs, w.out), { project: true, ...ACME })
  })

  test('--yes with no name stops with the usage rather than asking', () => {
    const run = runBin(['--yes', '--dryrun', '--no-install'])
    equal(run.status, 1, run.out)
    match(run.out, /must be the project name\. Usage/)
  })

  test('a publisher option npm kept for itself is refused', () => {
    const run = runBin(['petstore', 'Acme', '--no-install', '--dryrun'],
      { npm_config_publisher: 'true' })
    equal(run.status, 1, run.out)
    match(run.out, /npm kept --publisher for itself/)
  })
})

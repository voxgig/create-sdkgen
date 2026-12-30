/* Copyright (c) 2026 Richard Rodger, MIT License */

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import Path from 'node:path'


// One `npm <args>` in the project's .sdk folder; rejects unless it exits 0.
type NpmRun = (args: string[], cwd: string) => Promise<unknown>

type Step = {
  label: string
  args: string[]
  // Restored when the step fails, so a failed add registers nothing.
  staged: boolean
}

type Need = {
  folder: string
  def?: string
  dryrun?: boolean
  install?: boolean
  target?: string[]
  feature?: string[]
  node?: string
  floor?: number
  npm?: () => boolean
}


const SDK = '.sdk'

// Build output and dependencies: a step that rolls back leaves them alone,
// as it does a symbolic link, wherever it is.
const UNSTAGED = ['node_modules', 'dist', 'dist-test']


function floorOf(range: string | undefined): number | undefined {
  const found = /^\s*>=\s*(\d+)/.exec(range ?? '')
  return null == found ? undefined : Number(found[1])
}


// The Node major the toolchain declares, read from this package's own
// copy of aontu, which the scaffold's .sdk installs too.
function toolchainFloor(): number | undefined {
  try {
    return floorOf(require('aontu/package.json').engines?.node)
  }
  catch (err: any) {
    return undefined
  }
}


// A line that is more than a YAML comment, which is what apidef counts as
// content.
const HAS_CONTENT = /^\s*[^#\s]/m

// `openapi` or `swagger` written as a key, at any depth.
const NAMES_VERSION = /(?:openapi|swagger)["'`]?\s*:/

// The file names that apidef reads as a GraphQL schema, which names no version.
const NAMES_GRAPHQL = /\.(?:graphqls?|gql|graphql\.json)$/i


// Refuses only what apidef refuses too. apidef reads a definition leniently
// (a byte-order mark, a trailing comma, flow YAML), so text that is not
// strict JSON passes when it names a version key anywhere.
function defProblem(def: string, fs: any = Fs): string | undefined {
  let source: string
  try {
    if (!fs.statSync(def).isFile()) {
      return `The definition ${def} is not a file.`
    }
    source = String(fs.readFileSync(def, 'utf8'))
  }
  catch (err: any) {
    return `The definition ${def} cannot be read: ${err.message}`
  }

  const text = 0xFEFF === source.charCodeAt(0) ? source.slice(1) : source

  if (!HAS_CONTENT.test(text)) {
    return `The definition ${def} is empty.`
  }

  if (NAMES_GRAPHQL.test(def)) {
    return undefined
  }

  const unnamed = `The definition ${def} names no openapi or swagger version.`

  let parsed: any
  try {
    parsed = JSON.parse(text)
  }
  catch (err: any) {
    return NAMES_VERSION.test(text) ? undefined : unnamed
  }

  return parsed?.openapi || parsed?.swagger ? undefined : unnamed
}


function writable(path: string, fs: any = Fs): string | undefined {
  let at = Path.resolve(path)
  while (!fs.existsSync(at) && Path.dirname(at) !== at) {
    at = Path.dirname(at)
  }
  try {
    if (!fs.statSync(at).isDirectory()) {
      return `The output folder ${path} cannot be made: ${at} is not a folder.`
    }
    fs.accessSync(at, Fs.constants.W_OK)
    return undefined
  }
  catch (err: any) {
    return `The output folder ${path} cannot be written: ${err.message}`
  }
}


function runsNpm(need: Need): boolean {
  return !need.dryrun && (!!need.install ||
    0 < (need.target ?? []).length + (need.feature ?? []).length)
}


// Every check runs before the scaffold writes a file, so a run that cannot
// finish leaves nothing behind.
function prerequisites(need: Need, fs: any = Fs): string[] {
  const found: string[] = []
  const add = (problem: string | undefined) => null == problem || found.push(problem)

  add(writable(need.folder, fs))

  if (null != need.def && '' !== need.def) {
    add(defProblem(need.def, fs))
  }

  if (!runsNpm(need)) {
    return found
  }

  if (null != need.npm && !need.npm()) {
    found.push('npm cannot be run, and the project toolchain is installed with it.')
  }

  const adds = [
    (need.target ?? []).length ? '--target' : '',
    (need.feature ?? []).length ? '--feature' : '',
  ].filter(Boolean)

  const modules = Path.join(need.folder, SDK, 'node_modules')
  if (!need.install && 0 < adds.length && !fs.existsSync(modules)) {
    found.push(
      `${adds.join(' / ')} needs the project toolchain, but ${modules} does not exist ` +
      '(--no-install was given). Re-run without --no-install, or run ' +
      '`npm install` in ' + Path.join(need.folder, SDK) + ' first.')
  }

  return found
}


// What may stop a later step and is not refused: the toolchain declares a
// Node floor that nothing enforces, and it has run on older releases.
function advice(need: Need): string[] {
  const node = need.node ?? process.versions.node
  const floor = need.floor ?? toolchainFloor()
  return runsNpm(need) && null != floor && Number(node.split('.')[0]) < floor ?
    [`The project toolchain declares Node ${floor} or later, and this is Node ${node}: ` +
      'the install or an add may fail.'] : []
}


// Where a standard project's indexed items come from. The scaffold pins both
// packages, and moving a pin leaves the copies their adds made unchanged.
const SUPPLIER: Record<string, string> = {
  target: '@voxgig/sdkgen',
  feature: '@voxgig/sdkgen',
  edition: '@voxgig/docgen',
}

const INCLUDE = /^\s*@\s*(["'`])(.+?)\1/gm

type Installed = {
  kinds: string[]
  pins: Record<string, string | undefined>
}


function readText(path: string, fs: any): string | undefined {
  try {
    return String(fs.readFileSync(path, 'utf8'))
  }
  catch (err: any) {
    return undefined
  }
}


function pinsOf(folder: string, fs: any = Fs): Record<string, string | undefined> {
  let manifest: any
  try {
    manifest = JSON.parse(readText(Path.join(folder, SDK, 'package.json'), fs) ?? '{}')
  }
  catch (err: any) {
    manifest = {}
  }
  return Object.fromEntries([...new Set(Object.values(SUPPLIER))].map((name: string) =>
    [name, manifest?.devDependencies?.[name] ?? manifest?.dependencies?.[name]]))
}


// An add records the package an item came from as a line of its model file.
function suppliedBy(text: string, name: string): boolean {
  return text.split('\n').some((line: string) => line.trim() === "package: '" + name + "'")
}


function installedItems(folder: string, fs: any = Fs): Installed {
  const model = Path.join(folder, SDK, 'model')
  const kinds = Object.keys(SUPPLIER).filter((kind: string) =>
    ['.aontu', '.aon'].some((ext: string) =>
      [...(readText(Path.join(model, kind, kind + '-index' + ext), fs) ?? '').matchAll(INCLUDE)]
        .some((include: RegExpMatchArray) => !include[2].startsWith('@') &&
          suppliedBy(readText(Path.join(model, kind, include[2]), fs) ?? '', SUPPLIER[kind]))))
  return { kinds, pins: pinsOf(folder, fs) }
}


function listed(words: string[]): string {
  return 1 === words.length ? words[0] :
    words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1]
}


function refreshNote(folder: string, before: Installed,
  pins: Record<string, string | undefined>, install: boolean): string | undefined {
  if (0 === before.kinds.length) {
    return undefined
  }

  const packages = [...new Set(before.kinds.map((kind: string) => SUPPLIER[kind]))]
  const moved = packages
    .filter((name: string) =>
      null != before.pins[name] && null != pins[name] && before.pins[name] !== pins[name])
    .map((name: string) => name + ' from ' + before.pins[name] + ' to ' + pins[name])

  return [
    (0 < moved.length ? 'The scaffold moved ' + listed(moved) + '. ' : '') +
    'The ' + listed(before.kinds.map((kind: string) => kind + 's')) +
    ' this project installed are still the copies made when each was added. ' +
    'Refresh them before you generate:',
    '  ' + [
      'cd ' + JSON.stringify(Path.join(folder, SDK)),
      ...(install ? [] : ['npm install']),
      'npx voxgig-sdkgen package update ' + packages.join(',') + ' --no-fetch',
      'npm run generate',
    ].join(' && '),
    '`npx voxgig-sdkgen doctor` lists any copy that still differs. A package the ' +
    'project added itself, such as a language pack, keeps its version: ' +
    '`npx voxgig-sdkgen package list` names each one.',
  ].join('\n')
}


function steps(install: boolean, target: string[], feature: string[]): Step[] {
  return [
    ...(install ? [{ label: 'npm install', args: ['install'], staged: false }] : []),
    ...target.map((name: string) =>
      ({ label: 'target ' + name, args: ['run', 'add-target', name], staged: true })),
    ...feature.map((name: string) =>
      ({ label: 'feature ' + name, args: ['run', 'add-feature', name], staged: true })),
  ]
}


function files(root: string, rel = ''): string[] {
  const dir = Path.join(root, rel)
  if (!Fs.existsSync(dir)) {
    return []
  }
  return Fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const sub = '' === rel ? entry.name : rel + '/' + entry.name
    if (('' === rel && UNSTAGED.includes(entry.name)) || entry.isSymbolicLink()) {
      return []
    }
    return entry.isDirectory() ? files(root, sub) : [sub]
  })
}


// A copy of .sdk, less its dependencies and build output, put back exactly
// when the step after it fails.
function stage(sdk: string) {
  const copy = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'create-sdkgen-stage-'))
  const before = files(sdk)
  for (const rel of before) {
    Fs.mkdirSync(Path.dirname(Path.join(copy, rel)), { recursive: true })
    Fs.copyFileSync(Path.join(sdk, rel), Path.join(copy, rel))
  }

  return {
    restore() {
      const kept = new Set(before)
      for (const rel of files(sdk).filter((rel) => !kept.has(rel))) {
        Fs.rmSync(Path.join(sdk, rel), { force: true })
        let dir = Path.dirname(rel)
        while ('.' !== dir && 0 === Fs.readdirSync(Path.join(sdk, dir)).length) {
          Fs.rmdirSync(Path.join(sdk, dir))
          dir = Path.dirname(dir)
        }
      }
      for (const rel of before) {
        Fs.mkdirSync(Path.dirname(Path.join(sdk, rel)), { recursive: true })
        Fs.copyFileSync(Path.join(copy, rel), Path.join(sdk, rel))
      }
    },
    drop() {
      Fs.rmSync(copy, { recursive: true, force: true })
    },
  }
}


function finishCommand(sdk: string, left: Step[]): string {
  const target = left.filter((step) => 'add-target' === step.args[1]).map((step) => step.args[2])
  const feature = left.filter((step) => 'add-feature' === step.args[1]).map((step) => step.args[2])
  return ['cd ' + JSON.stringify(sdk),
    ...(left.some((step) => 'install' === step.args[0]) ? ['npm install'] : []),
    ...(0 < target.length ? ['npm run add-target ' + target.join(',')] : []),
    ...(0 < feature.length ? ['npm run add-feature ' + feature.join(',')] : []),
  ].join(' && ')
}


function report(err: any, folder: string, fresh: boolean, done: string[],
  failed: Step, left: Step[]): Error {
  const sdk = Path.join(folder, SDK)
  const lines = [
    String(err?.message ?? err),
    'The scaffold of ' + folder + ' stopped at ' + failed.label + '.',
    '  Done: ' + ['the scaffold files', ...done].join(', ') + '.',
    '  Not done: ' + left.map((step) => step.label).join(', ') + '.',
    ...(failed.staged ?
      ['  ' + failed.label + ' was rolled back, so nothing of it is registered.'] : []),
    'To finish, run the same command again, or:',
    '  ' + finishCommand(sdk, left),
    fresh ?
      'To undo, remove the folder this run created: rm -rf ' + JSON.stringify(folder) :
      'To undo, restore the project from version control, as in: git -C ' +
      JSON.stringify(folder) + ' restore . && git -C ' + JSON.stringify(folder) + ' status',
  ]
  const out = new Error(lines.join('\n'))
  ;(out as any).cause = err
  return out
}


// Runs the steps after the scaffold files are written, one at a time. A step
// that fails stops the rest and is reported with what remains.
async function finish(folder: string, fresh: boolean, todo: Step[], npm: NpmRun) {
  const sdk = Path.join(folder, SDK)
  const done: string[] = []

  for (let i = 0; i < todo.length; i++) {
    const step = todo[i]
    const staged = step.staged ? stage(sdk) : null
    try {
      await npm(step.args, sdk)
    }
    catch (err: any) {
      staged?.restore()
      throw report(err, folder, fresh, done, step, todo.slice(i))
    }
    finally {
      staged?.drop()
    }
    done.push(step.label)
  }
}


export type {
  Installed,
  Need,
  NpmRun,
  Step,
}


export {
  advice,
  defProblem,
  finish,
  floorOf,
  installedItems,
  pinsOf,
  prerequisites,
  refreshNote,
  steps,
}

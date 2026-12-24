/* Copyright (c) 2024-2025 Richard Rodger, MIT License */

import * as Fs from 'node:fs'
import * as Os from 'node:os'
import Path from 'node:path'
import { spawn, spawnSync } from 'child_process'

import * as JostracaModule from 'jostraca'

import { showChanges, prettyPino, Pino } from '@voxgig/util'

import Pkg from '../package.json'

import { TARGETS, forwardingError } from './args'

import { gitVersions, withCopyMerge } from './copymerge'

import {
  NAME_REQUIRED, NAME_USAGE, askName, interactive, nameProblem, terminalAsk,
} from './prompt'

import {
  DEFAULT_ORIGIN, askIdentity, declared, defaultRepo, identityProblem, normalOrigin, overlay,
} from './identity'
import type { Identity, Publisher } from './identity'

import {
  advice, defProblem, finish, floorOf, installedItems, pinsOf, prerequisites, refreshNote, steps,
} from './finish'
import type { NpmRun } from './finish'

import {
  SCAFFOLD_BASE, SCAFFOLD_CONFLICT,
  fingerprint, scaffoldMode, readScaffold, recordScaffold,
} from './scaffold-record'


type FullCreateSdkGenOptions = {
  fs?: any
  debug?: boolean | string
  npm?: NpmRun
  pino?: ReturnType<typeof Pino>

}

type CreateSdkGenOptions = Partial<FullCreateSdkGenOptions>


type GenerateSpec = {
  sdk_folder: string

  name: string // Name of SDK project.
  def: string // Path to OpenAPI definition file, copied into SDK project.
  root: string // Path to Root template component.
  project: string // Project template name
  debug?: string
  dryrun?: boolean
  target?: string[]
  feature?: string[]
  install?: boolean // perform installation - run npm install
  force?: boolean // take the incoming scaffold over local changes
  keep?: boolean // keep local changes whose merge stops
  folder?: string // Target folder for project
  origin?: string // package scope, `origin` in sdk.aontu
  publisher?: Publisher // main.kit.publisher, written to project.aontu
  repo?: string // main.kit.repo.path, written to project.aontu
  overlay?: string // what the scaffold appends to project.aontu

}


const { names, Jostraca } = JostracaModule


const SDK_FOLDER = '.sdk'


function CreateSdkGen(opts: FullCreateSdkGenOptions) {
  const fs = opts.fs || Fs

  const debug = opts.debug
  const pino = prettyPino('create', opts)
  const log = pino.child({ cmp: 'create' })

  const jostraca = Jostraca()

  async function generate(spec: GenerateSpec) {
    const start = Date.now()

    let dryrun = !!spec.dryrun

    log.info({
      point: 'generate-start',
      start,
      note: spec.project + (dryrun ? ' ** DRY RUN **' : '')
    })
    log.debug({ point: 'generate-spec', spec, note: JSON.stringify(spec, null, 2) })

    const projectFolder = resolveProjectFolder(spec)
    const rootPath = Path.join(projectFolder, spec.root)

    const rootModule: any = require(rootPath)
    const CreateRoot = rootModule.CreateRoot

    const name = spec.name
    const defGiven = null != spec.def && '' !== spec.def

    // A given-but-missing --def is a mistake; omitting --def entirely
    // legitimately gets the placeholder spec below.
    if (defGiven && !fs.existsSync(spec.def)) {
      throw new Error(`OpenAPI definition file not found: ${spec.def}`)
    }

    spec.def = defGiven ? spec.def : name + '-openapi3.yml'

    spec.sdk_folder = SDK_FOLDER

    const cwd = process.cwd()

    const folder = (null == spec.folder || '' == spec.folder) ?
      Path.join(cwd, name + (name.endsWith('-sdk') ? '' : '-sdk')) :
      Path.isAbsolute(spec.folder) ? spec.folder :
        Path.join(cwd, spec.folder)

    const given: Identity = {
      origin: normalOrigin(spec.origin),
      publisher: spec.publisher,
      repo: spec.repo,
    }
    const problem = identityProblem(given)
    if (null != problem) {
      throw new Error(problem)
    }
    const have = declared(fs, folder)
    spec.overlay = overlay(given, have)
    spec.origin = given.origin ?? have.origin ?? DEFAULT_ORIGIN

    const need = {
      folder,
      def: defGiven ? spec.def : undefined,
      dryrun,
      install: spec.install,
      target: spec.target,
      feature: spec.feature,
      npm: null == opts.npm ? npmRuns : undefined,
    }
    const unmet = prerequisites(need, fs)
    if (0 < unmet.length) {
      throw new Error(unmet.join('\n') + '\nNothing was written.')
    }
    for (const note of advice(need)) {
      log.warn({ point: 'generate-prerequisite', note })
    }

    const fresh = !fs.existsSync(folder) || 0 === fs.readdirSync(folder).length
    const before = installedItems(folder, fs)

    // A dry run must not touch the filesystem — logCreate() mkdir's
    // <folder>/.sdk/log and appends to create.log, which created a real
    // directory tree for a run that is supposed to write nothing.
    if (!dryrun) {
      logCreate(folder)
    }

    const jopts = {
      fs: () => fs,
      debug,
      folder,
      log: log.child({ cmp: 'jostraca' }),
      meta: { spec },
      existing: {
        txt: {
          write: true,
          merge: false
        }
      },
      control: {
        dryrun,
      }
    }

    const model = {
      name,
      project_name: name,
      project_kind: spec.project,
      year: new Date().getFullYear(),
      create_version: Pkg.version
    }

    names(model, model.name)
    names(model, model.name, 'project_name')

    log.debug({
      point: 'generate-jostraca',
      jostraca: jopts,
      note: JSON.stringify(jopts, null, 2)
    })

    const kept = new Set<string>([...(rootModule.KEPT ?? []), ...(rootModule.SEEDS ?? [])]
      .map((rel: string) => SDK_FOLDER + '/' + rel))

    const manage = (rel: string) => !kept.has(rel) &&
      !rel.startsWith(SDK_FOLDER + '/def/') && !rel.startsWith(SDK_FOLDER + '/log/') &&
      !rel.split('/').includes('.jostraca') && !rel.endsWith('.aon')

    const keyed = new Set<string>((rootModule.KEYED ?? [])
      .map((rel: string) => SDK_FOLDER + '/' + rel))

    const record = readScaffold(fs, folder)

    const jres = await withCopyMerge({
      fs,
      folder,
      log,
      mode: scaffoldMode(fs, folder),
      what: 'create-sdkgen ' + name,
      force: !!spec.force,
      keep: !!spec.keep,
      dryrun,
      manage,
      keyed: (rel: string) => keyed.has(rel),
      recorded: (rel: string) => record[rel],
      fingerprint,
      basedir: SCAFFOLD_BASE,
      conflictdir: SCAFFOLD_CONFLICT,
      versions: gitVersions,
    }, async (gfs: any) => {
      const res = await jostraca.generate({ ...jopts, fs: () => gfs },
        () => CreateRoot({ model, spec }))

      if (!dryrun) {
        recordScaffold(gfs, folder, res, Pkg.version, manage, record)
      }

      return res
    })

    showChanges(jopts.log, 'generate-result', jres, process.cwd())

    if (spec.dryrun || !spec.install) {
      log.info({ point: 'generate-install', note: 'skipping npm install' })
    }

    if (!spec.dryrun) {
      await finish(folder, fresh, steps(!!spec.install, spec.target ?? [], spec.feature ?? []),
        opts.npm ?? ((args: string[], cwd: string) => {
          log.info({ point: 'generate-npm', note: 'npm ' + args.join(' ') + ' in ' + cwd })
          return runNpm(args, { cwd, env: npmEnv(), stdio: 'inherit' })
        }))

      const refresh = fresh ? undefined :
        refreshNote(folder, before, pinsOf(folder, fs), !!spec.install)
      if (null != refresh) {
        log.warn({ point: 'generate-refresh', note: refresh })
      }
    }

    log.info({ point: 'generate-end' })
  }


  function resolveProjectFolder(spec: GenerateSpec) {
    let projectFolder = spec.project

    if (Path.isAbsolute(projectFolder)) {
      return projectFolder
    }

    projectFolder = Path.resolve(Path.join(__dirname, 'project', spec.project))


    if (!fs.existsSync(projectFolder)) {
      projectFolder = spec.project
    }

    return projectFolder
  }


  function escapeShellArg(arg: string): string {
    // If arg contains no special characters, return as-is
    if (/^[~a-zA-Z0-9_\-\.\/]+$/.test(arg)) {
      return arg
    }

    // Otherwise, wrap in single quotes and escape any single quotes
    return "'" + arg.replace(/'/g, "'\\''") + "'"
  }


  function logCreate(folder: string) {
    try {
      const logFolder = Path.join(folder, SDK_FOLDER, 'log')

      if (!fs.existsSync(logFolder)) {
        fs.mkdirSync(logFolder, { recursive: true })
      }

      const now = new Date()
      const utcTimestamp = '[' + now.toISOString() + ']'

      const timezoneName = Intl.DateTimeFormat().resolvedOptions().timeZone
      const localISOString = now.getFullYear() + '-' +
        String(now.getMonth() + 1).padStart(2, '0') + '-' +
        String(now.getDate()).padStart(2, '0') + 'T' +
        String(now.getHours()).padStart(2, '0') + ':' +
        String(now.getMinutes()).padStart(2, '0') + ':' +
        String(now.getSeconds()).padStart(2, '0') + '.' +
        String(now.getMilliseconds()).padStart(3, '0')
      const localTimestamp = timezoneName + '=' + localISOString

      const homeDir = Os.homedir()
      const command = process.argv
        .map(arg => arg.replace(homeDir, '~'))
        .map(escapeShellArg)
        .join(' ')

      const logLine = `${utcTimestamp}  ${localTimestamp}  CREATE  ${command}\n`

      const logFile = Path.join(logFolder, 'create.log')
      fs.appendFileSync(logFile, logLine, 'utf8')
    }
    catch (err) {
      log.debug({ point: 'logCreate-error', err })
    }
  }


  return {
    generate,
  }

}




type Host = {
  platform: string
  env: Record<string, string | undefined>
  execPath: string
  exists: (path: string) => boolean
}

type NpmLaunch = {
  command: string
  args: string[]
  shell?: boolean
}


const HOST: Host = {
  platform: process.platform,
  env: process.env,
  execPath: process.execPath,
  exists: (path: string) => Fs.existsSync(path),
}

const NPM_CLI_RE = /[\\/]npm-cli\.js$/

const CMD_UNSAFE_RE = /["%\r\n]/


// On Windows npm is npm.cmd, which spawn cannot find without a shell and
// refuses to run without one, so npm's own script runs on this node instead.
function npmLaunch(args: string[], host: Host = HOST): NpmLaunch {
  if ('win32' !== host.platform) {
    return { command: 'npm', args }
  }

  const bundled = Path.win32.join(
    Path.win32.dirname(host.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  const cli = [host.env.npm_execpath, bundled]
    .find((file) => null != file && NPM_CLI_RE.test(file) && host.exists(file))

  if (null != cli) {
    return { command: host.execPath, args: [cli, ...args] }
  }

  // A command string, so cmd.exe sees each argument quoted, and only quoted.
  const unsafe = args.find((arg: string) => CMD_UNSAFE_RE.test(arg))
  if (null != unsafe) {
    throw new Error(`Cannot pass ${JSON.stringify(unsafe)} to npm.cmd through cmd.exe.`)
  }
  return {
    command: ['npm.cmd', ...args.map((arg: string) => '"' + arg + '"')].join(' '),
    args: [],
    shell: true,
  }
}


// The child resolves `node` to this one. Windows spells the key `Path`, and a
// second spelling beside it would leave the choice to key order.
function npmEnv(host: Host = HOST): Record<string, string | undefined> {
  const win = 'win32' === host.platform
  const P = win ? Path.win32 : Path.posix
  const key = (win ?
    Object.keys(host.env).find((name: string) => 'PATH' === name.toUpperCase()) :
    undefined) ?? 'PATH'
  const dirs = [P.dirname(host.execPath), host.env[key]].filter(Boolean)
  return { ...host.env, [key]: dirs.join(P.delimiter) }
}


// Run `npm <args>` to completion, rejecting on spawn error or non-zero exit.
function runNpm(args: string[], spawn_opts: any): Promise<null> {
  return new Promise((resolve, reject) => {
    const launch = npmLaunch(args)
    const child = spawn(launch.command, launch.args,
      launch.shell ? { ...spawn_opts, shell: true } : spawn_opts)

    child.on('error', (err) => reject(new Error(`Failed to start npm: ${err.message}`)))

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`npm ${args.join(' ')} exited with code ${code}`))
      }
      else {
        resolve(null)
      }
    })
  })
}


function npmRuns(): boolean {
  try {
    const launch = npmLaunch(['--version'])
    const run = spawnSync(launch.command, launch.args,
      { env: npmEnv(), stdio: 'ignore', shell: !!launch.shell })
    return 0 === run.status
  }
  catch (err: any) {
    return false
  }
}



export type {
  CreateSdkGenOptions,
  NpmRun,
  Identity,
  Publisher,
  Host,
  NpmLaunch,
}



export {
  CreateSdkGen,
  DEFAULT_ORIGIN,
  advice,
  askIdentity,
  declared,
  defProblem,
  defaultRepo,
  floorOf,
  installedItems,
  NAME_REQUIRED,
  NAME_USAGE,
  TARGETS,
  askName,
  forwardingError,
  interactive,
  nameProblem,
  npmEnv,
  npmLaunch,
  pinsOf,
  prerequisites,
  refreshNote,
  terminalAsk,
}

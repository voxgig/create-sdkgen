/* Copyright (c) 2026 Richard Rodger, MIT License */

import Path from 'node:path'

import { Aontu } from 'aontu'

import type { Ask } from './prompt'


type Publisher = {
  name?: string
  url?: string
  security?: string
}

// Who publishes the SDK and where it lives: `origin`, `main.kit.publisher`
// and `main.kit.repo.path` in the model. An absent field is the default.
type Identity = {
  origin?: string
  publisher?: Publisher
  repo?: string
}

type Declared = Identity & {
  project: boolean
  publisher: Publisher
}


const DEFAULT_ORIGIN = 'voxgig-sdk'
const DEFAULT_PUBLISHER = 'Voxgig'

const PUBLISHER_KEYS = ['name', 'url', 'security'] as const

const SDK_MODEL = ['.sdk', 'model', 'sdk.aontu']
const SDK_MODEL_AON = ['.sdk', 'model', 'sdk.aon']
const PROJECT_MODEL = ['.sdk', 'model', 'project.aontu']

const ORIGIN_RE = /^[a-z0-9][a-z0-9._-]*$/
const URL_RE = /^https?:\/\/\S+$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const REPO_RE = /^[\w.-]+(\/[\w.-]+)+$/


function sdkName(name: string): string {
  return name.endsWith('-sdk') ? name : name + '-sdk'
}


function defaultRepo(origin: string, name: string): string {
  return origin + '/' + sdkName(name)
}


function originProblem(origin: string): string | undefined {
  return ORIGIN_RE.test(origin) ? undefined :
    `The package scope "${origin}" is not an npm scope: lowercase letters, ` +
    'digits, dots, dashes and underscores, as in acme-sdk.'
}


function urlProblem(url: string): string | undefined {
  return '' === url || URL_RE.test(url) ? undefined :
    `The publisher URL "${url}" is not an http or https URL.`
}


function securityProblem(security: string): string | undefined {
  return '' === security || EMAIL_RE.test(security) || URL_RE.test(security) ? undefined :
    `The security contact "${security}" is neither an email address nor an http or https URL.`
}


function repoProblem(repo: string): string | undefined {
  return '' === repo || REPO_RE.test(repo) ? undefined :
    `The repository "${repo}" is not a path such as acme/acme-sdk.`
}


function identityProblem(id: Identity): string | undefined {
  return [
    null == id.origin ? undefined : originProblem(id.origin),
    urlProblem(id.publisher?.url ?? ''),
    securityProblem(id.publisher?.security ?? ''),
    repoProblem(id.repo ?? ''),
  ].find((problem) => null != problem)
}


// A leading @ is how a scope is often written; the model holds it bare.
function normalOrigin(origin: string | undefined): string | undefined {
  return null == origin ? undefined : origin.trim().replace(/^@/, '')
}


function read(fs: any, folder: string, rel: string[]): string | null {
  const path = Path.join(folder, ...rel)
  return fs.existsSync(path) ? String(fs.readFileSync(path, 'utf8')) : null
}


// What the project already says about itself, read without building the
// model: `origin` from sdk.aontu, the rest from the project overlay.
function declared(fs: any, folder: string): Declared {
  const sdk = read(fs, folder, SDK_MODEL) ?? read(fs, folder, SDK_MODEL_AON)
  const project = read(fs, folder, PROJECT_MODEL)

  const found: Declared = {
    project: null != sdk,
    origin: sdk?.match(/^origin:\s*['"]([^'"]*)['"]/m)?.[1],
    publisher: {},
  }

  if (null == project) {
    return found
  }

  const errs: any[] = []
  let kit: any
  try {
    kit = new Aontu().generate(project, { errs })?.main?.kit
  }
  catch (err: any) {
    errs.push(err)
  }

  if (0 < errs.length) {
    // Unreadable alone: count anything it names as declared, so nothing is
    // asked for or written over it.
    const text = project.replace(/#.*$/gm, '')
    if (/\bpublisher\s*:/.test(text)) {
      PUBLISHER_KEYS.forEach((key) => found.publisher[key] = '')
    }
    if (/\brepo\s*:/.test(text)) {
      found.repo = ''
    }
    return found
  }

  for (const key of PUBLISHER_KEYS) {
    if ('string' === typeof kit?.publisher?.[key]) {
      found.publisher[key] = kit.publisher[key]
    }
  }
  if ('string' === typeof kit?.repo?.path) {
    found.repo = kit.repo.path
  }

  return found
}


// The overlay text for what the project does not declare yet. A field the
// project declares with another value is refused, since the overlay is the
// project's own file.
function overlay(given: Identity, have: Declared): string {
  const problems: string[] = []
  const publisher: [string, string][] = []

  for (const key of PUBLISHER_KEYS) {
    const value = given.publisher?.[key]
    if (null == value || '' === value) {
      continue
    }
    const held = have.publisher[key]
    if (null == held) {
      publisher.push([key, value])
    }
    else if (held !== value) {
      problems.push(`main.kit.publisher.${key} is "${held}"`)
    }
  }

  let repo: string | undefined
  if (null != given.repo && '' !== given.repo) {
    if (null == have.repo) {
      repo = given.repo
    }
    else if (have.repo !== given.repo) {
      problems.push(`main.kit.repo.path is "${have.repo}"`)
    }
  }

  if (0 < problems.length) {
    throw new Error('The project already declares ' + problems.join(' and ') +
      ' in ' + PROJECT_MODEL.join('/') + '. Change it there, or leave the option out.')
  }

  const lines: string[] = []
  if (0 < publisher.length) {
    lines.push('main: kit: publisher: {',
      ...publisher.map(([key, value]) => '  ' + key + ': ' + JSON.stringify(value)), '}')
  }
  if (null != repo) {
    lines.push('main: kit: repo: path: ' + JSON.stringify(repo))
  }

  return 0 === lines.length ? '' :
    '\n# Who publishes this SDK, and where its repository is.\n' + lines.join('\n') + '\n'
}


async function askFor(ask: Ask, text: string, def: string,
  problem: (answer: string) => string | undefined): Promise<string> {
  for (; ;) {
    const answer = (await ask.question(text + ' (' + ('' === def ? 'none' : def) + '): ')).trim()
    const value = '' === answer ? def : answer
    const found = problem(value)
    if (null == found) {
      return value
    }
    ask.say(found)
  }
}


// Asks only for what no option gave. An answer equal to the default is
// returned as absent, so a project that takes every default is written as
// one scaffolded without the questions.
async function askIdentity(ask: Ask, name: string, given: Identity): Promise<Identity> {
  const origin = given.origin ?? normalOrigin(await askFor(ask,
    'Package scope, the npm scope and registry prefix', DEFAULT_ORIGIN,
    (answer) => originProblem(normalOrigin(answer) as string))) as string

  const publisher: Publisher = { ...given.publisher }

  if (null == publisher.name) {
    const answer = await askFor(ask, 'Publisher name', DEFAULT_PUBLISHER, () => undefined)
    publisher.name = DEFAULT_PUBLISHER === answer ? '' : answer
  }

  if ('' !== publisher.name) {
    if (null == publisher.url) {
      publisher.url = await askFor(ask, 'Publisher URL', '', urlProblem)
    }
    if (null == publisher.security) {
      publisher.security = await askFor(ask,
        'Security contact, an email address or URL', '', securityProblem)
    }
  }

  let repo = given.repo
  if (null == repo) {
    const def = defaultRepo(origin, name)
    const answer = await askFor(ask, 'Repository', def, repoProblem)
    repo = def === answer ? undefined : answer
  }

  return {
    origin: DEFAULT_ORIGIN === origin && null == given.origin ? undefined : origin,
    publisher: Object.fromEntries(Object.entries(publisher)
      .filter(([, value]) => null != value && '' !== value)),
    repo,
  }
}


export type {
  Declared,
  Identity,
  Publisher,
}


export {
  DEFAULT_ORIGIN,
  askIdentity,
  declared,
  defaultRepo,
  identityProblem,
  normalOrigin,
  overlay,
}

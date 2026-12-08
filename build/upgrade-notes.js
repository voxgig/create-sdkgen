// List what the upgrade guides say between the toolchain pins of the latest
// release and the pins about to be released. With --gate, stop until the
// listing is acknowledged with its token. Sections are compared by their
// text, because a guide's headings do not reliably name the release that
// carries a change. A release a pin crosses that has no section of its own is
// listed too, since a guide says nothing of a release it leaves out, and so
// is each release crossed of a package that publishes no guide.
//
//   node build/upgrade-notes.js                    list; npm run toolchain ends with it
//   node build/upgrade-notes.js --gate --ack=TOKEN make publish runs this
//
// --from=<ref> and --to=<ref> replace the old pins (the latest release tag on
// origin) and the new pins (the working tree). A ref is a tag on origin or a
// path to a scaffold package.json, so a past release can be replayed.

'use strict'

const Crypto = require('node:crypto')
const Fs = require('node:fs')
const Path = require('node:path')
const { execFileSync } = require('node:child_process')

const ROOT = Path.join(__dirname, '..')
const MANIFEST = 'project/standard/.sdk/package.json'

const TOOLCHAIN = ['@voxgig/apidef', '@voxgig/model', '@voxgig/sdkgen', '@voxgig/docgen']

// Where each package tags its releases, as v<version>.
const REPOS = {
  '@voxgig/apidef': 'voxgig/apidef',
  '@voxgig/model': 'voxgig/model',
  '@voxgig/sdkgen': 'voxgig/sdkgen',
  '@voxgig/docgen': 'voxgig/docgen',
}

// The packages that publish an upgrade guide, read at the tag v<version>.
const GUIDES = {
  '@voxgig/sdkgen': { repo: REPOS['@voxgig/sdkgen'], path: 'docs/how-to/upgrade-the-generator.md' },
}

const FETCH_MS = 20_000

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/


function splitSections(text) {
  const sections = []
  let current = { heading: '', lines: [] }
  let fence = null
  for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (null != marker) {
      if (null == fence) {
        fence = marker[1]
      }
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) {
        fence = null
      }
    }
    else if (null == fence && line.startsWith('## ')) {
      sections.push(current)
      current = { heading: line.slice(3).trim(), lines: [] }
    }
    current.lines.push(line)
  }
  sections.push(current)
  return sections
    .map((section) => ({ heading: section.heading, text: section.lines.join('\n').trimEnd() }))
    .filter((section) => '' !== section.text)
}


// Every section of the new text whose text the old one does not hold,
// marked new when no old section has its heading.
function changedSections(oldText, newText) {
  const old = splitSections(oldText)
  const texts = new Set(old.map((section) => section.text))
  const headings = new Set(old.map((section) => section.heading))
  return splitSections(newText)
    .filter((section) => !texts.has(section.text))
    .map((section) => Object.assign({}, section, {
      status: headings.has(section.heading) ? 'changed' : 'new',
    }))
}


function outline(section) {
  const subheadings = []
  const paragraphs = []
  let block = []
  let fence = null
  const flush = () => {
    if (0 < block.length) {
      paragraphs.push(block.join('\n'))
    }
    block = []
  }
  for (const line of section.text.split('\n').slice('' === section.heading ? 0 : 1)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (null != marker) {
      flush()
      fence = null == fence ? marker[1]
        : (marker[1][0] === fence[0] && marker[1].length >= fence.length ? null : fence)
    }
    else if (null != fence) {
      continue
    }
    else if (line.startsWith('### ')) {
      flush()
      subheadings.push(line.slice(4).trim())
    }
    else if ('' === line.trim() || line.startsWith('#')) {
      flush()
    }
    else {
      block.push(line)
    }
  }
  flush()
  return { heading: section.heading, subheadings, paragraph: paragraphs[0] || '' }
}


function ackToken(sections) {
  const hash = Crypto.createHash('sha256')
  for (const section of sections) {
    hash.update(section.text)
    hash.update('\0')
  }
  return hash.digest('hex').slice(0, 8)
}


function pinVersion(range) {
  const match = String(range).match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/)
  if (null == match) {
    throw new Error('cannot read a version from the pin ' + JSON.stringify(range))
  }
  return match[1]
}


function compareVersions(a, b) {
  const pa = String(a).match(SEMVER)
  const pb = String(b).match(SEMVER)
  for (let i = 1; i <= 3; i++) {
    const diff = Number(pa[i]) - Number(pb[i])
    if (0 !== diff) {
      return diff
    }
  }
  if (pa[4] === pb[4]) {
    return 0
  }
  return null == pa[4] ? 1 : null == pb[4] ? -1 : (pa[4] < pb[4] ? -1 : 1)
}


// The newest release tag in `git ls-remote --tags --refs` output; prereleases
// are skipped, so the notes are read against what `latest` installs.
function latestReleaseTag(lsRemote) {
  const tags = String(lsRemote).split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => 2 === parts.length && parts[1].startsWith('refs/tags/'))
    .map(([sha, ref]) => ({ sha, tag: ref.slice('refs/tags/'.length) }))
    .filter(({ tag }) => SEMVER.test(tag) && !tag.includes('-') && tag.startsWith('v'))
  if (0 === tags.length) {
    return null
  }
  return tags.sort((a, b) => compareVersions(b.tag, a.tag))[0]
}


// The release versions in `git ls-remote --tags --refs` output that a pin
// crosses: above `from`, up to and including `to`, lowest first.
function crossedReleases(lsRemote, from, to) {
  return String(lsRemote).split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => 2 === parts.length && parts[1].startsWith('refs/tags/v'))
    .map((parts) => parts[1].slice('refs/tags/v'.length))
    .filter((version) => SEMVER.test(version) && !version.includes('-'))
    .filter((version) => 0 < compareVersions(version, from) && 0 >= compareVersions(version, to))
    .sort(compareVersions)
}


// The versions no section of the guide is headed for. A heading names a
// version where the version stands in it as a whole word.
function silentReleases(guideText, versions) {
  const headings = splitSections(guideText).map((section) => section.heading)
  return versions.filter((version) => {
    const named = new RegExp('(?<![0-9.])' + version.replace(/\./g, '\\.') + '(?![0-9]|\\.[0-9]|-)')
    return !headings.some((heading) => named.test(heading))
  })
}


function silentSection(name, repo, version, previous) {
  return {
    heading: version,
    status: 'no section',
    silent: true,
    text: name + ' ' + version + ' has no section in the upgrade guide',
    paragraph: 'The guide has no section headed for ' + version + ', so it says nothing of what\n' +
      'that release changes. Regenerate a project across it and read the diff,\n' +
      'beside what the release merged:\n' +
      'https://github.com/' + repo + '/compare/v' + previous + '...v' + version,
  }
}


function unguidedSection(name, repo, version, previous) {
  return {
    heading: name + ' ' + version,
    status: 'no upgrade guide',
    silent: true,
    text: name + ' ' + version + ' has no upgrade guide',
    paragraph: name + ' publishes no upgrade guide, so nothing states what ' + version + '\n' +
      'changes. Regenerate a project across it and read the diff, beside what the\n' +
      'release merged:\n' +
      'https://github.com/' + repo + '/compare/v' + previous + '...v' + version,
  }
}


// The entries for a pin of a package that publishes no guide: one for each
// release it crosses. A pin moved up to a version with no tag cannot be read.
function unguidedReleases(name, lsRemote, from, to) {
  const crossed = crossedReleases(lsRemote, from, to)
  if (0 < compareVersions(to, from) && !crossed.includes(to)) {
    throw new Error(name + ' has no release tag v' + to + ' in ' + REPOS[name] +
      ', so what the pin crosses cannot be listed')
  }
  return crossed.map((version, at) =>
    unguidedSection(name, REPOS[name], version, 0 === at ? from : crossed[at - 1]))
}


function movedPins(oldManifest, newManifest) {
  const oldDeps = Object.assign({}, oldManifest.dependencies, oldManifest.devDependencies)
  const newDeps = Object.assign({}, newManifest.dependencies, newManifest.devDependencies)
  return TOOLCHAIN
    .filter((name) => null != newDeps[name])
    .map((name) => ({ name, from: oldDeps[name], to: newDeps[name] }))
    .filter((pin) => null == pin.from || pinVersion(pin.from) !== pinVersion(pin.to))
}


function git(args) {
  return execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}


function remoteTags() {
  try {
    return git(['ls-remote', '--tags', '--refs', 'origin', 'v*'])
  }
  catch (err) {
    throw new Error('cannot list the tags on origin: ' + String(err.stderr || err.message).trim())
  }
}


function releaseTags(name) {
  const url = 'https://github.com/' + REPOS[name] + '.git'
  try {
    return git(['ls-remote', '--tags', '--refs', url, 'v*'])
  }
  catch (err) {
    throw new Error('cannot list the releases of ' + name + ': ' +
      String(err.stderr || err.message).trim() + ' (' + url + ')')
  }
}


function manifestAtTag(tag, lsRemote) {
  const found = String(lsRemote).split('\n').map((line) => line.trim().split(/\s+/))
    .find((parts) => 'refs/tags/' + tag === parts[1])
  if (null == found) {
    throw new Error('origin has no tag ' + tag)
  }
  try {
    git(['fetch', '--quiet', '--no-tags', 'origin', 'refs/tags/' + tag])
    return JSON.parse(git(['show', found[0] + ':' + MANIFEST]))
  }
  catch (err) {
    throw new Error('cannot read ' + MANIFEST + ' at ' + tag + ': ' +
      String(err.stderr || err.message).trim())
  }
}


function readManifest(ref, lsRemote) {
  if (Fs.existsSync(ref) && Fs.statSync(ref).isFile()) {
    return { label: ref, manifest: JSON.parse(Fs.readFileSync(ref, 'utf8')) }
  }
  return { label: ref, manifest: manifestAtTag(ref, lsRemote) }
}


async function fetchGuide(name, version) {
  const guide = GUIDES[name]
  const url = 'https://raw.githubusercontent.com/' + guide.repo + '/v' + version + '/' + guide.path
  let res
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(FETCH_MS) })
  }
  catch (err) {
    throw new Error('cannot fetch the upgrade guide of ' + name + ' at v' + version + ': ' +
      (err.cause && err.cause.message || err.message) + ' (' + url + ')')
  }
  if (200 !== res.status) {
    throw new Error('the upgrade guide of ' + name + ' at v' + version + ' answered ' +
      res.status + (404 === res.status ? ': is v' + version + ' tagged in ' + guide.repo + '?' : '') +
      ' (' + url + ')')
  }
  return res.text()
}


function printSection(section) {
  const shape = section.silent ? { heading: section.heading, paragraph: section.paragraph, subheadings: [] }
    : outline(section)
  console.log('')
  console.log('  ' + (section.silent ? shape.heading
    : '' === shape.heading ? '(before the first section)' : '## ' + shape.heading) +
    '  [' + section.status + ']')
  if ('' !== shape.paragraph) {
    console.log(shape.paragraph.split('\n').map((line) => '    ' + line).join('\n'))
  }
  for (const subheading of shape.subheadings) {
    console.log('    ### ' + subheading)
  }
}


function parseArgs(argv) {
  const args = { gate: false, ack: '', from: null, to: null }
  for (const arg of argv) {
    const [key, ...rest] = arg.split('=')
    const value = rest.join('=')
    if ('--gate' === arg) {
      args.gate = true
    }
    else if ('--ack' === key) {
      args.ack = value.trim().toLowerCase()
    }
    else if ('--from' === key && '' !== value) {
      args.from = value
    }
    else if ('--to' === key && '' !== value) {
      args.to = value
    }
    else {
      throw new Error('unknown argument ' + arg +
        '; the arguments are --gate, --ack=<token>, --from=<ref> and --to=<ref>')
    }
  }
  return args
}


async function main(argv) {
  const args = parseArgs(argv)
  const lsRemote = null == args.from || (null != args.to && !Fs.existsSync(args.to))
    ? remoteTags() : ''

  let old
  if (null == args.from) {
    const latest = latestReleaseTag(lsRemote)
    if (null == latest) {
      throw new Error('origin has no release tag to read the old pins from')
    }
    old = readManifest(latest.tag, lsRemote)
  }
  else {
    old = readManifest(args.from, lsRemote)
  }
  const next = null == args.to
    ? { label: 'the working tree', manifest: JSON.parse(Fs.readFileSync(Path.join(ROOT, MANIFEST), 'utf8')) }
    : readManifest(args.to, lsRemote)

  console.log('upgrade-notes: pins at ' + old.label + ' against ' + next.label)
  const moved = movedPins(old.manifest, next.manifest)
  if (0 === moved.length) {
    console.log('upgrade-notes: no toolchain pin moved since ' + old.label + '; nothing to read')
    return 0
  }

  const listed = []
  for (const pin of moved) {
    const move = pin.name + ' ' + (pin.from || '(unpinned)') + ' -> ' + pin.to
    if (null == GUIDES[pin.name]) {
      const unguided = null == pin.from ? []
        : unguidedReleases(pin.name, releaseTags(pin.name), pinVersion(pin.from), pinVersion(pin.to))
      console.log('upgrade-notes: ' + move + ': ' + pin.name + ' publishes no upgrade guide; ' +
        unguided.length + ' release(s) crossed')
      unguided.forEach(printSection)
      if (0 < unguided.length) {
        console.log('')
      }
      listed.push(...unguided)
      continue
    }
    const to = pinVersion(pin.to)
    console.log('upgrade-notes: ' + move + ': fetching the upgrade guide at v' + to +
      (null == pin.from ? '' : ' and v' + pinVersion(pin.from)))
    const newText = await fetchGuide(pin.name, to)
    const oldText = null == pin.from ? '' : await fetchGuide(pin.name, pinVersion(pin.from))
    const sections = changedSections(oldText, newText)
    const guide = GUIDES[pin.name]
    console.log('upgrade-notes: ' + move + ': ' + sections.length +
      ' section(s) new or changed in https://github.com/' + guide.repo + '/blob/v' + to + '/' + guide.path)
    sections.forEach(printSection)
    const silent = []
    if (null != pin.from) {
      const from = pinVersion(pin.from)
      const crossed = crossedReleases(releaseTags(pin.name), from, to)
      const unnamed = silentReleases(newText, crossed)
      for (const version of unnamed) {
        const at = crossed.indexOf(version)
        silent.push(silentSection(pin.name, guide.repo, version, 0 === at ? from : crossed[at - 1]))
      }
      if (0 < silent.length) {
        console.log('')
        console.log('upgrade-notes: ' + move + ': ' + silent.length + ' of the ' + crossed.length +
          ' release(s) crossed have no section in that guide')
        silent.forEach(printSection)
      }
    }
    if (0 < sections.length + silent.length) {
      console.log('')
    }
    listed.push(...sections, ...silent)
  }

  if (0 === listed.length) {
    console.log('upgrade-notes: no upgrade guide changed between the pins, and each release ' +
      'crossed has its section; nothing to read')
    return 0
  }

  const token = ackToken(listed)
  if (!args.gate) {
    console.log('upgrade-notes: read these before releasing; make publish asks for ACK=' + token)
    return 0
  }
  if (token === args.ack) {
    console.log('upgrade-notes: ACK=' + token + ' acknowledges the ' + listed.length + ' entries above')
    return 0
  }
  console.log('upgrade-notes: ' + ('' === args.ack ? 'no ACK given'
    : 'ACK=' + args.ack + ' is not the token of this listing (wrong, or from an older one)') +
    '. Read these, then rerun make publish with ACK=' + token)
  return 1
}


module.exports = {
  GUIDES,
  REPOS,
  TOOLCHAIN,
  ackToken,
  changedSections,
  crossedReleases,
  latestReleaseTag,
  movedPins,
  outline,
  pinVersion,
  silentReleases,
  splitSections,
  unguidedReleases,
}


if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      console.error('upgrade-notes: ' + err.message + '; stopping')
      process.exit(2)
    })
}

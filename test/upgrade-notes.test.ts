/* Copyright (c) 2026 Richard Rodger, MIT License */


import { describe, test } from 'node:test'
import { deepEqual, equal, match, notEqual, ok, throws } from 'node:assert'


const Notes = require('../build/upgrade-notes.js')


const OLD = [
  '# Upgrade the generator',
  '',
  'Intro.',
  '',
  '## Prerequisites',
  '',
  'Node.',
  '',
  '## Upgrade to 1.4.0',
  '',
  '1.4.0 renames a flag.',
  '',
  '### Rename the flag',
  '',
  '```bash',
  '## not a heading',
  'run --flag',
  '```',
  '',
  '## Related',
  '',
  'Links.',
].join('\n')


const headings = (sections: any[]) => sections.map((s: any) => s.heading)


describe('upgrade-notes', () => {

  test('a guide splits at second-level headings outside code', () => {
    const sections = Notes.splitSections(OLD)
    deepEqual(headings(sections), ['', 'Prerequisites', 'Upgrade to 1.4.0', 'Related'])
    match(sections[2].text, /## not a heading/)
    match(sections[2].text, /### Rename the flag/)
    deepEqual(Notes.splitSections(OLD.replace(/\n/g, '\r\n')), sections)
  })

  test('an unchanged guide lists nothing, however its sections are ordered', () => {
    deepEqual(Notes.changedSections(OLD, OLD), [])
    const [top, a, b, c] = Notes.splitSections(OLD).map((s: any) => s.text)
    deepEqual(Notes.changedSections(OLD, [top, c, a, b].join('\n\n') + '\n\n'), [])
  })

  test('a section new between the tags is listed, whatever version its heading names', () => {
    const added = OLD.replace('## Related',
      '## Upgrade to 1.2.0\n\n1.2.0 refuses a client without its key.\n\n' +
      '### Pass the key\n\nText.\n\n## Related')
    const listed = Notes.changedSections(OLD, added)
    deepEqual(listed.map((s: any) => [s.heading, s.status]), [['Upgrade to 1.2.0', 'new']])
  })

  test('a changed section is listed as changed, and a removed one is not listed', () => {
    const grown = OLD.replace('1.4.0 renames a flag.',
      '1.4.0 renames a flag.\n\n### Pass the key\n\nNew text.')
    deepEqual(Notes.changedSections(OLD, grown).map((s: any) => [s.heading, s.status]),
      [['Upgrade to 1.4.0', 'changed']])
    const shrunk = OLD.replace(/## Prerequisites\n\nNode.\n\n/, '')
    deepEqual(Notes.changedSections(OLD, shrunk), [])
    const renamed = OLD.replace('## Related', '## See also')
    deepEqual(Notes.changedSections(OLD, renamed).map((s: any) => [s.heading, s.status]),
      [['See also', 'new']])
  })

  test('the outline is the subheadings and the first paragraph, code left out', () => {
    const section = Notes.splitSections(OLD)[2]
    deepEqual(Notes.outline(section), {
      heading: 'Upgrade to 1.4.0',
      subheadings: ['Rename the flag'],
      paragraph: '1.4.0 renames a flag.',
    })
    deepEqual(Notes.outline(Notes.splitSections(OLD)[0]).paragraph, 'Intro.')
  })

  test('the token covers the text and order of the sections listed', () => {
    const [a, b] = Notes.splitSections(OLD).slice(1, 3)
    const token = Notes.ackToken([a, b])
    match(token, /^[0-9a-f]{8}$/)
    equal(Notes.ackToken([a, b]), token)
    notEqual(Notes.ackToken([b, a]), token)
    notEqual(Notes.ackToken([a, { heading: b.heading, text: b.text + '.' }]), token)
    notEqual(Notes.ackToken([a]), token)
  })

  test('a pin reads as the version it names', () => {
    equal(Notes.pinVersion('~4.61.0'), '4.61.0')
    equal(Notes.pinVersion('^1.2.3-beta.1'), '1.2.3-beta.1')
    equal(Notes.pinVersion('4.61.0'), '4.61.0')
    throws(() => Notes.pinVersion('>=0.5'), /cannot read a version/)
  })

  test('the latest release tag is the highest release, by version', () => {
    const remote = [
      'a1\trefs/tags/v0.9.9',
      'a2\trefs/tags/v0.10.0',
      'a3\trefs/tags/v0.10.1-beta.1',
      'a4\trefs/tags/sdk-checkpoint',
      'a5\trefs/tags/v0.2.0',
    ].join('\n')
    deepEqual(Notes.latestReleaseTag(remote), { sha: 'a2', tag: 'v0.10.0' })
    equal(Notes.latestReleaseTag(''), null)
  })

  test('the releases a pin crosses are those above the old version, up to the new one', () => {
    const tags = [
      'aaa\trefs/tags/v1.3.9', 'bbb\trefs/tags/v1.4.0', 'ccc\trefs/tags/v1.10.0',
      'ddd\trefs/tags/v1.5.0', 'eee\trefs/tags/v1.5.1-rc.1', 'fff\trefs/tags/v1.5.1',
      'ggg\trefs/tags/v1.11.0', 'hhh\trefs/tags/checkpoint-7', 'iii\trefs/heads/v1.6.0', '',
    ].join('\n')
    deepEqual(Notes.crossedReleases(tags, '1.4.0', '1.10.0'), ['1.5.0', '1.5.1', '1.10.0'])
    deepEqual(Notes.crossedReleases(tags, '1.10.0', '1.10.0'), [])
    deepEqual(Notes.crossedReleases('', '1.4.0', '1.10.0'), [])
  })

  test('a release no section is headed for is silent', () => {
    const guide = OLD.replace('## Related',
      '## Upgrade to 1.6.0 and 1.6.1\n\nText.\n\n## Related')
    deepEqual(Notes.silentReleases(guide, ['1.4.0', '1.5.0', '1.6.0', '1.6.1', '1.6.10']),
      ['1.5.0', '1.6.10'])
    deepEqual(Notes.silentReleases(OLD.replace('## Upgrade to 1.4.0', '## Upgrade to 11.4.0'), ['1.4.0']),
      ['1.4.0'])
    deepEqual(Notes.silentReleases(OLD.replace('## Upgrade to 1.4.0', '## Upgrade to 1.4.01'), ['1.4.0']),
      ['1.4.0'])
    deepEqual(Notes.silentReleases(OLD.replace('## not a heading', '## Upgrade to 1.5.0'), ['1.5.0']),
      ['1.5.0'])
    deepEqual(Notes.silentReleases(OLD.replace('## Upgrade to 1.4.0', '## Upgrade to 1.4.0.'), ['1.4.0']), [])
    deepEqual(Notes.silentReleases(OLD.replace('## Upgrade to 1.4.0', '## Upgrade to 1.4.0-rc.1'), ['1.4.0']),
      ['1.4.0'])
    deepEqual(Notes.silentReleases(OLD, []), [])
  })

  test('a pin of a package with no guide lists each release it crosses', () => {
    const tags = [
      'aaa\trefs/tags/v2.0.0', 'bbb\trefs/tags/v2.1.0', 'ccc\trefs/tags/v2.2.0',
      'ddd\trefs/tags/v2.3.0', '',
    ].join('\n')
    const entries = Notes.unguidedReleases('@voxgig/apidef', tags, '2.0.0', '2.2.0')
    deepEqual(headings(entries), ['@voxgig/apidef 2.1.0', '@voxgig/apidef 2.2.0'])
    ok(entries[0].paragraph.endsWith('/voxgig/apidef/compare/v2.0.0...v2.1.0'))
    ok(entries[1].paragraph.endsWith('/voxgig/apidef/compare/v2.1.0...v2.2.0'))
    notEqual(Notes.ackToken(entries), Notes.ackToken(entries.slice(0, 1)))

    deepEqual(Notes.unguidedReleases('@voxgig/apidef', tags, '2.2.0', '2.1.0'), [])
    throws(() => Notes.unguidedReleases('@voxgig/apidef', tags, '2.2.0', '2.4.0'),
      /no release tag v2\.4\.0 in voxgig\/apidef/)
  })

  test('each toolchain package names where its releases are tagged', () => {
    deepEqual(Notes.TOOLCHAIN.filter((name: string) => 'string' !== typeof Notes.REPOS[name]), [])
    deepEqual(Object.keys(Notes.GUIDES).filter((name: string) =>
      Notes.GUIDES[name].repo !== Notes.REPOS[name]), [])
  })

  test('only a moved toolchain pin is read', () => {
    const before = { devDependencies: {
      '@voxgig/sdkgen': '~4.60.0', '@voxgig/apidef': '~8.38.1', typescript: '>=6.0',
    } }
    const after = { devDependencies: {
      '@voxgig/sdkgen': '~4.61.0', '@voxgig/apidef': '~8.38.1', typescript: '>=7.0',
      '@voxgig/docgen': '~0.30.11',
    } }
    deepEqual(Notes.movedPins(before, after), [
      { name: '@voxgig/sdkgen', from: '~4.60.0', to: '~4.61.0' },
      { name: '@voxgig/docgen', from: undefined, to: '~0.30.11' },
    ])
    deepEqual(Notes.movedPins(after, after), [])
    ok(Object.keys(Notes.GUIDES).every((name: string) => Notes.TOOLCHAIN.includes(name)))
  })
})

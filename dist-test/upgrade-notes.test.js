"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const node_assert_1 = require("node:assert");
const Notes = require('../build/upgrade-notes.js');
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
].join('\n');
const headings = (sections) => sections.map((s) => s.heading);
(0, node_test_1.describe)('upgrade-notes', () => {
    (0, node_test_1.test)('a guide splits at second-level headings outside code', () => {
        const sections = Notes.splitSections(OLD);
        (0, node_assert_1.deepEqual)(headings(sections), ['', 'Prerequisites', 'Upgrade to 1.4.0', 'Related']);
        (0, node_assert_1.match)(sections[2].text, /## not a heading/);
        (0, node_assert_1.match)(sections[2].text, /### Rename the flag/);
        (0, node_assert_1.deepEqual)(Notes.splitSections(OLD.replace(/\n/g, '\r\n')), sections);
    });
    (0, node_test_1.test)('an unchanged guide lists nothing, however its sections are ordered', () => {
        (0, node_assert_1.deepEqual)(Notes.changedSections(OLD, OLD), []);
        const [top, a, b, c] = Notes.splitSections(OLD).map((s) => s.text);
        (0, node_assert_1.deepEqual)(Notes.changedSections(OLD, [top, c, a, b].join('\n\n') + '\n\n'), []);
    });
    (0, node_test_1.test)('a section new between the tags is listed, whatever version its heading names', () => {
        const added = OLD.replace('## Related', '## Upgrade to 1.2.0\n\n1.2.0 refuses a client without its key.\n\n' +
            '### Pass the key\n\nText.\n\n## Related');
        const listed = Notes.changedSections(OLD, added);
        (0, node_assert_1.deepEqual)(listed.map((s) => [s.heading, s.status]), [['Upgrade to 1.2.0', 'new']]);
    });
    (0, node_test_1.test)('a changed section is listed as changed, and a removed one is not listed', () => {
        const grown = OLD.replace('1.4.0 renames a flag.', '1.4.0 renames a flag.\n\n### Pass the key\n\nNew text.');
        (0, node_assert_1.deepEqual)(Notes.changedSections(OLD, grown).map((s) => [s.heading, s.status]), [['Upgrade to 1.4.0', 'changed']]);
        const shrunk = OLD.replace(/## Prerequisites\n\nNode.\n\n/, '');
        (0, node_assert_1.deepEqual)(Notes.changedSections(OLD, shrunk), []);
        const renamed = OLD.replace('## Related', '## See also');
        (0, node_assert_1.deepEqual)(Notes.changedSections(OLD, renamed).map((s) => [s.heading, s.status]), [['See also', 'new']]);
    });
    (0, node_test_1.test)('the outline is the subheadings and the first paragraph, code left out', () => {
        const section = Notes.splitSections(OLD)[2];
        (0, node_assert_1.deepEqual)(Notes.outline(section), {
            heading: 'Upgrade to 1.4.0',
            subheadings: ['Rename the flag'],
            paragraph: '1.4.0 renames a flag.',
        });
        (0, node_assert_1.deepEqual)(Notes.outline(Notes.splitSections(OLD)[0]).paragraph, 'Intro.');
    });
    (0, node_test_1.test)('the token covers the text and order of the sections listed', () => {
        const [a, b] = Notes.splitSections(OLD).slice(1, 3);
        const token = Notes.ackToken([a, b]);
        (0, node_assert_1.match)(token, /^[0-9a-f]{8}$/);
        (0, node_assert_1.equal)(Notes.ackToken([a, b]), token);
        (0, node_assert_1.notEqual)(Notes.ackToken([b, a]), token);
        (0, node_assert_1.notEqual)(Notes.ackToken([a, { heading: b.heading, text: b.text + '.' }]), token);
        (0, node_assert_1.notEqual)(Notes.ackToken([a]), token);
    });
    (0, node_test_1.test)('a pin reads as the version it names', () => {
        (0, node_assert_1.equal)(Notes.pinVersion('~4.61.0'), '4.61.0');
        (0, node_assert_1.equal)(Notes.pinVersion('^1.2.3-beta.1'), '1.2.3-beta.1');
        (0, node_assert_1.equal)(Notes.pinVersion('4.61.0'), '4.61.0');
        (0, node_assert_1.throws)(() => Notes.pinVersion('>=0.5'), /cannot read a version/);
    });
    (0, node_test_1.test)('the latest release tag is the highest release, by version', () => {
        const remote = [
            'a1\trefs/tags/v0.9.9',
            'a2\trefs/tags/v0.10.0',
            'a3\trefs/tags/v0.10.1-beta.1',
            'a4\trefs/tags/sdk-checkpoint',
            'a5\trefs/tags/v0.2.0',
        ].join('\n');
        (0, node_assert_1.deepEqual)(Notes.latestReleaseTag(remote), { sha: 'a2', tag: 'v0.10.0' });
        (0, node_assert_1.equal)(Notes.latestReleaseTag(''), null);
    });
    (0, node_test_1.test)('the releases a pin crosses are those above the old version, up to the new one', () => {
        const tags = [
            'aaa\trefs/tags/v1.3.9', 'bbb\trefs/tags/v1.4.0', 'ccc\trefs/tags/v1.10.0',
            'ddd\trefs/tags/v1.5.0', 'eee\trefs/tags/v1.5.1-rc.1', 'fff\trefs/tags/v1.5.1',
            'ggg\trefs/tags/v1.11.0', 'hhh\trefs/tags/checkpoint-7', 'iii\trefs/heads/v1.6.0', '',
        ].join('\n');
        (0, node_assert_1.deepEqual)(Notes.crossedReleases(tags, '1.4.0', '1.10.0'), ['1.5.0', '1.5.1', '1.10.0']);
        (0, node_assert_1.deepEqual)(Notes.crossedReleases(tags, '1.10.0', '1.10.0'), []);
        (0, node_assert_1.deepEqual)(Notes.crossedReleases('', '1.4.0', '1.10.0'), []);
    });
    (0, node_test_1.test)('a release no section is headed for is silent', () => {
        const guide = OLD.replace('## Related', '## Upgrade to 1.6.0 and 1.6.1\n\nText.\n\n## Related');
        (0, node_assert_1.deepEqual)(Notes.silentReleases(guide, ['1.4.0', '1.5.0', '1.6.0', '1.6.1', '1.6.10']), ['1.5.0', '1.6.10']);
        (0, node_assert_1.deepEqual)(Notes.silentReleases(OLD.replace('## Upgrade to 1.4.0', '## Upgrade to 11.4.0'), ['1.4.0']), ['1.4.0']);
        (0, node_assert_1.deepEqual)(Notes.silentReleases(OLD.replace('## Upgrade to 1.4.0', '## Upgrade to 1.4.01'), ['1.4.0']), ['1.4.0']);
        (0, node_assert_1.deepEqual)(Notes.silentReleases(OLD.replace('## not a heading', '## Upgrade to 1.5.0'), ['1.5.0']), ['1.5.0']);
        (0, node_assert_1.deepEqual)(Notes.silentReleases(OLD.replace('## Upgrade to 1.4.0', '## Upgrade to 1.4.0.'), ['1.4.0']), []);
        (0, node_assert_1.deepEqual)(Notes.silentReleases(OLD.replace('## Upgrade to 1.4.0', '## Upgrade to 1.4.0-rc.1'), ['1.4.0']), ['1.4.0']);
        (0, node_assert_1.deepEqual)(Notes.silentReleases(OLD, []), []);
    });
    (0, node_test_1.test)('a pin of a package with no guide lists each release it crosses', () => {
        const tags = [
            'aaa\trefs/tags/v2.0.0', 'bbb\trefs/tags/v2.1.0', 'ccc\trefs/tags/v2.2.0',
            'ddd\trefs/tags/v2.3.0', '',
        ].join('\n');
        const entries = Notes.unguidedReleases('@voxgig/apidef', tags, '2.0.0', '2.2.0');
        (0, node_assert_1.deepEqual)(headings(entries), ['@voxgig/apidef 2.1.0', '@voxgig/apidef 2.2.0']);
        (0, node_assert_1.ok)(entries[0].paragraph.endsWith('/voxgig/apidef/compare/v2.0.0...v2.1.0'));
        (0, node_assert_1.ok)(entries[1].paragraph.endsWith('/voxgig/apidef/compare/v2.1.0...v2.2.0'));
        (0, node_assert_1.notEqual)(Notes.ackToken(entries), Notes.ackToken(entries.slice(0, 1)));
        (0, node_assert_1.deepEqual)(Notes.unguidedReleases('@voxgig/apidef', tags, '2.2.0', '2.1.0'), []);
        (0, node_assert_1.throws)(() => Notes.unguidedReleases('@voxgig/apidef', tags, '2.2.0', '2.4.0'), /no release tag v2\.4\.0 in voxgig\/apidef/);
    });
    (0, node_test_1.test)('each toolchain package names where its releases are tagged', () => {
        (0, node_assert_1.deepEqual)(Notes.TOOLCHAIN.filter((name) => 'string' !== typeof Notes.REPOS[name]), []);
        (0, node_assert_1.deepEqual)(Object.keys(Notes.GUIDES).filter((name) => Notes.GUIDES[name].repo !== Notes.REPOS[name]), []);
    });
    (0, node_test_1.test)('only a moved toolchain pin is read', () => {
        const before = { devDependencies: {
                '@voxgig/sdkgen': '~4.60.0', '@voxgig/apidef': '~8.38.1', typescript: '>=6.0',
            } };
        const after = { devDependencies: {
                '@voxgig/sdkgen': '~4.61.0', '@voxgig/apidef': '~8.38.1', typescript: '>=7.0',
                '@voxgig/docgen': '~0.30.11',
            } };
        (0, node_assert_1.deepEqual)(Notes.movedPins(before, after), [
            { name: '@voxgig/sdkgen', from: '~4.60.0', to: '~4.61.0' },
            { name: '@voxgig/docgen', from: undefined, to: '~0.30.11' },
        ]);
        (0, node_assert_1.deepEqual)(Notes.movedPins(after, after), []);
        (0, node_assert_1.ok)(Object.keys(Notes.GUIDES).every((name) => Notes.TOOLCHAIN.includes(name)));
    });
});
//# sourceMappingURL=upgrade-notes.test.js.map
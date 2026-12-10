"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const node_assert_1 = require("node:assert");
const Toolchain = require('../build/toolchain.js');
// Stands in for the registry: `admits` answers from a table of the
// versions each range admits, exactly as `npm view <name>@<range>` would.
function registry(pkgs, admits, fail) {
    const guard = (kind, args) => fail && fail(kind, args);
    return {
        latest: (name) => (guard('latest', [name]), pkgs[name].latest),
        versions: (name) => (guard('versions', [name]), pkgs[name].versions),
        admits: (name, range) => {
            guard('admits', [name, range]);
            const tilde = /^~(\d+\.\d+)\.(\d+)$/.exec(range);
            if (tilde) {
                return pkgs[name].versions.filter((v) => v.startsWith(tilde[1] + '.') && Number(v.split('.')[2]) >= Number(tilde[2]));
            }
            const key = name + '@' + range;
            if (!(key in admits))
                throw new Error('no table row for ' + key);
            return admits[key];
        },
        peers: (name, version) => {
            guard('peers', [name, version]);
            const meta = {};
            for (const p of (pkgs[name].optional || {})[version] || [])
                meta[p] = { optional: true };
            return {
                peerDependencies: (pkgs[name].peers || {})[version] || {},
                peerDependenciesMeta: meta,
            };
        },
    };
}
function manifest(pins) {
    return JSON.stringify({ devDependencies: pins }, null, 2) + '\n';
}
function runWith(args, text, reg, names) {
    const lines = [];
    let written = null;
    const code = Toolchain.run(args, {
        registry: reg,
        names,
        read: () => text,
        write: (t) => { written = t; },
        log: (l) => lines.push(l),
    });
    return { code, lines, written: written, out: lines.join('\n') };
}
const A = '@voxgig/apidef';
const M = '@voxgig/model';
const S = '@voxgig/sdkgen';
const D = '@voxgig/docgen';
// The registry as it stood when apidef 9.0.0 was published.
function today() {
    return {
        pkgs: {
            [A]: {
                latest: '9.0.0',
                versions: ['8.24.0', '8.25.0', '8.39.0', '8.40.0', '9.0.0'],
                peers: {
                    '9.0.0': { aontu: '>=0.76.0', graphql: '>=16' },
                    '8.40.0': { aontu: '>=0.76.0', graphql: '>=16' },
                },
                optional: { '9.0.0': ['graphql'], '8.40.0': ['graphql'] },
            },
            [M]: {
                latest: '12.0.3',
                versions: ['12.0.0', '12.0.3'],
                peers: { '12.0.3': { pino: '>=10' } },
            },
            [S]: {
                latest: '4.66.1',
                versions: ['4.25.0', '4.66.0', '4.66.1'],
                peers: {
                    '4.66.1': { aontu: '>=0.76.3', [A]: '>=8.25.0 <9.0.0', [D]: '>=0.27.0' },
                },
                optional: { '4.66.1': [D] },
            },
            [D]: {
                latest: '0.30.11',
                versions: ['0.27.0', '0.30.10', '0.30.11'],
                peers: { '0.30.11': { aontu: '>=0.75.0', [S]: '>=4.25.0' } },
            },
        },
        admits: {
            [A + '@>=8.25.0 <9.0.0']: ['8.25.0', '8.39.0', '8.40.0'],
            [D + '@>=0.27.0']: ['0.27.0', '0.30.10', '0.30.11'],
            [S + '@>=4.25.0']: ['4.25.0', '4.66.0', '4.66.1'],
        },
    };
}
const PINNED = { [A]: '~8.40.0', [M]: '~12.0.3', [S]: '~4.66.1', [D]: '~0.30.11' };
(0, node_test_1.describe)('toolchain', () => {
    (0, node_test_1.test)('a set whose latest versions accept each other moves to them', () => {
        const { pkgs, admits } = today();
        pkgs[S].peers['4.66.1'][A] = '>=8.25.0';
        admits[A + '@>=8.25.0'] = ['8.25.0', '8.39.0', '8.40.0', '9.0.0'];
        const r = runWith([], manifest(PINNED), registry(pkgs, admits));
        (0, node_assert_1.equal)(r.code, Toolchain.EXIT.ok);
        (0, node_assert_1.deepEqual)(JSON.parse(r.written).devDependencies, { ...PINNED, [A]: '~9.0.0' });
        (0, node_assert_1.match)(r.out, /@voxgig\/apidef ~8\.40\.0 -> ~9\.0\.0/);
        (0, node_assert_1.ok)(!/held/.test(r.out));
    });
    (0, node_test_1.test)('today: apidef 9.0.0 is held at ~8.40.0 by sdkgen, and the pins stay as they are', () => {
        const { pkgs, admits } = today();
        const r = runWith([], manifest(PINNED), registry(pkgs, admits));
        (0, node_assert_1.equal)(r.code, Toolchain.EXIT.ok);
        (0, node_assert_1.equal)(r.written, null);
        (0, node_assert_1.match)(r.out, /^@voxgig\/apidef ~8\.40\.0 held: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/apidef >=8\.25\.0 <9\.0\.0, which excludes the latest 9\.0\.0$/m);
    });
    (0, node_test_1.test)('today, checked: a held pin is reported as held, not as lagging', () => {
        const { pkgs, admits } = today();
        const r = runWith(['--check'], manifest(PINNED), registry(pkgs, admits));
        (0, node_assert_1.equal)(r.code, Toolchain.EXIT.ok);
        (0, node_assert_1.match)(r.out, /the manifest's pins accept each other/);
        (0, node_assert_1.match)(r.out, /apidef ~8\.40\.0 held: .*excludes the latest 9\.0\.0/);
        (0, node_assert_1.ok)(!/lag the registry/.test(r.out));
    });
    (0, node_test_1.test)('a pin behind its held version is written at the held version', () => {
        const { pkgs, admits } = today();
        const r = runWith([], manifest({ ...PINNED, [A]: '~8.39.0' }), registry(pkgs, admits));
        (0, node_assert_1.equal)(r.code, Toolchain.EXIT.ok);
        (0, node_assert_1.equal)(JSON.parse(r.written).devDependencies[A], '~8.40.0');
        (0, node_assert_1.match)(r.out, /held/);
        const c = runWith(['--check'], manifest({ ...PINNED, [A]: '~8.39.0' }), registry(pkgs, admits));
        (0, node_assert_1.equal)(c.code, Toolchain.EXIT.lag);
        (0, node_assert_1.match)(c.out, /@voxgig\/apidef ~8\.39\.0 -> ~8\.40\.0/);
    });
    (0, node_test_1.test)('a pinned set that refuses itself fails the check, naming both packages and the range', () => {
        const { pkgs, admits } = today();
        pkgs[A].peers['9.0.1'] = {};
        pkgs[A].versions.push('9.0.1');
        const r = runWith(['--check'], manifest({ ...PINNED, [A]: '~9.0.0' }), registry(pkgs, admits));
        (0, node_assert_1.equal)(r.code, Toolchain.EXIT.conflict);
        (0, node_assert_1.match)(r.out, /conflict: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/apidef >=8\.25\.0 <9\.0\.0, which excludes the pinned 9\.0\.1/);
    });
    (0, node_test_1.test)('no admissible version writes nothing and fails with the facts', () => {
        const { pkgs, admits } = today();
        pkgs[S].peers['4.66.1'][A] = '>=10.0.0';
        admits[A + '@>=10.0.0'] = [];
        const r = runWith([], manifest(PINNED), registry(pkgs, admits));
        (0, node_assert_1.equal)(r.code, Toolchain.EXIT.conflict);
        (0, node_assert_1.equal)(r.written, null);
        (0, node_assert_1.match)(r.out, /no version of @voxgig\/apidef is accepted by every pin: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/apidef >=10\.0\.0; nothing written/);
        const c = runWith(['--check'], manifest(PINNED), registry(pkgs, admits));
        (0, node_assert_1.equal)(c.code, Toolchain.EXIT.conflict);
        (0, node_assert_1.match)(c.out, /conflict: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/apidef >=10\.0\.0, which excludes the pinned 8\.40\.0/);
    });
    // Each of docgen and sdkgen refuses the other's latest line: both are held
    // in the same round, then the older pair is checked again.
    function bothWays() {
        const { pkgs, admits } = today();
        pkgs[S].peers['4.66.1'][D] = '>=0.27.0 <0.30.0';
        pkgs[S].peers['4.25.0'] = { [A]: '>=8.25.0 <9.0.0', [D]: '>=0.27.0' };
        pkgs[D].peers['0.30.11'][S] = '>=4.25.0 <4.66.0';
        pkgs[D].peers['0.27.0'] = { [S]: '>=4.25.0' };
        admits[D + '@>=0.27.0 <0.30.0'] = ['0.27.0'];
        admits[S + '@>=4.25.0 <4.66.0'] = ['4.25.0'];
        return registry(pkgs, admits);
    }
    (0, node_test_1.test)('ranges both ways settle the same, whatever order the packages are listed in', () => {
        const orders = [
            [A, M, S, D],
            [D, S, M, A],
            [S, A, D, M],
        ];
        const results = orders.map((names) => JSON.parse(runWith([], manifest(PINNED), bothWays(), names).written).devDependencies);
        (0, node_assert_1.deepEqual)(results[0], { ...PINNED, [S]: '~4.25.0', [D]: '~0.27.0' });
        (0, node_assert_1.deepEqual)(results[1], results[0]);
        (0, node_assert_1.deepEqual)(results[2], results[0]);
        const r = runWith([], manifest(PINNED), bothWays());
        (0, node_assert_1.match)(r.out, /@voxgig\/sdkgen ~4\.25\.0 held: @voxgig\/docgen 0\.30\.11 accepts @voxgig\/sdkgen >=4\.25\.0 <4\.66\.0/);
        (0, node_assert_1.match)(r.out, /@voxgig\/docgen ~0\.27\.0 held: @voxgig\/sdkgen 4\.66\.1 accepts @voxgig\/docgen >=0\.27\.0 <0\.30\.0 \(optional peer\)/);
    });
    (0, node_test_1.test)('an optional peer that is not pinned is not looked up', () => {
        const { pkgs, admits } = today();
        const asked = [];
        const r = runWith(['--check'], manifest(PINNED), registry(pkgs, admits, (kind, args) => asked.push(kind + ' ' + args.join(' '))));
        (0, node_assert_1.equal)(r.code, Toolchain.EXIT.ok);
        (0, node_assert_1.ok)(!asked.some((a) => /graphql|aontu|pino/.test(a)), asked.join('\n'));
    });
    (0, node_test_1.test)('an optional peer that is pinned is still held to its range', () => {
        const { pkgs, admits } = today();
        pkgs[S].peers['4.66.1'][D] = '>=0.27.0 <0.30.11';
        admits[D + '@>=0.27.0 <0.30.11'] = ['0.27.0', '0.30.10'];
        const r = runWith(['--check'], manifest(PINNED), registry(pkgs, admits));
        (0, node_assert_1.equal)(r.code, Toolchain.EXIT.conflict);
        (0, node_assert_1.match)(r.out, /accepts @voxgig\/docgen >=0\.27\.0 <0\.30\.11 \(optional peer\), which excludes the pinned 0\.30\.11/);
    });
    (0, node_test_1.test)('a lookup that fails or times out stops the run before anything is written', () => {
        const { pkgs, admits } = today();
        for (const why of ['E404', 'no answer within 20s']) {
            let written = false;
            (0, node_assert_1.throws)(() => Toolchain.run([], {
                registry: registry(pkgs, admits, (kind, args) => {
                    if ('peers' === kind && S === args[0])
                        throw new Error('npm view ' + S + ': ' + why);
                }),
                read: () => manifest(PINNED),
                write: () => { written = true; },
                log: () => { },
            }), new RegExp(why));
            (0, node_assert_1.equal)(written, false);
        }
    });
    (0, node_test_1.test)('every lookup prints one status line with a count and a percentage', () => {
        const { pkgs, admits } = today();
        const r = runWith(['--check'], manifest(PINNED), registry(pkgs, admits));
        const status = r.lines.filter((l) => l.startsWith('toolchain: lookup '));
        (0, node_assert_1.ok)(status.length > 0);
        status.forEach((l, i) => (0, node_assert_1.match)(l, new RegExp('^toolchain: lookup ' + (i + 1) + ' of about \\d+ \\(\\d+%\\) ')));
    });
    (0, node_test_1.test)('only the head of a minor line is a candidate, since a tilde pin installs it', () => {
        (0, node_assert_1.deepEqual)(Toolchain.lineHeads(['1.0.0', '1.0.2', '1.0.1', '1.1.0', '2.0.0-rc.1', '0.9.9']), ['0.9.9', '1.0.2', '1.1.0']);
    });
    (0, node_test_1.test)('a range reaches npm whole where a shell launches it', () => {
        const range = '@voxgig/apidef@>=8.25.0 <9.0.0';
        (0, node_assert_1.equal)(Toolchain.shellArg(range, true), '"' + range + '"');
        (0, node_assert_1.equal)(Toolchain.shellArg(range, false), range);
    });
});
//# sourceMappingURL=toolchain.test.js.map
"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = require("node:assert");
const create_sdkgen_1 = require("../dist/create-sdkgen");
const scaffold_record_1 = require("../dist/scaffold-record");
const TMP_ROOT = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), 'csdk-finish-'));
(0, node_test_1.after)(() => node_fs_1.default.rmSync(TMP_ROOT, { recursive: true, force: true }));
const DEF = 'openapi: 3.0.0\ninfo:\n  title: Pet Store\n  version: 1.0.0\npaths: {}\n';
const INDEX = 'model/target/target-index.aontu';
function work(def = DEF) {
    const dir = node_fs_1.default.mkdtempSync(node_path_1.default.join(TMP_ROOT, 'p-'));
    const file = node_path_1.default.join(dir, 'petstore.yml');
    node_fs_1.default.writeFileSync(file, def);
    const out = node_path_1.default.join(dir, 'out');
    return { dir, def: file, out, sdk: node_path_1.default.join(out, '.sdk') };
}
// Stands in for npm: install makes node_modules, an add writes what a real
// one registers, and a step named in `fail` writes part of it, then fails.
function fakeNpm(fail = [], from = '@voxgig/sdkgen') {
    const ran = [];
    const npm = async (args, cwd) => {
        const label = args.join(' ');
        ran.push(label);
        if ('install' === args[0]) {
            if (fail.includes('install')) {
                throw new Error('npm install exited with code 1');
            }
            node_fs_1.default.mkdirSync(node_path_1.default.join(cwd, 'node_modules', 'x'), { recursive: true });
            return null;
        }
        const kind = 'add-target' === args[1] ? 'target' : 'feature';
        const name = args[2];
        node_fs_1.default.mkdirSync(node_path_1.default.join(cwd, 'model', kind), { recursive: true });
        node_fs_1.default.writeFileSync(node_path_1.default.join(cwd, 'model', kind, name + '.aontu'), 'main: kit: ' + kind + ': ' + name + ': {\n' +
            "  base: 'node_modules/" + from + "/project/.sdk'\n  package: '" + from + "'\n}\n");
        node_fs_1.default.appendFileSync(node_path_1.default.join(cwd, 'model', kind, kind + '-index.aontu'), '@"./' + name + '.aontu"\n');
        if (fail.includes(name)) {
            node_fs_1.default.mkdirSync(node_path_1.default.join(cwd, 'tm', name), { recursive: true });
            node_fs_1.default.writeFileSync(node_path_1.default.join(cwd, 'tm', name, 'half.txt'), 'half');
            throw new Error('npm ' + label + ' exited with code 1');
        }
        return null;
    };
    return { ran, npm };
}
async function scaffold(w, npm, over = {}, opts = {}) {
    await (0, create_sdkgen_1.CreateSdkGen)({ debug: 'warn', npm, ...opts }).generate({
        root: 'CreateRoot', name: 'petstore', def: w.def, project: 'standard',
        folder: w.out, install: true, target: ['ts', 'php', 'go'], feature: ['test'], ...over,
    });
}
(0, node_test_1.describe)('scaffold-prerequisites', () => {
    const base = { folder: node_path_1.default.join(TMP_ROOT, 'none'), install: true, node: '24.1.0', floor: 24 };
    // The toolchain runs on releases older than the floor it declares, so the
    // scaffold says so and goes on.
    (0, node_test_1.test)('a Node older than the toolchain declares is warned about, not refused', () => {
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.prerequisites)({ ...base, node: '22.11.0' }), []);
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.advice)({ ...base, node: '22.11.0' }), ['The project toolchain declares Node 24 or later, and this is Node 22.11.0: ' +
                'the install or an add may fail.']);
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.advice)({ ...base, node: '22.11.0', install: false, target: ['ts'] }).length, 1);
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.advice)({ ...base, node: '22.11.0', install: false }), []);
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.advice)({ ...base, node: '22.11.0', dryrun: true }), []);
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.advice)({ ...base, node: '24.0.0' }), []);
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.advice)({ ...base, node: '25.1.0' }), []);
        (0, node_assert_1.equal)((0, create_sdkgen_1.floorOf)('>=24'), 24);
        (0, node_assert_1.equal)((0, create_sdkgen_1.floorOf)(undefined), undefined);
    });
    (0, node_test_1.test)('npm that cannot run is refused', () => {
        (0, node_assert_1.match)((0, create_sdkgen_1.prerequisites)({ ...base, npm: () => false })[0], /npm cannot be run/);
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.prerequisites)({ ...base, npm: () => true }), []);
    });
    (0, node_test_1.test)('an add with --no-install needs the toolchain already installed', () => {
        (0, node_assert_1.match)((0, create_sdkgen_1.prerequisites)({ ...base, install: false, target: ['ts'] })[0], /--target needs the project toolchain/);
    });
    (0, node_test_1.test)('a definition the CLI can tell is not one is refused', () => {
        const w = work();
        const file = (name, text) => {
            const path = node_path_1.default.join(w.dir, name);
            node_fs_1.default.writeFileSync(path, text);
            return path;
        };
        (0, node_assert_1.equal)((0, create_sdkgen_1.defProblem)(w.def), undefined);
        (0, node_assert_1.equal)((0, create_sdkgen_1.defProblem)(file('ok.json', '{"swagger":"2.0"}')), undefined);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('none.json', '{"info":{}}')), /names no openapi or swagger/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('blank.json', '{"openapi":""}')), /names no openapi/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('list.json', '[{"openapi":"3.0.0"}]')), /names no openapi/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('nested.json', '{"info":{"openapi":"3.0.0"}}')), /names no openapi/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('marked.json', '\uFEFF{"info":{"openapi":"3.0.0"}}')), /names no openapi/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('none.yml', 'info:\n  title: Pet Store\n')), /names no openapi/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('page.yml', '<!DOCTYPE html>\n<html><body>Not found</body></html>\n')), /names no openapi/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('empty.yml', '\n')), /is empty/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('comment.yml', '# to do\n')), /is empty/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(w.dir), /is not a file/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(node_path_1.default.join(w.dir, 'missing.yml')), /cannot be read/);
    });
    // Each of these is a definition apidef reads, so none may be turned away.
    (0, node_test_1.test)('a definition apidef reads leniently is not refused', () => {
        const w = work();
        const file = (name, text) => {
            const path = node_path_1.default.join(w.dir, name);
            node_fs_1.default.writeFileSync(path, text);
            return path;
        };
        const rest = '"info":{"title":"Pet Store","version":"1.0.0"},"paths":{}';
        const lenient = {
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
        };
        for (const [name, text] of Object.entries(lenient)) {
            (0, node_assert_1.equal)((0, create_sdkgen_1.defProblem)(file(name, text)), undefined, name);
        }
    });
    // apidef knows a schema by its file name, since a schema names no version.
    (0, node_test_1.test)('a GraphQL schema is not refused', () => {
        const w = work();
        const file = (name, text) => {
            const path = node_path_1.default.join(w.dir, name);
            node_fs_1.default.writeFileSync(path, text);
            return path;
        };
        const schema = 'type Query {\n  planet(id: ID!): String\n}\n';
        for (const [name, text] of [['api.graphql', schema], ['api.graphqls', schema], ['API.GQL', schema],
            ['api.graphql.json', '{"__schema":{}}']]) {
            (0, node_assert_1.equal)((0, create_sdkgen_1.defProblem)(file(name, text)), undefined, name);
        }
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('none.graphql', '# to do\n')), /is empty/);
        (0, node_assert_1.match)((0, create_sdkgen_1.defProblem)(file('schema.json', '{"__schema":{}}')), /names no openapi/);
    });
    (0, node_test_1.test)('an output folder under a file is refused', () => {
        const w = work();
        (0, node_assert_1.match)((0, create_sdkgen_1.prerequisites)({ ...base, folder: node_path_1.default.join(w.def, 'out'), install: false })[0], /is not a folder/);
    });
    (0, node_test_1.test)('a failed check writes nothing and runs nothing', async () => {
        const w = work('info: {}\n');
        const fake = fakeNpm();
        await (0, node_assert_1.rejects)(() => scaffold(w, fake.npm), /names no openapi or swagger[^]*Nothing was written/);
        (0, node_assert_1.equal)(node_fs_1.default.existsSync(w.out), false);
        (0, node_assert_1.deepEqual)(fake.ran, []);
    });
});
(0, node_test_1.describe)('scaffold-recovery', () => {
    (0, node_test_1.test)('an install that fails leaves the scaffold, and says how to finish or undo it', async () => {
        const w = work();
        const fake = fakeNpm(['install']);
        const err = await scaffold(w, fake.npm).catch((err) => err);
        (0, node_assert_1.ok)(err instanceof Error);
        const msg = err.message;
        (0, node_assert_1.match)(msg, /^npm install exited with code 1$/m);
        (0, node_assert_1.match)(msg, /stopped at npm install\.$/m);
        (0, node_assert_1.match)(msg, /Done: the scaffold files\.$/m);
        (0, node_assert_1.match)(msg, /Not done: npm install, target ts, target php, target go, feature test\.$/m);
        (0, node_assert_1.ok)(msg.includes('cd ' + JSON.stringify(w.sdk) +
            ' && npm install && npm run add-target ts,php,go && npm run add-feature test'), msg);
        (0, node_assert_1.ok)(msg.includes('rm -rf ' + JSON.stringify(w.out)), msg);
        (0, node_assert_1.ok)(node_fs_1.default.existsSync(node_path_1.default.join(w.sdk, 'log', 'scaffold.jsonl')));
        (0, node_assert_1.deepEqual)(fake.ran, ['install']);
    });
    (0, node_test_1.test)('a target add that fails is rolled back, and the rest is reported', async () => {
        const w = work();
        const fake = fakeNpm(['php']);
        const err = await scaffold(w, fake.npm).catch((err) => err);
        const msg = err.message;
        (0, node_assert_1.match)(msg, /stopped at target php\.$/m);
        (0, node_assert_1.match)(msg, /Done: the scaffold files, npm install, target ts\.$/m);
        (0, node_assert_1.match)(msg, /Not done: target php, target go, feature test\.$/m);
        (0, node_assert_1.match)(msg, /target php was rolled back, so nothing of it is registered\.$/m);
        (0, node_assert_1.ok)(msg.includes(' && npm run add-target php,go && npm run add-feature test'), msg);
        (0, node_assert_1.ok)(!msg.includes('npm install &&'), msg);
        const index = node_fs_1.default.readFileSync(node_path_1.default.join(w.sdk, INDEX), 'utf8');
        (0, node_assert_1.match)(index, /ts\.aontu/);
        (0, node_assert_1.ok)(!/php\.aontu/.test(index), index);
        (0, node_assert_1.equal)(node_fs_1.default.existsSync(node_path_1.default.join(w.sdk, 'model/target/php.aontu')), false);
        (0, node_assert_1.equal)(node_fs_1.default.existsSync(node_path_1.default.join(w.sdk, 'tm/php')), false);
        (0, node_assert_1.ok)(node_fs_1.default.existsSync(node_path_1.default.join(w.sdk, 'node_modules', 'x')), 'dependencies stay');
        (0, node_assert_1.deepEqual)(fake.ran, ['install', 'run add-target ts', 'run add-target php']);
    });
    (0, node_test_1.test)('the same command again completes a half-written project', async () => {
        const w = work();
        await scaffold(w, fakeNpm(['php']).npm).catch(() => null);
        const fake = fakeNpm();
        await scaffold(w, fake.npm);
        (0, node_assert_1.deepEqual)(fake.ran, ['install', 'run add-target ts', 'run add-target php',
            'run add-target go', 'run add-feature test']);
        const index = node_fs_1.default.readFileSync(node_path_1.default.join(w.sdk, INDEX), 'utf8');
        for (const name of ['ts', 'php', 'go']) {
            (0, node_assert_1.ok)(node_fs_1.default.existsSync(node_path_1.default.join(w.sdk, 'model/target', name + '.aontu')), name);
            (0, node_assert_1.match)(index, new RegExp(name + '\\.aontu'));
        }
    });
    // A link is neither copied nor put back: copying one that names a folder
    // would stop the add before it ran.
    (0, node_test_1.test)('a rollback leaves a symbolic link in .sdk alone', async () => {
        const w = work();
        await scaffold(w, fakeNpm().npm, { target: [], feature: [] });
        const shared = node_path_1.default.join(w.dir, 'shared');
        node_fs_1.default.mkdirSync(shared);
        node_fs_1.default.writeFileSync(node_path_1.default.join(shared, 'note.txt'), 'kept');
        node_fs_1.default.symlinkSync(shared, node_path_1.default.join(w.sdk, 'shared'), 'junction');
        const err = await scaffold(w, fakeNpm(['php']).npm).catch((err) => err);
        (0, node_assert_1.match)(err.message, /stopped at target php\.$/m);
        (0, node_assert_1.match)(err.message, /target php was rolled back/);
        (0, node_assert_1.equal)(node_fs_1.default.existsSync(node_path_1.default.join(w.sdk, 'model/target/php.aontu')), false);
        (0, node_assert_1.ok)(node_fs_1.default.lstatSync(node_path_1.default.join(w.sdk, 'shared')).isSymbolicLink());
        (0, node_assert_1.equal)(node_fs_1.default.readFileSync(node_path_1.default.join(w.sdk, 'shared', 'note.txt'), 'utf8'), 'kept');
    });
    (0, node_test_1.test)('a failure in a project that existed points at version control, not removal', async () => {
        const w = work();
        await scaffold(w, fakeNpm().npm, { target: [], feature: [] });
        const err = await scaffold(w, fakeNpm(['go']).npm).catch((err) => err);
        (0, node_assert_1.match)(err.message, /stopped at target go\.$/m);
        (0, node_assert_1.match)(err.message, /To undo, restore the project from version control/);
        (0, node_assert_1.ok)(!err.message.includes('rm -rf'), err.message);
    });
});
(0, node_test_1.describe)('scaffold-refresh', () => {
    const SDKGEN = '@voxgig/sdkgen';
    const DOCGEN = '@voxgig/docgen';
    const PINNED = JSON.parse(node_fs_1.default.readFileSync(node_path_1.default.resolve(__dirname, '..', 'project', 'standard', '.sdk', 'package.json'), 'utf8')).devDependencies[SDKGEN];
    function recorder() {
        const warnings = [];
        const log = {
            level: 'warn',
            child: () => log,
            trace: () => null, debug: () => null, info: () => null,
            error: () => null, fatal: () => null,
            warn: (entry) => warnings.push(entry),
        };
        return { log, refresh: () => warnings.filter((w) => 'generate-refresh' === w.point) };
    }
    // The pin recorded as what the scaffold wrote, so the next scaffold replaces it.
    function pinAsScaffolded(w, pin) {
        const rel = '.sdk/package.json';
        const path = node_path_1.default.join(w.out, rel);
        const older = node_fs_1.default.readFileSync(path, 'utf8')
            .replace(/"@voxgig\/sdkgen": "[^"]+"/, '"@voxgig/sdkgen": "' + pin + '"');
        node_fs_1.default.writeFileSync(path, older);
        node_fs_1.default.appendFileSync(node_path_1.default.join(w.sdk, 'log', 'scaffold.jsonl'), JSON.stringify({
            at: new Date().toISOString(), op: 'scaffold', version: '0.0.0',
            files: { [rel]: (0, scaffold_record_1.fingerprint)(older) },
        }) + '\n');
    }
    (0, node_test_1.test)('a re-scaffold says how to refresh the items the project installed', async () => {
        const w = work();
        const first = recorder();
        await scaffold(w, fakeNpm().npm, {}, { pino: first.log });
        (0, node_assert_1.deepEqual)(first.refresh(), [], 'a fresh scaffold has nothing to refresh');
        pinAsScaffolded(w, '~4.0.0');
        const again = recorder();
        await scaffold(w, fakeNpm().npm, { target: [], feature: [] }, { pino: again.log });
        (0, node_assert_1.equal)((0, create_sdkgen_1.pinsOf)(w.out)[SDKGEN], PINNED);
        const notes = again.refresh().map((w) => w.note);
        (0, node_assert_1.equal)(notes.length, 1, JSON.stringify(notes));
        (0, node_assert_1.match)(notes[0], new RegExp('^The scaffold moved @voxgig/sdkgen from ~4\\.0\\.0 to ' +
            PINNED.replace(/[.~]/g, '\\$&') + '\\. The targets and features this project installed '));
        (0, node_assert_1.ok)(notes[0].includes('\n  cd ' + JSON.stringify(w.sdk) +
            ' && npx voxgig-sdkgen package update @voxgig/sdkgen --no-fetch && npm run generate\n'), notes[0]);
    });
    (0, node_test_1.test)('a project with nothing installed is told nothing', async () => {
        const w = work();
        await scaffold(w, fakeNpm().npm, { target: [], feature: [] });
        const again = recorder();
        await scaffold(w, fakeNpm().npm, { target: [], feature: [] }, { pino: again.log });
        (0, node_assert_1.deepEqual)(again.refresh(), []);
    });
    // package update stops at "Nothing installed from" a package that supplied no item.
    (0, node_test_1.test)('items another package supplied are not refreshed from sdkgen', async () => {
        const w = work();
        await scaffold(w, fakeNpm([], '@voxgig/sdkgen-langpack').npm, { target: ['dart'], feature: [] });
        pinAsScaffolded(w, '~4.0.0');
        const again = recorder();
        await scaffold(w, fakeNpm().npm, { target: [], feature: [] }, { pino: again.log });
        (0, node_assert_1.equal)((0, create_sdkgen_1.pinsOf)(w.out)[SDKGEN], PINNED);
        (0, node_assert_1.deepEqual)(again.refresh(), []);
    });
    (0, node_test_1.test)('the note names what was installed, and the install when it was skipped', () => {
        const folder = node_path_1.default.join(TMP_ROOT, 'project');
        const sdk = JSON.stringify(node_path_1.default.join(folder, '.sdk'));
        const pins = { [SDKGEN]: '~4.80.0', [DOCGEN]: '~0.31.0' };
        (0, node_assert_1.equal)((0, create_sdkgen_1.refreshNote)(folder, { kinds: [], pins }, pins, true), undefined);
        const editions = (0, create_sdkgen_1.refreshNote)(folder, { kinds: ['edition'], pins }, pins, false);
        (0, node_assert_1.match)(editions, /^The editions this project installed are still the copies/);
        (0, node_assert_1.ok)(editions.includes('cd ' + sdk + ' && npm install && ' +
            'npx voxgig-sdkgen package update @voxgig/docgen --no-fetch && npm run generate'), editions);
        const all = (0, create_sdkgen_1.refreshNote)(folder, { kinds: ['target', 'feature', 'edition'],
            pins: { [SDKGEN]: '~4.78.0', [DOCGEN]: '~0.30.0' } }, pins, true);
        (0, node_assert_1.match)(all, /^The scaffold moved @voxgig\/sdkgen from ~4\.78\.0 to ~4\.80\.0 and @voxgig\/docgen from ~0\.30\.0 to ~0\.31\.0\. The targets, features and editions /);
        (0, node_assert_1.ok)(all.includes('package update @voxgig/sdkgen,@voxgig/docgen --no-fetch'), all);
        const unmoved = (0, create_sdkgen_1.refreshNote)(folder, { kinds: ['target'], pins }, pins, true);
        (0, node_assert_1.match)(unmoved, /^The targets this project installed/);
        (0, node_assert_1.match)(unmoved, /`npx voxgig-sdkgen package list` names each one\.$/);
    });
    (0, node_test_1.test)('the items are read from each index, with the package each records', () => {
        const w = work();
        const file = (kind, name, text) => {
            node_fs_1.default.mkdirSync(node_path_1.default.join(w.sdk, 'model', kind), { recursive: true });
            node_fs_1.default.writeFileSync(node_path_1.default.join(w.sdk, 'model', kind, name), text);
        };
        const from = (pkg) => "main: kit: item: {\n  base: 'node_modules/" + pkg + "/project/.sdk'\n  package: '" + pkg + "'\n}\n";
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.installedItems)(w.out), { kinds: [], pins: { [SDKGEN]: undefined, [DOCGEN]: undefined } });
        file('target', 'target-index.aontu', '# SDK Targets.\n\n# @"./ts.aontu" in a comment is not one\n' +
            '@"./dart.aontu"\n@"./bash.aontu"\n@"./gone.aontu"\n');
        file('target', 'ts.aontu', from(SDKGEN));
        file('target', 'dart.aontu', from('@voxgig/sdkgen-langpack'));
        file('target', 'bash.aontu', "main: kit: target: bash: { module: name: 'bash' }\n");
        file('feature', 'feature-index.aon', '# Features\n\n@"./test.aon"\n');
        file('feature', 'test.aon', from(SDKGEN));
        file('edition', 'edition-index.aontu', '@"@voxgig/docgen/model/docgen.aontu"\n  @ "./summary.aontu"\n');
        file('edition', 'summary.aontu', from(DOCGEN));
        node_fs_1.default.writeFileSync(node_path_1.default.join(w.sdk, 'package.json'), JSON.stringify({
            dependencies: { [DOCGEN]: '~0.31.0' }, devDependencies: { [SDKGEN]: '~4.80.0' },
        }));
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.installedItems)(w.out), { kinds: ['feature', 'edition'], pins: { [SDKGEN]: '~4.80.0', [DOCGEN]: '~0.31.0' } });
        file('target', 'target-index.aontu', '@"ts.aontu"\n');
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.installedItems)(w.out).kinds, ['target', 'feature', 'edition']);
        node_fs_1.default.writeFileSync(node_path_1.default.join(w.sdk, 'package.json'), '{ not json');
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.pinsOf)(w.out), { [SDKGEN]: undefined, [DOCGEN]: undefined });
    });
});
//# sourceMappingURL=finish.test.js.map
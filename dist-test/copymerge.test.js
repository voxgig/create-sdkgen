"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const __1 = require("../");
const scaffold_record_1 = require("../dist/scaffold-record");
const TMP_ROOT = Fs.mkdtempSync(node_path_1.default.join(Os.tmpdir(), 'csdk-merge-'));
const DEF_CONTENT = 'openapi: 3.0.0\ninfo:\n  title: Pet Store\n  version: 1.0.0\npaths: {}\n';
const ROOT_TS = '.sdk/src/Root.ts';
const PACKAGE = '.sdk/package.json';
const PROJECT = '.sdk/model/project.aontu';
const PACKS = { '@voxgig/sdkgen-langpack': '^0.14.0', '@voxgig/sdkgen-infrapack': '^0.0.24' };
// As `npm install --save-dev` writes it: the dependencies sorted by name.
function npmSaved(text, dev, change = (pkg) => pkg) {
    const pkg = change(JSON.parse(text));
    const all = { ...pkg.devDependencies, ...dev };
    pkg.devDependencies = Object.fromEntries(Object.keys(all)
        .sort((a, b) => a.localeCompare(b, 'en'))
        .map((name) => [name, all[name]]));
    return JSON.stringify(pkg, null, 2) + '\n';
}
function withPackage(text, change) {
    const pkg = JSON.parse(text);
    change(pkg);
    return JSON.stringify(pkg, null, 2) + '\n';
}
(0, node_test_1.after)(() => {
    Fs.rmSync(TMP_ROOT, { recursive: true, force: true });
});
async function project() {
    const work = Fs.mkdtempSync(node_path_1.default.join(TMP_ROOT, 'p-'));
    const out = node_path_1.default.join(work, 'out');
    const def = node_path_1.default.join(work, 'petstore.yml');
    Fs.writeFileSync(def, DEF_CONTENT);
    const create = (over = {}) => (0, __1.CreateSdkGen)({ debug: 'warn' }).generate({
        root: 'CreateRoot', name: 'petstore', def,
        project: 'standard', folder: out, install: false, ...over,
    });
    await create();
    const path = (rel) => node_path_1.default.join(out, ...rel.split('/'));
    const read = (rel) => Fs.readFileSync(path(rel), 'utf8');
    const write = (rel, text) => {
        Fs.mkdirSync(node_path_1.default.dirname(path(rel)), { recursive: true });
        Fs.writeFileSync(path(rel), text);
    };
    // What an older scaffold wrote, by default the current file with another
    // first line, recorded and kept as its base.
    const age = (rel, change = (text) => ['// an older first line', ...text.split('\n').slice(1)].join('\n')) => {
        const current = read(rel);
        const older = change(current);
        write('.sdk/log/scaffold-base/' + rel, older);
        Fs.appendFileSync(path('.sdk/log/scaffold.jsonl'), JSON.stringify({ op: 'scaffold', files: { [rel]: (0, scaffold_record_1.fingerprint)(older) } }) + '\n');
        return { current, older };
    };
    return { out, create, path, read, write, age };
}
(0, node_test_1.describe)('re-scaffold merge', () => {
    (0, node_test_1.test)('a scaffold records what it wrote, and not the project overlay', async () => {
        const p = await project();
        const record = (0, scaffold_record_1.readScaffold)(Fs, p.out);
        node_assert_1.default.equal(record[ROOT_TS], (0, scaffold_record_1.fingerprint)(p.read(ROOT_TS)));
        node_assert_1.default.equal(record['.sdk/model/project.aontu'], undefined);
        node_assert_1.default.ok(!Object.keys(record).some((rel) => rel.startsWith('.sdk/def/')));
    });
    (0, node_test_1.test)('a local change to a scaffold file survives a re-scaffold', async () => {
        const p = await project();
        const edited = p.read(ROOT_TS) + '\n// a local change\n';
        p.write(ROOT_TS, edited);
        await p.create();
        node_assert_1.default.equal(p.read(ROOT_TS), edited);
    });
    (0, node_test_1.test)('a local change takes a newer scaffold in other lines', async () => {
        const p = await project();
        const { current, older } = p.age(ROOT_TS);
        p.write(ROOT_TS, older + '\n// a local change\n');
        await p.create();
        node_assert_1.default.equal(p.read(ROOT_TS), current + '\n// a local change\n');
        node_assert_1.default.equal(p.read('.sdk/log/scaffold-base/' + ROOT_TS), current);
    });
    (0, node_test_1.test)('a conflict changes nothing and leaves the incoming file to read', async () => {
        const p = await project();
        const { older } = p.age(ROOT_TS);
        const local = ['// a local first line', ...older.split('\n').slice(1)].join('\n');
        p.write(ROOT_TS, local);
        await node_assert_1.default.rejects(p.create(), /cannot take the incoming copy/);
        node_assert_1.default.equal(p.read(ROOT_TS), local);
        const preview = p.read('.sdk/log/scaffold-conflict/' + ROOT_TS);
        node_assert_1.default.match(preview, /^<<<<<<< LOCAL$/m);
        node_assert_1.default.match(preview, /^>>>>>>> INCOMING \(/m);
        await p.create({ keep: true });
        node_assert_1.default.equal(p.read(ROOT_TS), local);
    });
    (0, node_test_1.test)('overwrite mode, and --force, take the incoming scaffold', async () => {
        const p = await project();
        const original = p.read(ROOT_TS);
        p.write(ROOT_TS, original + '\n// a local change\n');
        await p.create({ force: true });
        node_assert_1.default.equal(p.read(ROOT_TS), original);
        p.write('.sdk/model/project.aontu', p.read('.sdk/model/project.aontu') + "\nmain: kit: copies: 'overwrite'\n");
        p.write(ROOT_TS, original + '\n// a local change\n');
        await p.create();
        node_assert_1.default.equal(p.read(ROOT_TS), original);
    });
    (0, node_test_1.test)('a file the build regenerates is overwritten, not merged', async () => {
        const p = await project();
        const seed = '.sdk/model/entity/entity-index.aontu';
        const original = p.read(seed);
        p.write(seed, original + '\n@"./pet.aontu"\n');
        await p.create();
        node_assert_1.default.equal(p.read(seed), original);
        node_assert_1.default.equal((0, scaffold_record_1.readScaffold)(Fs, p.out)[seed], undefined);
    });
    (0, node_test_1.test)('a project scaffolded before the record cannot be merged', async () => {
        const p = await project();
        Fs.rmSync(p.path('.sdk/log/scaffold.jsonl'));
        const original = p.read(ROOT_TS);
        p.write(ROOT_TS, original + '\n// a local change\n');
        await node_assert_1.default.rejects(p.create(), /no record of what the toolchain wrote here/);
        await p.create({ force: true });
        node_assert_1.default.equal(p.read(ROOT_TS), original);
        node_assert_1.default.equal((0, scaffold_record_1.readScaffold)(Fs, p.out)[ROOT_TS], (0, scaffold_record_1.fingerprint)(original));
    });
    (0, node_test_1.test)('package.json keeps the packs the project added as a newer scaffold moves its pins', async () => {
        const p = await project();
        const { current, older } = p.age(PACKAGE, (text) => withPackage(text, (pkg) => {
            pkg.devDependencies['@voxgig/sdkgen'] = '~4.49.1';
            pkg.devDependencies['@voxgig/apidef'] = '~8.36.0';
        }));
        const release = JSON.parse(current);
        const generate = release.scripts.generate + ' && npm run docs';
        p.write(PACKAGE, npmSaved(older, PACKS, (pkg) => {
            pkg.scripts.generate = generate;
            pkg.scripts.docs = 'voxgig-docgen build';
            return pkg;
        }));
        await p.create();
        const pkg = JSON.parse(p.read(PACKAGE));
        node_assert_1.default.equal(pkg.devDependencies['@voxgig/sdkgen'], release.devDependencies['@voxgig/sdkgen']);
        node_assert_1.default.equal(pkg.devDependencies['@voxgig/apidef'], release.devDependencies['@voxgig/apidef']);
        for (const [name, range] of Object.entries(PACKS)) {
            node_assert_1.default.equal(pkg.devDependencies[name], range, name);
        }
        node_assert_1.default.equal(pkg.scripts.generate, generate);
        node_assert_1.default.equal(pkg.scripts.docs, 'voxgig-docgen build');
        node_assert_1.default.deepEqual(Object.keys(pkg.devDependencies), Object.keys(pkg.devDependencies).sort((a, b) => a.localeCompare(b, 'en')));
    });
    (0, node_test_1.test)('overwrite mode keeps the keys only the project gave package.json', async () => {
        const p = await project();
        const release = JSON.parse(p.read(PACKAGE));
        p.write(PROJECT, p.read(PROJECT) + "\nmain: kit: copies: 'overwrite'\n");
        p.write(PACKAGE, npmSaved(p.read(PACKAGE), PACKS, (pkg) => {
            pkg.devDependencies['@voxgig/sdkgen'] = '~4.49.1';
            pkg.scripts.generate = 'echo local';
            pkg.scripts.docs = 'voxgig-docgen build';
            pkg.overrides = { jostraca: '0.43.1' };
            return pkg;
        }));
        await p.create();
        const pkg = JSON.parse(p.read(PACKAGE));
        node_assert_1.default.equal(pkg.devDependencies['@voxgig/sdkgen'], release.devDependencies['@voxgig/sdkgen']);
        node_assert_1.default.equal(pkg.scripts.generate, release.scripts.generate);
        for (const [name, range] of Object.entries(PACKS)) {
            node_assert_1.default.equal(pkg.devDependencies[name], range, name);
        }
        node_assert_1.default.equal(pkg.scripts.docs, 'voxgig-docgen build');
        node_assert_1.default.deepEqual(pkg.overrides, { jostraca: '0.43.1' });
    });
    (0, node_test_1.test)('a package.json key both sides changed stops the merge, and --force keeps the packs', async () => {
        const p = await project();
        const { current, older } = p.age(PACKAGE, (text) => withPackage(text, (pkg) => {
            pkg.scripts.generate = 'voxgig-model model/sdk.aontu';
        }));
        const release = JSON.parse(current);
        const local = npmSaved(older, PACKS, (pkg) => {
            pkg.scripts.generate = 'echo local';
            return pkg;
        });
        p.write(PACKAGE, local);
        await node_assert_1.default.rejects(p.create(), /\.sdk\/package\.json \(the incoming copy and the local change set the same keys differently: scripts\.generate\)/);
        node_assert_1.default.equal(p.read(PACKAGE), local);
        const preview = JSON.parse(p.read('.sdk/log/scaffold-conflict/' + PACKAGE));
        node_assert_1.default.equal(preview.scripts.generate, release.scripts.generate);
        node_assert_1.default.equal(preview.devDependencies['@voxgig/sdkgen-langpack'], PACKS['@voxgig/sdkgen-langpack']);
        await p.create({ force: true });
        const pkg = JSON.parse(p.read(PACKAGE));
        node_assert_1.default.equal(pkg.scripts.generate, release.scripts.generate);
        for (const [name, range] of Object.entries(PACKS)) {
            node_assert_1.default.equal(pkg.devDependencies[name], range, name);
        }
    });
});
//# sourceMappingURL=copymerge.test.js.map
"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_child_process_1 = __importDefault(require("node:child_process"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = require("node:assert");
const aontu_1 = require("aontu");
const create_sdkgen_1 = require("../dist/create-sdkgen");
const BIN = node_path_1.default.resolve(__dirname, '..', 'bin', 'create-sdkgen');
const TMP_ROOT = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), 'csdk-identity-'));
(0, node_test_1.after)(() => node_fs_1.default.rmSync(TMP_ROOT, { recursive: true, force: true }));
const DEF = 'openapi: 3.0.0\ninfo:\n  title: Pet Store\n  version: 1.0.0\npaths: {}\n';
const SDK_REL = '.sdk/model/sdk.aontu';
const PROJECT_REL = '.sdk/model/project.aontu';
const ACME = {
    origin: 'acme-sdk',
    publisher: { name: 'Acme Ltd', url: 'https://acme.example', security: 'security@acme.example' },
    repo: 'acme/petstore-sdk',
};
function work() {
    const dir = node_fs_1.default.mkdtempSync(node_path_1.default.join(TMP_ROOT, 'p-'));
    const def = node_path_1.default.join(dir, 'petstore.yml');
    node_fs_1.default.writeFileSync(def, DEF);
    return { dir, def, out: node_path_1.default.join(dir, 'out') };
}
async function scaffold(out, def, over = {}) {
    await (0, create_sdkgen_1.CreateSdkGen)({ debug: 'warn' }).generate({
        root: 'CreateRoot', name: 'petstore', def, project: 'standard',
        folder: out, install: false, ...over,
    });
}
const read = (out, rel) => node_fs_1.default.readFileSync(node_path_1.default.join(out, rel), 'utf8');
function kit(out) {
    const errs = [];
    const model = new aontu_1.Aontu().generate(read(out, PROJECT_REL), { errs });
    (0, node_assert_1.equal)(errs.length, 0, String(errs[0]?.msg));
    return model?.main?.kit ?? {};
}
// Answers given in order; a question past the script fails the test.
function scripted(answers) {
    const asked = [];
    const said = [];
    return {
        asked,
        said,
        question: async (text) => {
            asked.push(text);
            const answer = answers.shift();
            if (undefined === answer) {
                throw new Error('asked more than the script answers: ' + text);
            }
            return answer;
        },
        say: (text) => said.push(text),
    };
}
(0, node_test_1.describe)('publisher-scope-repository', () => {
    (0, node_test_1.test)('with no options the scaffold names Voxgig, as it always has', async () => {
        const w = work();
        await scaffold(w.out, w.def);
        (0, node_assert_1.match)(read(w.out, SDK_REL), /^origin: 'voxgig-sdk'$/m);
        const project = read(w.out, PROJECT_REL);
        (0, node_assert_1.ok)(!/^main: kit: (publisher|repo)/m.test(project), project);
        (0, node_assert_1.deepEqual)(kit(w.out), {});
    });
    (0, node_test_1.test)('the options are written where sdkgen reads them', async () => {
        const w = work();
        await scaffold(w.out, w.def, ACME);
        (0, node_assert_1.match)(read(w.out, SDK_REL), /^origin: 'acme-sdk'$/m);
        (0, node_assert_1.deepEqual)(kit(w.out), { publisher: ACME.publisher, repo: { path: ACME.repo } });
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.declared)(node_fs_1.default, w.out), { project: true, ...ACME });
    });
    (0, node_test_1.test)('a leading @ on the scope is dropped, and a scope npm refuses is refused', async () => {
        const w = work();
        await scaffold(w.out, w.def, { origin: '@acme' });
        (0, node_assert_1.match)(read(w.out, SDK_REL), /^origin: 'acme'$/m);
        const v = work();
        await (0, node_assert_1.rejects)(() => scaffold(v.out, v.def, { origin: 'Acme Corp' }), /not an npm scope/);
        (0, node_assert_1.equal)(node_fs_1.default.existsSync(v.out), false, 'a refused option writes nothing');
        await (0, node_assert_1.rejects)(() => scaffold(v.out, v.def, { publisher: { security: 'nobody' } }), /neither an email address nor/);
        await (0, node_assert_1.rejects)(() => scaffold(v.out, v.def, { repo: 'just-a-name' }), /not a path/);
    });
    (0, node_test_1.test)('a re-scaffold keeps what the project declares, without the options', async () => {
        const w = work();
        await scaffold(w.out, w.def, ACME);
        const project = read(w.out, PROJECT_REL);
        await scaffold(w.out, w.def);
        (0, node_assert_1.match)(read(w.out, SDK_REL), /^origin: 'acme-sdk'$/m);
        (0, node_assert_1.equal)(read(w.out, PROJECT_REL), project);
        await scaffold(w.out, w.def, ACME);
        (0, node_assert_1.equal)(read(w.out, PROJECT_REL), project, 'the same options add nothing twice');
    });
    (0, node_test_1.test)('a re-scaffold adds what the project does not declare yet', async () => {
        const w = work();
        await scaffold(w.out, w.def);
        const stub = read(w.out, PROJECT_REL);
        await scaffold(w.out, w.def, { publisher: { name: 'Acme Ltd' } });
        (0, node_assert_1.equal)(read(w.out, PROJECT_REL).slice(0, stub.length), stub);
        (0, node_assert_1.deepEqual)(kit(w.out), { publisher: { name: 'Acme Ltd' } });
    });
    (0, node_test_1.test)('an option against what the project declares is refused, before anything is written', async () => {
        const w = work();
        await scaffold(w.out, w.def, ACME);
        const before = read(w.out, PROJECT_REL);
        const log = read(w.out, '.sdk/log/create.log');
        await (0, node_assert_1.rejects)(() => scaffold(w.out, w.def, { publisher: { name: 'Other Ltd' } }), /already declares main\.kit\.publisher\.name is "Acme Ltd"/);
        await (0, node_assert_1.rejects)(() => scaffold(w.out, w.def, { repo: 'other/repo' }), /main\.kit\.repo\.path is "acme\/petstore-sdk"/);
        (0, node_assert_1.equal)(read(w.out, PROJECT_REL), before);
        (0, node_assert_1.equal)(read(w.out, '.sdk/log/create.log'), log);
    });
    (0, node_test_1.test)('a scope option on a re-scaffold moves the scope', async () => {
        const w = work();
        await scaffold(w.out, w.def, ACME);
        await scaffold(w.out, w.def, { origin: 'acme-two' });
        (0, node_assert_1.match)(read(w.out, SDK_REL), /^origin: 'acme-two'$/m);
    });
});
(0, node_test_1.describe)('publisher-prompt', () => {
    (0, node_test_1.test)('Enter at every question takes every default, and asks for no publisher detail', async () => {
        const ask = scripted(['', '', '']);
        (0, node_assert_1.deepEqual)(await (0, create_sdkgen_1.askIdentity)(ask, 'petstore', { publisher: {} }), { origin: undefined, publisher: {}, repo: undefined });
        (0, node_assert_1.deepEqual)(ask.asked, [
            'Package scope, the npm scope and registry prefix (voxgig-sdk): ',
            'Publisher name (Voxgig): ',
            'Repository (voxgig-sdk/petstore-sdk): ',
        ]);
    });
    (0, node_test_1.test)('another publisher is asked for its URL and security contact', async () => {
        const ask = scripted(['@acme-sdk', 'Acme Ltd', 'https://acme.example',
            'security@acme.example', '']);
        const found = await (0, create_sdkgen_1.askIdentity)(ask, 'petstore', { publisher: {} });
        (0, node_assert_1.deepEqual)(found, {
            origin: 'acme-sdk', publisher: ACME.publisher, repo: undefined,
        });
        (0, node_assert_1.equal)(ask.asked[4], 'Repository (acme-sdk/petstore-sdk): ', 'the repository default follows the scope just given');
    });
    (0, node_test_1.test)('an answer that would be refused as an option is asked again', async () => {
        const ask = scripted(['Acme Corp', 'acme', 'Acme', 'acme.example', '', 'nobody', '',
            'acme', 'acme/sdk']);
        const found = await (0, create_sdkgen_1.askIdentity)(ask, 'petstore', { publisher: {} });
        (0, node_assert_1.deepEqual)(found, { origin: 'acme', publisher: { name: 'Acme' }, repo: 'acme/sdk' });
        (0, node_assert_1.equal)(ask.said.length, 4, ask.said.join('\n'));
    });
    (0, node_test_1.test)('what an option gave is not asked for', async () => {
        const ask = scripted(['https://acme.example']);
        const found = await (0, create_sdkgen_1.askIdentity)(ask, 'petstore', {
            origin: 'acme', publisher: { name: 'Acme', security: 'security@acme.example' },
            repo: 'acme/petstore-sdk',
        });
        (0, node_assert_1.deepEqual)(ask.asked, ['Publisher URL (none): ']);
        (0, node_assert_1.deepEqual)(found.publisher, { name: 'Acme', security: 'security@acme.example', url: 'https://acme.example' });
    });
});
(0, node_test_1.describe)('publisher-options-cli', () => {
    function runBin(args, env = {}) {
        const cwd = node_fs_1.default.mkdtempSync(node_path_1.default.join(TMP_ROOT, 'cli-'));
        const clean = { ...process.env, ...env };
        for (const key of Object.keys(clean).filter((key) => key.startsWith('npm_config_') &&
            !(key in env))) {
            delete clean[key];
        }
        const run = node_child_process_1.default.spawnSync(process.execPath, [BIN, ...args], { cwd, env: clean, encoding: 'utf8' });
        return { cwd, status: run.status, out: run.stdout + run.stderr };
    }
    (0, node_test_1.test)('the CLI writes its publisher options, and asks nothing off a terminal', () => {
        const w = work();
        const run = runBin(['petstore', '-d', w.def, '-o', w.out, '--no-install', '--debug', 'warn',
            '--origin', 'acme-sdk', '--publisher', 'Acme Ltd', '--publisher-url', 'https://acme.example',
            '--security', 'security@acme.example', '--repo', 'acme/petstore-sdk']);
        (0, node_assert_1.equal)(run.status, 0, run.out);
        (0, node_assert_1.deepEqual)((0, create_sdkgen_1.declared)(node_fs_1.default, w.out), { project: true, ...ACME });
    });
    (0, node_test_1.test)('--yes with no name stops with the usage rather than asking', () => {
        const run = runBin(['--yes', '--dryrun', '--no-install']);
        (0, node_assert_1.equal)(run.status, 1, run.out);
        (0, node_assert_1.match)(run.out, /must be the project name\. Usage/);
    });
    (0, node_test_1.test)('a publisher option npm kept for itself is refused', () => {
        const run = runBin(['petstore', 'Acme', '--no-install', '--dryrun'], { npm_config_publisher: 'true' });
        (0, node_assert_1.equal)(run.status, 1, run.out);
        (0, node_assert_1.match)(run.out, /npm kept --publisher for itself/);
    });
});
//# sourceMappingURL=identity.test.js.map
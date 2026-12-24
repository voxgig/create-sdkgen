"use strict";
/* Copyright (c) 2024-2025 Richard Rodger, MIT License */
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
exports.terminalAsk = exports.refreshNote = exports.prerequisites = exports.pinsOf = exports.nameProblem = exports.interactive = exports.forwardingError = exports.askName = exports.TARGETS = exports.NAME_USAGE = exports.NAME_REQUIRED = exports.installedItems = exports.floorOf = exports.defaultRepo = exports.defProblem = exports.declared = exports.askIdentity = exports.advice = exports.DEFAULT_ORIGIN = void 0;
exports.CreateSdkGen = CreateSdkGen;
exports.npmEnv = npmEnv;
exports.npmLaunch = npmLaunch;
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const child_process_1 = require("child_process");
const JostracaModule = __importStar(require("jostraca"));
const util_1 = require("@voxgig/util");
const package_json_1 = __importDefault(require("../package.json"));
const args_1 = require("./args");
Object.defineProperty(exports, "TARGETS", { enumerable: true, get: function () { return args_1.TARGETS; } });
Object.defineProperty(exports, "forwardingError", { enumerable: true, get: function () { return args_1.forwardingError; } });
const copymerge_1 = require("./copymerge");
const prompt_1 = require("./prompt");
Object.defineProperty(exports, "NAME_REQUIRED", { enumerable: true, get: function () { return prompt_1.NAME_REQUIRED; } });
Object.defineProperty(exports, "NAME_USAGE", { enumerable: true, get: function () { return prompt_1.NAME_USAGE; } });
Object.defineProperty(exports, "askName", { enumerable: true, get: function () { return prompt_1.askName; } });
Object.defineProperty(exports, "interactive", { enumerable: true, get: function () { return prompt_1.interactive; } });
Object.defineProperty(exports, "nameProblem", { enumerable: true, get: function () { return prompt_1.nameProblem; } });
Object.defineProperty(exports, "terminalAsk", { enumerable: true, get: function () { return prompt_1.terminalAsk; } });
const identity_1 = require("./identity");
Object.defineProperty(exports, "DEFAULT_ORIGIN", { enumerable: true, get: function () { return identity_1.DEFAULT_ORIGIN; } });
Object.defineProperty(exports, "askIdentity", { enumerable: true, get: function () { return identity_1.askIdentity; } });
Object.defineProperty(exports, "declared", { enumerable: true, get: function () { return identity_1.declared; } });
Object.defineProperty(exports, "defaultRepo", { enumerable: true, get: function () { return identity_1.defaultRepo; } });
const finish_1 = require("./finish");
Object.defineProperty(exports, "advice", { enumerable: true, get: function () { return finish_1.advice; } });
Object.defineProperty(exports, "defProblem", { enumerable: true, get: function () { return finish_1.defProblem; } });
Object.defineProperty(exports, "floorOf", { enumerable: true, get: function () { return finish_1.floorOf; } });
Object.defineProperty(exports, "installedItems", { enumerable: true, get: function () { return finish_1.installedItems; } });
Object.defineProperty(exports, "pinsOf", { enumerable: true, get: function () { return finish_1.pinsOf; } });
Object.defineProperty(exports, "prerequisites", { enumerable: true, get: function () { return finish_1.prerequisites; } });
Object.defineProperty(exports, "refreshNote", { enumerable: true, get: function () { return finish_1.refreshNote; } });
const scaffold_record_1 = require("./scaffold-record");
const { names, Jostraca } = JostracaModule;
const SDK_FOLDER = '.sdk';
function CreateSdkGen(opts) {
    const fs = opts.fs || Fs;
    const debug = opts.debug;
    const pino = (0, util_1.prettyPino)('create', opts);
    const log = pino.child({ cmp: 'create' });
    const jostraca = Jostraca();
    async function generate(spec) {
        const start = Date.now();
        let dryrun = !!spec.dryrun;
        log.info({
            point: 'generate-start',
            start,
            note: spec.project + (dryrun ? ' ** DRY RUN **' : '')
        });
        log.debug({ point: 'generate-spec', spec, note: JSON.stringify(spec, null, 2) });
        const projectFolder = resolveProjectFolder(spec);
        const rootPath = node_path_1.default.join(projectFolder, spec.root);
        const rootModule = require(rootPath);
        const CreateRoot = rootModule.CreateRoot;
        const name = spec.name;
        const defGiven = null != spec.def && '' !== spec.def;
        // A given-but-missing --def is a mistake; omitting --def entirely
        // legitimately gets the placeholder spec below.
        if (defGiven && !fs.existsSync(spec.def)) {
            throw new Error(`OpenAPI definition file not found: ${spec.def}`);
        }
        spec.def = defGiven ? spec.def : name + '-openapi3.yml';
        spec.sdk_folder = SDK_FOLDER;
        const cwd = process.cwd();
        const folder = (null == spec.folder || '' == spec.folder) ?
            node_path_1.default.join(cwd, name + (name.endsWith('-sdk') ? '' : '-sdk')) :
            node_path_1.default.isAbsolute(spec.folder) ? spec.folder :
                node_path_1.default.join(cwd, spec.folder);
        const given = {
            origin: (0, identity_1.normalOrigin)(spec.origin),
            publisher: spec.publisher,
            repo: spec.repo,
        };
        const problem = (0, identity_1.identityProblem)(given);
        if (null != problem) {
            throw new Error(problem);
        }
        const have = (0, identity_1.declared)(fs, folder);
        spec.overlay = (0, identity_1.overlay)(given, have);
        spec.origin = given.origin ?? have.origin ?? identity_1.DEFAULT_ORIGIN;
        const need = {
            folder,
            def: defGiven ? spec.def : undefined,
            dryrun,
            install: spec.install,
            target: spec.target,
            feature: spec.feature,
            npm: null == opts.npm ? npmRuns : undefined,
        };
        const unmet = (0, finish_1.prerequisites)(need, fs);
        if (0 < unmet.length) {
            throw new Error(unmet.join('\n') + '\nNothing was written.');
        }
        for (const note of (0, finish_1.advice)(need)) {
            log.warn({ point: 'generate-prerequisite', note });
        }
        const fresh = !fs.existsSync(folder) || 0 === fs.readdirSync(folder).length;
        const before = (0, finish_1.installedItems)(folder, fs);
        // A dry run must not touch the filesystem — logCreate() mkdir's
        // <folder>/.sdk/log and appends to create.log, which created a real
        // directory tree for a run that is supposed to write nothing.
        if (!dryrun) {
            logCreate(folder);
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
        };
        const model = {
            name,
            project_name: name,
            project_kind: spec.project,
            year: new Date().getFullYear(),
            create_version: package_json_1.default.version
        };
        names(model, model.name);
        names(model, model.name, 'project_name');
        log.debug({
            point: 'generate-jostraca',
            jostraca: jopts,
            note: JSON.stringify(jopts, null, 2)
        });
        const kept = new Set([...(rootModule.KEPT ?? []), ...(rootModule.SEEDS ?? [])]
            .map((rel) => SDK_FOLDER + '/' + rel));
        const manage = (rel) => !kept.has(rel) &&
            !rel.startsWith(SDK_FOLDER + '/def/') && !rel.startsWith(SDK_FOLDER + '/log/') &&
            !rel.split('/').includes('.jostraca') && !rel.endsWith('.aon');
        const keyed = new Set((rootModule.KEYED ?? [])
            .map((rel) => SDK_FOLDER + '/' + rel));
        const record = (0, scaffold_record_1.readScaffold)(fs, folder);
        const jres = await (0, copymerge_1.withCopyMerge)({
            fs,
            folder,
            log,
            mode: (0, scaffold_record_1.scaffoldMode)(fs, folder),
            what: 'create-sdkgen ' + name,
            force: !!spec.force,
            keep: !!spec.keep,
            dryrun,
            manage,
            keyed: (rel) => keyed.has(rel),
            recorded: (rel) => record[rel],
            fingerprint: scaffold_record_1.fingerprint,
            basedir: scaffold_record_1.SCAFFOLD_BASE,
            conflictdir: scaffold_record_1.SCAFFOLD_CONFLICT,
            versions: copymerge_1.gitVersions,
        }, async (gfs) => {
            const res = await jostraca.generate({ ...jopts, fs: () => gfs }, () => CreateRoot({ model, spec }));
            if (!dryrun) {
                (0, scaffold_record_1.recordScaffold)(gfs, folder, res, package_json_1.default.version, manage, record);
            }
            return res;
        });
        (0, util_1.showChanges)(jopts.log, 'generate-result', jres, process.cwd());
        if (spec.dryrun || !spec.install) {
            log.info({ point: 'generate-install', note: 'skipping npm install' });
        }
        if (!spec.dryrun) {
            await (0, finish_1.finish)(folder, fresh, (0, finish_1.steps)(!!spec.install, spec.target ?? [], spec.feature ?? []), opts.npm ?? ((args, cwd) => {
                log.info({ point: 'generate-npm', note: 'npm ' + args.join(' ') + ' in ' + cwd });
                return runNpm(args, { cwd, env: npmEnv(), stdio: 'inherit' });
            }));
            const refresh = fresh ? undefined :
                (0, finish_1.refreshNote)(folder, before, (0, finish_1.pinsOf)(folder, fs), !!spec.install);
            if (null != refresh) {
                log.warn({ point: 'generate-refresh', note: refresh });
            }
        }
        log.info({ point: 'generate-end' });
    }
    function resolveProjectFolder(spec) {
        let projectFolder = spec.project;
        if (node_path_1.default.isAbsolute(projectFolder)) {
            return projectFolder;
        }
        projectFolder = node_path_1.default.resolve(node_path_1.default.join(__dirname, 'project', spec.project));
        if (!fs.existsSync(projectFolder)) {
            projectFolder = spec.project;
        }
        return projectFolder;
    }
    function escapeShellArg(arg) {
        // If arg contains no special characters, return as-is
        if (/^[~a-zA-Z0-9_\-\.\/]+$/.test(arg)) {
            return arg;
        }
        // Otherwise, wrap in single quotes and escape any single quotes
        return "'" + arg.replace(/'/g, "'\\''") + "'";
    }
    function logCreate(folder) {
        try {
            const logFolder = node_path_1.default.join(folder, SDK_FOLDER, 'log');
            if (!fs.existsSync(logFolder)) {
                fs.mkdirSync(logFolder, { recursive: true });
            }
            const now = new Date();
            const utcTimestamp = '[' + now.toISOString() + ']';
            const timezoneName = Intl.DateTimeFormat().resolvedOptions().timeZone;
            const localISOString = now.getFullYear() + '-' +
                String(now.getMonth() + 1).padStart(2, '0') + '-' +
                String(now.getDate()).padStart(2, '0') + 'T' +
                String(now.getHours()).padStart(2, '0') + ':' +
                String(now.getMinutes()).padStart(2, '0') + ':' +
                String(now.getSeconds()).padStart(2, '0') + '.' +
                String(now.getMilliseconds()).padStart(3, '0');
            const localTimestamp = timezoneName + '=' + localISOString;
            const homeDir = Os.homedir();
            const command = process.argv
                .map(arg => arg.replace(homeDir, '~'))
                .map(escapeShellArg)
                .join(' ');
            const logLine = `${utcTimestamp}  ${localTimestamp}  CREATE  ${command}\n`;
            const logFile = node_path_1.default.join(logFolder, 'create.log');
            fs.appendFileSync(logFile, logLine, 'utf8');
        }
        catch (err) {
            log.debug({ point: 'logCreate-error', err });
        }
    }
    return {
        generate,
    };
}
const HOST = {
    platform: process.platform,
    env: process.env,
    execPath: process.execPath,
    exists: (path) => Fs.existsSync(path),
};
const NPM_CLI_RE = /[\\/]npm-cli\.js$/;
const CMD_UNSAFE_RE = /["%\r\n]/;
// On Windows npm is npm.cmd, which spawn cannot find without a shell and
// refuses to run without one, so npm's own script runs on this node instead.
function npmLaunch(args, host = HOST) {
    if ('win32' !== host.platform) {
        return { command: 'npm', args };
    }
    const bundled = node_path_1.default.win32.join(node_path_1.default.win32.dirname(host.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    const cli = [host.env.npm_execpath, bundled]
        .find((file) => null != file && NPM_CLI_RE.test(file) && host.exists(file));
    if (null != cli) {
        return { command: host.execPath, args: [cli, ...args] };
    }
    // A command string, so cmd.exe sees each argument quoted, and only quoted.
    const unsafe = args.find((arg) => CMD_UNSAFE_RE.test(arg));
    if (null != unsafe) {
        throw new Error(`Cannot pass ${JSON.stringify(unsafe)} to npm.cmd through cmd.exe.`);
    }
    return {
        command: ['npm.cmd', ...args.map((arg) => '"' + arg + '"')].join(' '),
        args: [],
        shell: true,
    };
}
// The child resolves `node` to this one. Windows spells the key `Path`, and a
// second spelling beside it would leave the choice to key order.
function npmEnv(host = HOST) {
    const win = 'win32' === host.platform;
    const P = win ? node_path_1.default.win32 : node_path_1.default.posix;
    const key = (win ?
        Object.keys(host.env).find((name) => 'PATH' === name.toUpperCase()) :
        undefined) ?? 'PATH';
    const dirs = [P.dirname(host.execPath), host.env[key]].filter(Boolean);
    return { ...host.env, [key]: dirs.join(P.delimiter) };
}
// Run `npm <args>` to completion, rejecting on spawn error or non-zero exit.
function runNpm(args, spawn_opts) {
    return new Promise((resolve, reject) => {
        const launch = npmLaunch(args);
        const child = (0, child_process_1.spawn)(launch.command, launch.args, launch.shell ? { ...spawn_opts, shell: true } : spawn_opts);
        child.on('error', (err) => reject(new Error(`Failed to start npm: ${err.message}`)));
        child.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(`npm ${args.join(' ')} exited with code ${code}`));
            }
            else {
                resolve(null);
            }
        });
    });
}
function npmRuns() {
    try {
        const launch = npmLaunch(['--version']);
        const run = (0, child_process_1.spawnSync)(launch.command, launch.args, { env: npmEnv(), stdio: 'ignore', shell: !!launch.shell });
        return 0 === run.status;
    }
    catch (err) {
        return false;
    }
}
//# sourceMappingURL=create-sdkgen.js.map
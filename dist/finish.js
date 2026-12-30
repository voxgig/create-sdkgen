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
exports.advice = advice;
exports.defProblem = defProblem;
exports.finish = finish;
exports.floorOf = floorOf;
exports.installedItems = installedItems;
exports.pinsOf = pinsOf;
exports.prerequisites = prerequisites;
exports.refreshNote = refreshNote;
exports.steps = steps;
const Fs = __importStar(require("node:fs"));
const Os = __importStar(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const SDK = '.sdk';
// Build output and dependencies: a step that rolls back leaves them alone,
// as it does a symbolic link, wherever it is.
const UNSTAGED = ['node_modules', 'dist', 'dist-test'];
function floorOf(range) {
    const found = /^\s*>=\s*(\d+)/.exec(range ?? '');
    return null == found ? undefined : Number(found[1]);
}
// The Node major the toolchain declares, read from this package's own
// copy of aontu, which the scaffold's .sdk installs too.
function toolchainFloor() {
    try {
        return floorOf(require('aontu/package.json').engines?.node);
    }
    catch (err) {
        return undefined;
    }
}
// A line that is more than a YAML comment, which is what apidef counts as
// content.
const HAS_CONTENT = /^\s*[^#\s]/m;
// `openapi` or `swagger` written as a key, at any depth.
const NAMES_VERSION = /(?:openapi|swagger)["'`]?\s*:/;
// The file names that apidef reads as a GraphQL schema, which names no version.
const NAMES_GRAPHQL = /\.(?:graphqls?|gql|graphql\.json)$/i;
// Refuses only what apidef refuses too. apidef reads a definition leniently
// (a byte-order mark, a trailing comma, flow YAML), so text that is not
// strict JSON passes when it names a version key anywhere.
function defProblem(def, fs = Fs) {
    let source;
    try {
        if (!fs.statSync(def).isFile()) {
            return `The definition ${def} is not a file.`;
        }
        source = String(fs.readFileSync(def, 'utf8'));
    }
    catch (err) {
        return `The definition ${def} cannot be read: ${err.message}`;
    }
    const text = 0xFEFF === source.charCodeAt(0) ? source.slice(1) : source;
    if (!HAS_CONTENT.test(text)) {
        return `The definition ${def} is empty.`;
    }
    if (NAMES_GRAPHQL.test(def)) {
        return undefined;
    }
    const unnamed = `The definition ${def} names no openapi or swagger version.`;
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch (err) {
        return NAMES_VERSION.test(text) ? undefined : unnamed;
    }
    return parsed?.openapi || parsed?.swagger ? undefined : unnamed;
}
function writable(path, fs = Fs) {
    let at = node_path_1.default.resolve(path);
    while (!fs.existsSync(at) && node_path_1.default.dirname(at) !== at) {
        at = node_path_1.default.dirname(at);
    }
    try {
        if (!fs.statSync(at).isDirectory()) {
            return `The output folder ${path} cannot be made: ${at} is not a folder.`;
        }
        fs.accessSync(at, Fs.constants.W_OK);
        return undefined;
    }
    catch (err) {
        return `The output folder ${path} cannot be written: ${err.message}`;
    }
}
function runsNpm(need) {
    return !need.dryrun && (!!need.install ||
        0 < (need.target ?? []).length + (need.feature ?? []).length);
}
// Every check runs before the scaffold writes a file, so a run that cannot
// finish leaves nothing behind.
function prerequisites(need, fs = Fs) {
    const found = [];
    const add = (problem) => null == problem || found.push(problem);
    add(writable(need.folder, fs));
    if (null != need.def && '' !== need.def) {
        add(defProblem(need.def, fs));
    }
    if (!runsNpm(need)) {
        return found;
    }
    if (null != need.npm && !need.npm()) {
        found.push('npm cannot be run, and the project toolchain is installed with it.');
    }
    const adds = [
        (need.target ?? []).length ? '--target' : '',
        (need.feature ?? []).length ? '--feature' : '',
    ].filter(Boolean);
    const modules = node_path_1.default.join(need.folder, SDK, 'node_modules');
    if (!need.install && 0 < adds.length && !fs.existsSync(modules)) {
        found.push(`${adds.join(' / ')} needs the project toolchain, but ${modules} does not exist ` +
            '(--no-install was given). Re-run without --no-install, or run ' +
            '`npm install` in ' + node_path_1.default.join(need.folder, SDK) + ' first.');
    }
    return found;
}
// What may stop a later step and is not refused: the toolchain declares a
// Node floor that nothing enforces, and it has run on older releases.
function advice(need) {
    const node = need.node ?? process.versions.node;
    const floor = need.floor ?? toolchainFloor();
    return runsNpm(need) && null != floor && Number(node.split('.')[0]) < floor ?
        [`The project toolchain declares Node ${floor} or later, and this is Node ${node}: ` +
                'the install or an add may fail.'] : [];
}
// Where a standard project's indexed items come from. The scaffold pins both
// packages, and moving a pin leaves the copies their adds made unchanged.
const SUPPLIER = {
    target: '@voxgig/sdkgen',
    feature: '@voxgig/sdkgen',
    edition: '@voxgig/docgen',
};
const INCLUDE = /^\s*@\s*(["'`])(.+?)\1/gm;
function readText(path, fs) {
    try {
        return String(fs.readFileSync(path, 'utf8'));
    }
    catch (err) {
        return undefined;
    }
}
function pinsOf(folder, fs = Fs) {
    let manifest;
    try {
        manifest = JSON.parse(readText(node_path_1.default.join(folder, SDK, 'package.json'), fs) ?? '{}');
    }
    catch (err) {
        manifest = {};
    }
    return Object.fromEntries([...new Set(Object.values(SUPPLIER))].map((name) => [name, manifest?.devDependencies?.[name] ?? manifest?.dependencies?.[name]]));
}
// An add records the package an item came from as a line of its model file.
function suppliedBy(text, name) {
    return text.split('\n').some((line) => line.trim() === "package: '" + name + "'");
}
function installedItems(folder, fs = Fs) {
    const model = node_path_1.default.join(folder, SDK, 'model');
    const kinds = Object.keys(SUPPLIER).filter((kind) => ['.aontu', '.aon'].some((ext) => [...(readText(node_path_1.default.join(model, kind, kind + '-index' + ext), fs) ?? '').matchAll(INCLUDE)]
        .some((include) => !include[2].startsWith('@') &&
        suppliedBy(readText(node_path_1.default.join(model, kind, include[2]), fs) ?? '', SUPPLIER[kind]))));
    return { kinds, pins: pinsOf(folder, fs) };
}
function listed(words) {
    return 1 === words.length ? words[0] :
        words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
}
function refreshNote(folder, before, pins, install) {
    if (0 === before.kinds.length) {
        return undefined;
    }
    const packages = [...new Set(before.kinds.map((kind) => SUPPLIER[kind]))];
    const moved = packages
        .filter((name) => null != before.pins[name] && null != pins[name] && before.pins[name] !== pins[name])
        .map((name) => name + ' from ' + before.pins[name] + ' to ' + pins[name]);
    return [
        (0 < moved.length ? 'The scaffold moved ' + listed(moved) + '. ' : '') +
            'The ' + listed(before.kinds.map((kind) => kind + 's')) +
            ' this project installed are still the copies made when each was added. ' +
            'Refresh them before you generate:',
        '  ' + [
            'cd ' + JSON.stringify(node_path_1.default.join(folder, SDK)),
            ...(install ? [] : ['npm install']),
            'npx voxgig-sdkgen package update ' + packages.join(',') + ' --no-fetch',
            'npm run generate',
        ].join(' && '),
        '`npx voxgig-sdkgen doctor` lists any copy that still differs. A package the ' +
            'project added itself, such as a language pack, keeps its version: ' +
            '`npx voxgig-sdkgen package list` names each one.',
    ].join('\n');
}
function steps(install, target, feature) {
    return [
        ...(install ? [{ label: 'npm install', args: ['install'], staged: false }] : []),
        ...target.map((name) => ({ label: 'target ' + name, args: ['run', 'add-target', name], staged: true })),
        ...feature.map((name) => ({ label: 'feature ' + name, args: ['run', 'add-feature', name], staged: true })),
    ];
}
function files(root, rel = '') {
    const dir = node_path_1.default.join(root, rel);
    if (!Fs.existsSync(dir)) {
        return [];
    }
    return Fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const sub = '' === rel ? entry.name : rel + '/' + entry.name;
        if (('' === rel && UNSTAGED.includes(entry.name)) || entry.isSymbolicLink()) {
            return [];
        }
        return entry.isDirectory() ? files(root, sub) : [sub];
    });
}
// A copy of .sdk, less its dependencies and build output, put back exactly
// when the step after it fails.
function stage(sdk) {
    const copy = Fs.mkdtempSync(node_path_1.default.join(Os.tmpdir(), 'create-sdkgen-stage-'));
    const before = files(sdk);
    for (const rel of before) {
        Fs.mkdirSync(node_path_1.default.dirname(node_path_1.default.join(copy, rel)), { recursive: true });
        Fs.copyFileSync(node_path_1.default.join(sdk, rel), node_path_1.default.join(copy, rel));
    }
    return {
        restore() {
            const kept = new Set(before);
            for (const rel of files(sdk).filter((rel) => !kept.has(rel))) {
                Fs.rmSync(node_path_1.default.join(sdk, rel), { force: true });
                let dir = node_path_1.default.dirname(rel);
                while ('.' !== dir && 0 === Fs.readdirSync(node_path_1.default.join(sdk, dir)).length) {
                    Fs.rmdirSync(node_path_1.default.join(sdk, dir));
                    dir = node_path_1.default.dirname(dir);
                }
            }
            for (const rel of before) {
                Fs.mkdirSync(node_path_1.default.dirname(node_path_1.default.join(sdk, rel)), { recursive: true });
                Fs.copyFileSync(node_path_1.default.join(copy, rel), node_path_1.default.join(sdk, rel));
            }
        },
        drop() {
            Fs.rmSync(copy, { recursive: true, force: true });
        },
    };
}
function finishCommand(sdk, left) {
    const target = left.filter((step) => 'add-target' === step.args[1]).map((step) => step.args[2]);
    const feature = left.filter((step) => 'add-feature' === step.args[1]).map((step) => step.args[2]);
    return ['cd ' + JSON.stringify(sdk),
        ...(left.some((step) => 'install' === step.args[0]) ? ['npm install'] : []),
        ...(0 < target.length ? ['npm run add-target ' + target.join(',')] : []),
        ...(0 < feature.length ? ['npm run add-feature ' + feature.join(',')] : []),
    ].join(' && ');
}
function report(err, folder, fresh, done, failed, left) {
    const sdk = node_path_1.default.join(folder, SDK);
    const lines = [
        String(err?.message ?? err),
        'The scaffold of ' + folder + ' stopped at ' + failed.label + '.',
        '  Done: ' + ['the scaffold files', ...done].join(', ') + '.',
        '  Not done: ' + left.map((step) => step.label).join(', ') + '.',
        ...(failed.staged ?
            ['  ' + failed.label + ' was rolled back, so nothing of it is registered.'] : []),
        'To finish, run the same command again, or:',
        '  ' + finishCommand(sdk, left),
        fresh ?
            'To undo, remove the folder this run created: rm -rf ' + JSON.stringify(folder) :
            'To undo, restore the project from version control, as in: git -C ' +
                JSON.stringify(folder) + ' restore . && git -C ' + JSON.stringify(folder) + ' status',
    ];
    const out = new Error(lines.join('\n'));
    out.cause = err;
    return out;
}
// Runs the steps after the scaffold files are written, one at a time. A step
// that fails stops the rest and is reported with what remains.
async function finish(folder, fresh, todo, npm) {
    const sdk = node_path_1.default.join(folder, SDK);
    const done = [];
    for (let i = 0; i < todo.length; i++) {
        const step = todo[i];
        const staged = step.staged ? stage(sdk) : null;
        try {
            await npm(step.args, sdk);
        }
        catch (err) {
            staged?.restore();
            throw report(err, folder, fresh, done, step, todo.slice(i));
        }
        finally {
            staged?.drop();
        }
        done.push(step.label);
    }
}
//# sourceMappingURL=finish.js.map
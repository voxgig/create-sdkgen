"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_ORIGIN = void 0;
exports.askIdentity = askIdentity;
exports.declared = declared;
exports.defaultRepo = defaultRepo;
exports.identityProblem = identityProblem;
exports.normalOrigin = normalOrigin;
exports.overlay = overlay;
const node_path_1 = __importDefault(require("node:path"));
const aontu_1 = require("aontu");
const DEFAULT_ORIGIN = 'voxgig-sdk';
exports.DEFAULT_ORIGIN = DEFAULT_ORIGIN;
const DEFAULT_PUBLISHER = 'Voxgig';
const PUBLISHER_KEYS = ['name', 'url', 'security'];
const SDK_MODEL = ['.sdk', 'model', 'sdk.aontu'];
const SDK_MODEL_AON = ['.sdk', 'model', 'sdk.aon'];
const PROJECT_MODEL = ['.sdk', 'model', 'project.aontu'];
const ORIGIN_RE = /^[a-z0-9][a-z0-9._-]*$/;
const URL_RE = /^https?:\/\/\S+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REPO_RE = /^[\w.-]+(\/[\w.-]+)+$/;
function sdkName(name) {
    return name.endsWith('-sdk') ? name : name + '-sdk';
}
function defaultRepo(origin, name) {
    return origin + '/' + sdkName(name);
}
function originProblem(origin) {
    return ORIGIN_RE.test(origin) ? undefined :
        `The package scope "${origin}" is not an npm scope: lowercase letters, ` +
            'digits, dots, dashes and underscores, as in acme-sdk.';
}
function urlProblem(url) {
    return '' === url || URL_RE.test(url) ? undefined :
        `The publisher URL "${url}" is not an http or https URL.`;
}
function securityProblem(security) {
    return '' === security || EMAIL_RE.test(security) || URL_RE.test(security) ? undefined :
        `The security contact "${security}" is neither an email address nor an http or https URL.`;
}
function repoProblem(repo) {
    return '' === repo || REPO_RE.test(repo) ? undefined :
        `The repository "${repo}" is not a path such as acme/acme-sdk.`;
}
function identityProblem(id) {
    return [
        null == id.origin ? undefined : originProblem(id.origin),
        urlProblem(id.publisher?.url ?? ''),
        securityProblem(id.publisher?.security ?? ''),
        repoProblem(id.repo ?? ''),
    ].find((problem) => null != problem);
}
// A leading @ is how a scope is often written; the model holds it bare.
function normalOrigin(origin) {
    return null == origin ? undefined : origin.trim().replace(/^@/, '');
}
function read(fs, folder, rel) {
    const path = node_path_1.default.join(folder, ...rel);
    return fs.existsSync(path) ? String(fs.readFileSync(path, 'utf8')) : null;
}
// What the project already says about itself, read without building the
// model: `origin` from sdk.aontu, the rest from the project overlay.
function declared(fs, folder) {
    const sdk = read(fs, folder, SDK_MODEL) ?? read(fs, folder, SDK_MODEL_AON);
    const project = read(fs, folder, PROJECT_MODEL);
    const found = {
        project: null != sdk,
        origin: sdk?.match(/^origin:\s*['"]([^'"]*)['"]/m)?.[1],
        publisher: {},
    };
    if (null == project) {
        return found;
    }
    const errs = [];
    let kit;
    try {
        kit = new aontu_1.Aontu().generate(project, { errs })?.main?.kit;
    }
    catch (err) {
        errs.push(err);
    }
    if (0 < errs.length) {
        // Unreadable alone: count anything it names as declared, so nothing is
        // asked for or written over it.
        const text = project.replace(/#.*$/gm, '');
        if (/\bpublisher\s*:/.test(text)) {
            PUBLISHER_KEYS.forEach((key) => found.publisher[key] = '');
        }
        if (/\brepo\s*:/.test(text)) {
            found.repo = '';
        }
        return found;
    }
    for (const key of PUBLISHER_KEYS) {
        if ('string' === typeof kit?.publisher?.[key]) {
            found.publisher[key] = kit.publisher[key];
        }
    }
    if ('string' === typeof kit?.repo?.path) {
        found.repo = kit.repo.path;
    }
    return found;
}
// The overlay text for what the project does not declare yet. A field the
// project declares with another value is refused, since the overlay is the
// project's own file.
function overlay(given, have) {
    const problems = [];
    const publisher = [];
    for (const key of PUBLISHER_KEYS) {
        const value = given.publisher?.[key];
        if (null == value || '' === value) {
            continue;
        }
        const held = have.publisher[key];
        if (null == held) {
            publisher.push([key, value]);
        }
        else if (held !== value) {
            problems.push(`main.kit.publisher.${key} is "${held}"`);
        }
    }
    let repo;
    if (null != given.repo && '' !== given.repo) {
        if (null == have.repo) {
            repo = given.repo;
        }
        else if (have.repo !== given.repo) {
            problems.push(`main.kit.repo.path is "${have.repo}"`);
        }
    }
    if (0 < problems.length) {
        throw new Error('The project already declares ' + problems.join(' and ') +
            ' in ' + PROJECT_MODEL.join('/') + '. Change it there, or leave the option out.');
    }
    const lines = [];
    if (0 < publisher.length) {
        lines.push('main: kit: publisher: {', ...publisher.map(([key, value]) => '  ' + key + ': ' + JSON.stringify(value)), '}');
    }
    if (null != repo) {
        lines.push('main: kit: repo: path: ' + JSON.stringify(repo));
    }
    return 0 === lines.length ? '' :
        '\n# Who publishes this SDK, and where its repository is.\n' + lines.join('\n') + '\n';
}
async function askFor(ask, text, def, problem) {
    for (;;) {
        const answer = (await ask.question(text + ' (' + ('' === def ? 'none' : def) + '): ')).trim();
        const value = '' === answer ? def : answer;
        const found = problem(value);
        if (null == found) {
            return value;
        }
        ask.say(found);
    }
}
// Asks only for what no option gave. An answer equal to the default is
// returned as absent, so a project that takes every default is written as
// one scaffolded without the questions.
async function askIdentity(ask, name, given) {
    const origin = given.origin ?? normalOrigin(await askFor(ask, 'Package scope, the npm scope and registry prefix', DEFAULT_ORIGIN, (answer) => originProblem(normalOrigin(answer))));
    const publisher = { ...given.publisher };
    if (null == publisher.name) {
        const answer = await askFor(ask, 'Publisher name', DEFAULT_PUBLISHER, () => undefined);
        publisher.name = DEFAULT_PUBLISHER === answer ? '' : answer;
    }
    if ('' !== publisher.name) {
        if (null == publisher.url) {
            publisher.url = await askFor(ask, 'Publisher URL', '', urlProblem);
        }
        if (null == publisher.security) {
            publisher.security = await askFor(ask, 'Security contact, an email address or URL', '', securityProblem);
        }
    }
    let repo = given.repo;
    if (null == repo) {
        const def = defaultRepo(origin, name);
        const answer = await askFor(ask, 'Repository', def, repoProblem);
        repo = def === answer ? undefined : answer;
    }
    return {
        origin: DEFAULT_ORIGIN === origin && null == given.origin ? undefined : origin,
        publisher: Object.fromEntries(Object.entries(publisher)
            .filter(([, value]) => null != value && '' !== value)),
        repo,
    };
}
//# sourceMappingURL=identity.js.map
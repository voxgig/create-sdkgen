"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SEEDS = exports.KEYED = exports.KEPT = exports.CreateRoot = void 0;
exports.sanitizeDefName = sanitizeDefName;
const node_path_1 = __importDefault(require("node:path"));
const jostraca_1 = require("jostraca");
const ModelSdk_1 = require("./ModelSdk");
const migrate_1 = require("./migrate");
const keymerge_1 = require("../../keymerge");
const GITIGNORE_TOP = `# Local config / secrets
*.local.*
*.local

# Dependencies (no trailing slash: also ignores node_modules SYMLINKS, e.g.
# ts/node_modules -> shared tree, which a dir-only rule leaves tracked)
node_modules

# Logs
*.log
logs/

# OS
.DS_Store

# Editor
*~
*.swp
`;
const GITIGNORE_SDK = `# Local config / secrets
*.local.*
*.local

# Dependencies (no trailing slash: also ignores node_modules SYMLINKS, e.g.
# .sdk/node_modules -> shared tree, which a dir-only rule leaves tracked)
node_modules

# Build output
dist/
dist-test/
*.tsbuildinfo

# Generated logs. Not log/ itself: it holds sdkgen's copy record
# (log/copies.jsonl), which belongs in the repository.
*.log

# OS
.DS_Store
`;
const PROJECT_FILE = 'project.aontu';
const PROJECT_STUB = `# Project overlay — YOURS. The scaffold creates this file once and never
# overwrites it.
#
# Most of model/ is toolchain-derived and is deliberately regenerated so that
# toolchain fixes propagate; this file, the guide, and the target, feature and
# edition indexes are kept. Put anything here that is a decision about THIS
# project rather than a fact about the API.
#
# Included LAST by sdk.aontu, after target/target-index.aontu, because a key
# under main.kit.target.<t> can only refine a target that has already been
# defined. Declared earlier, the model build fails with "Cannot unify value:
# nil with value: string / key ext value was: nil", which names nothing that
# would lead you here.
#
# The release version each generated manifest declares (package.json,
# pyproject.toml, the gemspec, the rockspec) and that the port Makefiles tag:
#
#   main: kit: target: ts: publish: version: '1.2.3'
#
# Per target, because ports publish to different registries on different
# clocks. Set every target to the same value for a lockstep repo.
#
# A published package name that does not follow the derivation:
#
#   main: kit: target: ts: publish: registry: package: '@scope/name'
#
# How an add, or a re-scaffold, treats a file in .sdk the project changed:
# merged with the update (the default), or overwritten, for a project
# regenerated in full from the toolchain:
#
#   main: kit: copies: 'overwrite'
`;
const TEXT_FILE = 'text.aontu';
const TEXT_STUB = `# README wording — YOURS. The scaffold creates this file once and never
# overwrites it.
#
# A slot set here words the generated README files over the same slot of
# main.kit.info, where apidef puts the spec's metadata. A slot left out keeps
# the spec's wording. Text edited into a generated README is lost on the next
# generate; text here is not.
#
#   main: kit: text: {
#     tagline: 'Payments, invoices and refunds from TypeScript, Go and Python.'
#     summary: 'Acme Pay is a payments API for marketplaces.'
#     entity_desc: { invoice: 'A bill sent to a customer.' }
#   }
#
# The slots are title, summary, website, tagline, about_md, homepage,
# docs_url, meta_source and entity_desc. Any other key fails the model build.
`;
const GUIDE_FILE = 'guide.aontu';
const GUIDE_REL = ['model', 'guide', GUIDE_FILE];
const INDEX_KINDS = ['target', 'feature', 'edition'];
const indexFile = (kind) => kind + '-index.aontu';
// Written back from the project rather than from the template.
const KEPT = [
    ['model', PROJECT_FILE],
    ['model', TEXT_FILE],
    GUIDE_REL,
    ...INDEX_KINDS.map((kind) => ['model', kind, indexFile(kind)]),
].map((rel) => rel.join('/'));
exports.KEPT = KEPT;
// Merged by key, since npm rewrites the whole file when it saves a dependency.
const MANIFEST = 'package.json';
const KEYED = [MANIFEST];
exports.KEYED = KEYED;
// Starting points that apidef or the model build rewrites, so a difference
// is the build's, not the project's: a re-scaffold overwrites them.
const SEEDS = [
    'model/api/api-info.aontu',
    'model/entity/entity-index.aontu',
    'model/flow/flow-index.aontu',
    'test/.model-config/model-config.json',
    'test/test.json',
];
exports.SEEDS = SEEDS;
function mergeGuide(existing, template) {
    if (null == existing) {
        return template;
    }
    const isInclude = (line) => line.trim().startsWith('@');
    const key = (line) => line.trim().replace(/^@"\.\//, '@"');
    // A guide that names an include without having it excludes that file, as a
    // hand-written guide replacing base-guide.aontu does.
    const named = (line) => existing.includes(node_path_1.default.basename(line.replace(/^@"|"$/g, '')));
    const have = new Set(existing.split('\n').map(key));
    const missing = template.split('\n')
        .filter(isInclude)
        .map((line) => line.trim())
        .filter((line) => !have.has(key(line)) && !named(line));
    if (0 === missing.length) {
        return existing;
    }
    return missing.join('\n') + '\n\n' + existing;
}
function sanitizeDefName(filename) {
    const clean = filename
        .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/['’"]/g, '')
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        // yu-gi-oh!_0.1.0.json would otherwise keep the '!' as a dangling '-'
        // before the version separator: yu-gi-oh-_0.1.0.json.
        .replace(/-+([._])/g, '$1')
        .replace(/([._])-+/g, '$1')
        .replace(/^-|-$/g, '');
    return '' === clean ? 'openapi.yml' : clean;
}
const CreateRoot = (0, jostraca_1.cmp)(function CreateRoot(props) {
    const { ctx$, ctx$: { folder }, spec, model } = props;
    const fs = ctx$.fs();
    model.const = { name: model.name };
    (0, jostraca_1.names)(model.const, model.name);
    model.const.year = new Date().getFullYear();
    model.const.License = 'MIT';
    ctx$.model = model;
    (0, jostraca_1.Project)({ folder }, () => {
        const from = node_path_1.default.resolve(node_path_1.default.join(__dirname, '..', '..', '..', 'project', 'standard'));
        const guideExclude = [spec.sdk_folder, ...GUIDE_REL].join('/');
        const indexExclude = INDEX_KINDS.map((kind) => [spec.sdk_folder, 'model', kind, indexFile(kind)].join('/'));
        const manifestExclude = [spec.sdk_folder, MANIFEST].join('/');
        // The project's own definition README records where its spec came from.
        const defReadme = [spec.sdk_folder, 'def', 'README.md'].join('/');
        const defExclude = fs.existsSync(node_path_1.default.join(folder, defReadme)) ? [defReadme] : [];
        (0, jostraca_1.Copy)({
            from,
            exclude: [/\.fragment\./, guideExclude, ...indexExclude, manifestExclude, ...defExclude,
                /^\.sdk\/admin\/.*\.sh$/]
        });
        (0, jostraca_1.File)({ name: '.gitignore' }, () => {
            (0, jostraca_1.Content)(GITIGNORE_TOP);
        });
        const origdef = spec.def;
        const projdef = sanitizeDefName(node_path_1.default.basename(origdef));
        spec.def = projdef;
        (0, jostraca_1.Folder)({ name: spec.sdk_folder }, () => {
            // Before anything reads the project's own files, so a project from the
            // .aon era is read under the names it now has.
            if (!spec.dryrun) {
                const sdk = node_path_1.default.join(folder, spec.sdk_folder);
                (0, migrate_1.migrateToAontu)(fs, sdk, (0, migrate_1.scaffoldFiles)(fs, node_path_1.default.join(from, spec.sdk_folder), KEPT), (file, note) => ctx$.log.warn({
                    point: 'migrate-aontu', file: node_path_1.default.join(sdk, file), note: file + ': ' + note,
                }));
            }
            (0, jostraca_1.Folder)({ name: 'admin' }, () => {
                const admin = node_path_1.default.join(from, spec.sdk_folder, 'admin');
                // bash fails on a CRLF line ending, which a Windows checkout gives.
                for (const name of fs.readdirSync(admin).filter((name) => name.endsWith('.sh')).sort()) {
                    (0, jostraca_1.File)({ name, mode: 0o755 }, () => (0, jostraca_1.Content)(fs.readFileSync(node_path_1.default.join(admin, name), 'utf8').replace(/\r\n/g, '\n')));
                }
            });
            (0, jostraca_1.File)({ name: '.gitignore' }, () => {
                (0, jostraca_1.Content)(GITIGNORE_SDK);
            });
            // A key only the project's package.json has stays, such as a pack npm saved there.
            const manifestPath = node_path_1.default.join(folder, spec.sdk_folder, MANIFEST);
            const manifest = (0, jostraca_1.template)(fs.readFileSync(node_path_1.default.join(from, spec.sdk_folder, MANIFEST), 'utf8'), ctx$.model);
            (0, jostraca_1.File)({ name: MANIFEST }, () => {
                (0, jostraca_1.Content)({
                    raw: true,
                    src: (0, keymerge_1.carryKeys)(manifest, fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : null),
                });
            });
            (0, jostraca_1.Folder)({ name: 'def' }, () => {
                if (fs.existsSync(origdef)) {
                    (0, jostraca_1.Copy)({ from: origdef, to: projdef });
                }
                else {
                    (0, jostraca_1.File)({ name: projdef }, () => {
                        (0, jostraca_1.Content)('# OpenAPI Definition');
                    });
                }
            });
            (0, jostraca_1.Folder)({ name: 'model' }, () => {
                (0, ModelSdk_1.ModelSdk)({ spec });
                // The project overlay, created once. An existing one is re-emitted
                // unchanged rather than skipped, so the write is a no-op instead of a
                // special case in the component tree.
                const projectPath = node_path_1.default.join(folder, spec.sdk_folder, 'model', PROJECT_FILE);
                const existingProject = fs.existsSync(projectPath) ? fs.readFileSync(projectPath, 'utf8') : null;
                (0, jostraca_1.File)({ name: PROJECT_FILE }, () => {
                    (0, jostraca_1.Content)((null == existingProject ? PROJECT_STUB : existingProject) + (spec.overlay ?? ''));
                });
                const textPath = node_path_1.default.join(folder, spec.sdk_folder, 'model', TEXT_FILE);
                const existingText = fs.existsSync(textPath) ? fs.readFileSync(textPath, 'utf8') : null;
                (0, jostraca_1.File)({ name: TEXT_FILE }, () => {
                    (0, jostraca_1.Content)(null == existingText ? TEXT_STUB : existingText);
                });
                // `target add`, `feature add` and docgen register their items here, and
                // docgen bootstraps only once, so a reset index would lose them for good.
                for (const kind of INDEX_KINDS) {
                    (0, jostraca_1.Folder)({ name: kind }, () => {
                        const name = indexFile(kind);
                        const indexPath = node_path_1.default.join(folder, spec.sdk_folder, 'model', kind, name);
                        (0, jostraca_1.File)({ name }, () => {
                            (0, jostraca_1.Content)(fs.existsSync(indexPath) ?
                                fs.readFileSync(indexPath, 'utf8') :
                                fs.readFileSync(node_path_1.default.join(from, spec.sdk_folder, 'model', kind, name), 'utf8'));
                        });
                    });
                }
                // Re-emit the guide the Copy skipped, merged over whatever is already
                // there. On a fresh scaffold there is no existing file and this writes
                // the template unchanged; on a re-scaffold the user's overlay survives.
                (0, jostraca_1.Folder)({ name: 'guide' }, () => {
                    const guideTemplate = fs.readFileSync(node_path_1.default.join(from, spec.sdk_folder, ...GUIDE_REL), 'utf8');
                    const guidePath = node_path_1.default.join(folder, spec.sdk_folder, ...GUIDE_REL);
                    const existingGuide = fs.existsSync(guidePath) ? fs.readFileSync(guidePath, 'utf8') : null;
                    (0, jostraca_1.File)({ name: GUIDE_FILE }, () => {
                        (0, jostraca_1.Content)(mergeGuide(existingGuide, guideTemplate));
                    });
                });
            });
        });
    });
});
exports.CreateRoot = CreateRoot;
//# sourceMappingURL=CreateRoot.js.map
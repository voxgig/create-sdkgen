# AGENTS.md — build an SDK with @voxgig/sdkgen

## Temporary local tool development

Prefer local symlinks to sibling tool checkouts when developing or testing
unreleased Voxgig tools together. Link to the actual package root (for example,
`apidef/ts` or `sdkgen/ts`), build that checkout, and verify that the consumer
resolves the linked code. Use existing validator local-path options where
available.

Do not create or copy `.zip`, `.tgz`, or `npm pack` snapshots into SDK projects
or ad hoc `vendor/` folders just to use local changes. Keep temporary links in
ignored dependency directories; keep machine-specific paths and temporary
`file:` dependencies out of committed manifests and lockfiles. Shared builds
and CI should use published versions or explicitly check out and build the
required source revisions.

Archives are appropriate when testing package contents or installation from a
packed release. Put those artifacts in a temporary test directory and clean
up artifacts created by the test afterward; do not scatter them across repos.

This is the **starting point** for an AI agent (or human) building a new
multi-language client SDK from an OpenAPI spec, using the Voxgig SDK
Generator toolchain. `create-sdkgen` scaffolds the project; the rest of the
toolchain generates and tests the SDKs.

If you are here to **modify the generator itself** (templates, components,
language targets), you want [`@voxgig/sdkgen`'s AGENTS.md](https://github.com/voxgig/sdkgen/blob/main/AGENTS.md)
instead — this guide is about *consuming* the generator to produce an SDK.

## Status output from long-running work

Every transient task reports its status at least every 30 seconds, even if
the report is one line, with a percentage-complete estimate wherever one can
be computed (items done of items total, phases done of phases). That covers a
build, a test or validation run, a script, a background agent, and a wait on
CI or a release. It covers an agent's own updates to the person it works for
too: relay progress at the same cadence rather than going quiet until the
work is done. Silence longer than that cannot be told apart from a hang.

---

## Mental model

One source of truth — a **model** — drives everything. You edit the model;
every SDK is regenerated from it.

```
OpenAPI 3 spec  ──apidef──▶  model (.sdk/model/)         ──sdkgen──▶  ts/  py/  go/  php/  rb/  lua/  (+ go-cli, go-mcp)
   (your API)                (the source of truth you edit)             (generated SDK source — NEVER hand-edit)
```

- **`@voxgig/apidef`** parses your OpenAPI spec into the model (entities, ops, fields, types). See [apidef/AGENTS.md](https://github.com/voxgig/apidef/blob/main/AGENTS.md).
- **The model** (`.sdk/model/`, unified by `aontu`) is what you edit to shape the SDK. Every model file is `.aontu`, the only extension aontu reads (it refuses an include that names a `.aon` file): what apidef writes (entities, flows, API info, the guide), the scaffold's own files (`sdk.aontu`, `config.aontu`, `project.aontu`, `text.aontu`), and the target/feature/edition indexes and items that sdkgen and docgen write. A project from before the rename is migrated by re-scaffolding it (see "Re-scaffolding an existing project" below).
- **`@voxgig/sdkgen`** renders the model into idiomatic per-language SDK source via `jostraca`. See [sdkgen/AGENTS.md](https://github.com/voxgig/sdkgen/blob/main/AGENTS.md).

The API surface is exposed as **semantic entities** (Capitalised — e.g.
`client.Advice()`), not raw URL paths. Each entity offers only the operations
it actually has, drawn from `list`, `load`, `create`, `update`, `remove`.

---

## Prerequisites

- Node.js 24 or later (the floor aontu and sdkgen declare).
- An **OpenAPI 3** spec for your API (`.yaml` or `.json`). A top-level
  `servers` entry names the base URL. A spec without one still builds (a
  FastAPI-generated document omits it unless the app declares it): the SDK
  then takes the URL as its `base` server variable, passed at construction
  as `server: { variable: { base: 'https://api.example.com' } }`, or the
  project fixes one by passing `server: 'https://api.example.com'` to
  `ApiDef.makeBuild` in `.sdk/build/apidef.js`.
- That's it — the toolchain is npm packages; no other services required to generate + test offline.

---

## The workflow (spec → tested SDK)

### 1. Scaffold the project

```
create-sdkgen <name> -d <path/to/openapi.yaml> -o <output-dir>
```

- `<name>` — the SDK name (kebab-case, e.g. `acme-billing`). Becomes the package base name. Left out, the CLI asks for it when stdin and stdout are both a terminal, and otherwise exits non-zero with one line of usage, so a script or CI run never waits on a question.
- `-d, --def <spec>` — your OpenAPI spec file.
- `-o, --folder <dir>` — output directory.
- `-t, --target <langs>` — comma-separated targets to add during scaffold (e.g. `-t ts,py,go`). Optional; can also add later.
- `-f, --feature <features>` — features to add (e.g. `-f test`). Optional.
- `-p, --project <name>` — project template, by name or folder (default `standard`).
- `--origin <scope>`, `--publisher <name>`, `--publisher-url <url>`, `--security <contact>`, `--repo <org/repo>` — the package scope (`origin` in `sdk.aontu`, default `voxgig-sdk`), the publisher (`main.kit.publisher`, default Voxgig) and the repository (`main.kit.repo.path`, default `<origin>/<name>-sdk`). The last four go into `project.aontu`. On a terminal, a NEW project is asked for each one no option gave, with the default shown and taken on Enter; nothing else is ever asked. With no options and no terminal the scaffold is exactly the Voxgig one. A re-scaffold never asks: it keeps the scope and the publisher the project declares, appends what an option adds, and refuses an option that contradicts `project.aontu`.
- `-y, --yes` — take every default without asking.
- `--no-install` — skip `npm install` (default is to install).
- `--dryrun` — report what the scaffold would write, and write nothing.
- `--debug <level>` — log level: `trace`, `debug`, `info`, `warn`, `error` or `fatal` (default `info`).
- `-h` / `-v` — help / version.

Through `npm create`, put `--` before the options:
`npm create @voxgig/sdkgen@latest <name> -- -d <spec> -t ts`. Without it npm
keeps `-d`, `-o`, `-t`, `-f`, `--dryrun`, `--no-install` and the publisher
options for itself and passes on only their values, which the CLI refuses. npm
keeps `-y` too, and the CLI cannot tell, so the questions are then asked. The
option is `--origin`, not `--scope`, because npm has a `scope` setting of its
own, often set in `.npmrc`, which the CLI could not tell from one given on the
command line.

This produces `<output-dir>/` containing a **`.sdk/`** build folder wired to
`@voxgig/sdkgen`, plus the generated target directories once you generate.

Before it writes anything, the scaffold checks the output folder is writable,
that `-d` is a readable definition naming an `openapi` or `swagger` version, or
a file whose name apidef takes for a GraphQL schema, and, when it will install
or add, that npm runs; a failed check writes nothing.
The definition check (`defProblem`) refuses only what apidef refuses: apidef
reads leniently (a byte-order mark, a trailing comma, flow YAML), so text that
is not strict JSON passes when it names a version key anywhere, and a new rule
there is first run against apidef's own parser. A Node older than the toolchain
declares is a warning (`advice`), not a refusal: the toolchain ran on Node 22
while declaring 24, and a refusal would stop a scaffold that works.

The install and each `-t`/`-f` add then run one at a time. A failed add is
rolled back (`.sdk/` is restored to its state before that add; a symbolic link
in it is left alone) and the run exits non-zero with what was done, what was
not, the `cd .sdk && npm run add-target ...` commands that finish it, and how
to undo: `rm -rf` the folder when this run created it, else restore from
version control. Re-running the same command also finishes it. The code is
`src/finish.ts`.

### 2. Add targets and the test feature (if not passed to scaffold)

```
cd <output-dir>/.sdk
npx voxgig-sdkgen target add ts py go php rb lua   # pick the languages you want
npx voxgig-sdkgen feature add test                 # offline test mode — REQUIRED for the test suites
```

Available targets include `ts`, `js`, `py`, `go`, `php`, `rb`, `lua`, plus
`go-cli` and `go-mcp`. `target add` / `feature add` write `.sdk/model/target/<name>.aontu` / `.sdk/model/feature/<name>.aontu` and register each in `target-index.aontu` / `feature-index.aontu` beside it.

### 3. Generate the SDK source

```
npm run generate
```

`generate` first compiles the `.sdk` build sources (`tsc --build src` —
required; `voxgig-model` loads the compiled `.sdk/dist/` components), then
runs `voxgig-model model/sdk.aontu`, which compiles the model (`aontu`
unification) and runs the generator, writing SDK source into the
per-language directories (`../ts`, `../py`, …). Re-run this whenever you
change the model.

### 4. Verify — run the tests

Each target ships a full test suite **including doc-example tests** that
compile and execute every code block in the generated README/REFERENCE in
offline test mode (see "The guarantee" below):

```
cd ../ts  && npm install && npm test
cd ../py  && python3 -m pytest test/
cd ../go  && go test ./...
cd ../php && composer install && vendor/bin/phpunit test/
cd ../rb  && make test
cd ../lua && busted -p _test test/
```

Green tests mean the SDK works and its documentation is correct.

---

## What you edit vs. what is generated

| Path | Role | Edit it? |
| --- | --- | --- |
| `.sdk/model/sdk.aontu` | Model entry — name, spec ref (`def`), imports; rewritten on re-scaffold | Rarely — put project decisions in `project.aontu` |
| `.sdk/model/project.aontu` | Project overlay — release versions, published package names; kept on re-scaffold | Yes |
| `.sdk/model/text.aontu` | README wording — tagline, summary, entity descriptions, over the spec's (`main.kit.text`); kept on re-scaffold | Yes |
| `.sdk/model/entity/*.aontu` | **Entities** — the semantic surface (ops, fields, types) | **Yes — this is the main lever** |
| `.sdk/model/guide/guide.aontu` | Guide — corrections to how apidef reads the spec (entity names, active paths and ops); kept on re-scaffold | Yes |
| `.sdk/model/target/`, `.sdk/model/feature/`, `.sdk/model/edition/` | Active targets, features, documentation editions; the indexes are kept on re-scaffold | Yes (or via `target add`/`feature add`/`edition add`) |
| `.sdk/model/api/*` | OpenAPI-derived info | Regenerated from the spec — avoid hand-editing |
| `ts/  py/  go/  php/  rb/  lua/` | **Generated SDK source** | **Never** — overwritten on every generate |
| `<target>/README.md`, `REFERENCE.md` | Generated docs | Never — driven by the model |

**Rule:** shape the SDK by editing the **model** (entities), then regenerate.
Anything under a target directory is output and will be overwritten.

### The edit loop

```
edit .sdk/model/entity/*.aontu  →  (cd .sdk && npm run generate)  →  re-run the target tests
```

Commit before regenerating — generation is destructive to the target dirs.

### Re-scaffolding an existing project

Re-run the same `create-sdkgen` command over the output directory to pick up
a newer scaffold. It refreshes the scaffold's own files and leaves the
project's alone: the guide, `project.aontu`, `text.aontu`, the
target/feature/edition indexes and the items they name. A scaffold file the
project changed is merged with the newer scaffold rather than replaced; a
conflict stops the run with nothing changed (`--keep` keeps the local files,
`--force` takes the incoming ones). `main: kit: copies: 'overwrite'` in
`project.aontu` makes a re-scaffold overwrite instead, for a project
regenerated in full. The record is `.sdk/log/scaffold.jsonl`; commit it.

`.sdk/package.json` is merged by key, never by line, because npm rewrites
and re-sorts the whole file when `npm install --save-dev` adds a pack. In
both modes the scaffold writes the release's file with every key only the
project's file has carried over, at the project's value and in its order
(`carryKeys`): the packs `package add` reads, a script, `overrides`. That is
all overwrite mode and `--force` do. Merge mode then merges that by key
against what the last scaffold wrote (`mergeKeys`): a scaffold key the
project changed keeps the change while the release leaves it alone, and a
key both sides set to different values is a conflict naming its dotted
path, which `--force` settles with the packs kept. A root module
names such files in `KEYED`, beside `KEPT` and `SEEDS`; the code is
`src/keymerge.ts`.

A re-scaffold is also how a project from before the `.aontu` rename catches
up: sdkgen 4.25 and later refuse a project whose entry is still `sdk.aon`.
Under `.sdk/model/` and `.sdk/test/`, a `.aon` file whose `.aontu` twin the
scaffold writes is removed; every other `.aon` file (indexes, items, the
project's own files) is renamed to `.aontu` with its content kept, and the
include directives naming it are rewritten. An include of a local file
without a `./` prefix (`@"entity/entity-index.aontu"`) gains one, because
aontu reads a bare path as a package path first — nothing else in the file
changes. If both names exist, the `.aontu` file wins and the `.aon` one is
left. Anything that cannot be migrated, such as an include pointing outside
`.sdk/`, is logged as a `migrate-aontu` warning naming the file; fix those by
hand. Commit first, and read the diff.

A re-scaffold leaves the copies that the adds and docgen made under `.sdk/`
as they are, even when it moves the pins they came from. So when an index
named an item before the run, and the item's model file records one of those
packages (the `package: '@voxgig/sdkgen'` line an add writes), it ends with a
`generate-refresh` warning giving the command that refreshes them:
`npx voxgig-sdkgen package update @voxgig/sdkgen --no-fetch`, then
`npm run generate`. The command names only the packages that supplied an
item, because `package update` refuses one that supplied none: it adds
`@voxgig/docgen` for its editions, and starts with `npm install` after
`--no-install`. The rule is `installedItems` and `refreshNote` in
`src/finish.ts`.

### What the standard Root generates

`.sdk/src/Root.ts` is one of the scaffold's own files, rewritten on
re-scaffold, so a project decides what it generates in `project.aontu`
instead of editing it:

| Declare | Effect |
| --- | --- |
| `main: kit: target: <t>: active: false` | `<t>` stays in the model and is not generated. |
| `main: kit: phase: top: active: false` | No SDK repository files at the root: README, AGENTS.md, CLAUDE.md, LICENSE, SECURITY.md, CHANGELOG.md, the release Makefile and the publish workflows. |
| `main: kit: phase: build: active: false` | No per-entity test data under `.sdk/test/entity/`, which only the SDK targets' own tests read. |
| `main: kit: target: <t>: output: root: true` | `<t>` is generated at the project root instead of `<t>/`. At most one target, and only with `phase: top` off, or the repository files would overwrite its own. |

Together they make a repository that is one package rather than an SDK: a
Seneca provider, say, that carries its own `.sdk/` and depends on an SDK
released from another repository. The decisions are in `src/RootPlan.ts`,
which imports nothing so that this repository's tests can load it.
`admin/check-drift.sh` follows them: a target generated at the root owns
every tracked file outside `.sdk/`, as another target owns its folder.

Each target's folder, and each component of a target generated at the root,
sits directly under the Root's `Project`. sdkgen then generates one target at
a time, writing a target's files before it defines the next, so memory peaks
at the largest target rather than at all of them together. A Root that nests
a target deeper still generates, in a single pass that holds every target at
once. In this repository, `test/rootplan.test.ts` runs the standard Root and
fails when a target is not directly under `Project`.

---

## The guarantee: every documented example is tested

Each generated target contains a `readme_examples` test that extracts **every**
code block from that language's docs (root `README.md`, `<lang>/README.md`,
`<lang>/REFERENCE.md`), type-checks / syntax-checks it, **executes** the
runnable ones in seeded offline test mode, and asserts completeness — a
documented example that doesn't compile or run fails the build. So if
`npm test` (etc.) is green, the code shown in your SDK's docs is verified,
not aspirational. Do not delete these tests.

---

## Shape gotchas (learned across 500+ real-world APIs)

The generator is model-driven and handles the awkward shapes real specs
produce; you mostly get these for free, but know they exist:

- **id-less entities** — some load matches carry no `id` (query-param loads, response-wrapped specs). Examples degrade to `load()` with no argument; don't hand-write `{ id: ... }`.
- **non-standard ops** — an entity may be create-only (`create`) or expose custom ops (`generate`, `delete`); examples use the entity's *actual* primary op, never a hardcoded `.load()`.
- **reserved-word entity names** — an entity named `Delete`/`Class`/etc. gets a safe example variable name in typed languages.
- **native field types** — docs show `string`/`number`/`str`/`int`, not the model's `$STRING`/`$INTEGER` sentinels.
- **`direct()` escape hatch** — for endpoints not modelled as entities; returns an envelope (`{ ok, status, headers, data }`), branch on `ok`.

If you customize the model and add your own examples, keep them **model-driven**
(derive field/op/type from the model) so the doc-example tests stay green.

---

## The shared test corpus

`.sdk/test/test.json` is the corpus every generated SDK's suite runs: the
struct library's cases, the utility functions every operation goes through
(`primary`), feature behaviour (`feature`) and what a client does with its
options (`option`), compiled from the `.aontu` sources beside it by
`npm run test-model`. create-sdkgen owns it, and a re-scaffold refreshes it.
`.sdk/test/README.md` documents how a case is written, including every field
and token the feature and option corpus runners read, and which targets have
such a runner; a project can add a feature or option section of its own.

In this repository the sources are under `project/standard/.sdk/test/`. After
editing one, recompile `test.json` in a scaffolded project with
`npm run test-model` and copy back only the sections that changed.
`test/corpus.test.ts` fails on drift between the two, on a case that uses a
field or token no runner reads, on a section that stops pinning the behaviour
it was written for, and on an option section that would run no case, and so
fail, in an SDK whose every operation needs an argument.

---

## Publishing (once tests pass)

**PUBLISH OVER OIDC FROM CI, NEVER OVER A TOKEN FROM A WORKSTATION.** That
holds for this tool and for every SDK it generates.

### Releasing create-sdkgen itself

```bash
make publish V=x.y.z
```

Bumps, commits, pushes `main`, waits for the remote to show the pushed SHA,
then **dispatches** `.github/workflows/publish.yml`, which builds and tests on
CI, publishes to npm over GitHub OIDC trusted publishing and writes the tag.
No suite runs on the workstation: the workflow's own build and test is the
release gate. By
hand, the same mechanism is
`gh workflow run publish.yml --ref main -f expect_sha=$(git rev-parse HEAD)`.

Never hand a release back as "run this locally yourself" — a release is a
dispatch, so prepare the commit and dispatch the workflow.

The scaffold pins the toolchain it was released with: `.sdk/package.json`
names `~x.y.z` for `@voxgig/apidef`, `@voxgig/model`, `@voxgig/sdkgen` and
`@voxgig/docgen`, so a project scaffolded by a release that carries the pins,
such as one a tutorial pins, installs a toolchain that reads what the scaffold
wrote rather than whatever the registry holds, which may refuse it. A release
from before the pins declares open floors and cannot be fixed after the fact.
Before a release,
run `npm run toolchain` to move the pins to the latest patch line of each
package (`npm run toolchain-check` only reports), then scaffold and generate
a project against the result, and run `npm run keyless-check`.

**The script never writes a set of pins that does not install.** It reads,
at each version it would pin, every peer range one pinned package declares
for another, optional peers included, since npm holds an optional peer to
its range whenever it is installed. A package whose latest version a range
refuses is held at the newest patch line every range admits, and the script
says so in one line naming both packages, the range and the version held
back: `@voxgig/apidef ~8.40.0 held: @voxgig/sdkgen 4.66.1 accepts
@voxgig/apidef >=8.25.0 <9.0.0, which excludes the latest 9.0.0`. Holding a
package back changes the ranges it declares in turn, so the holds are
settled in rounds: every refused package moves down together, never up, and
the rounds repeat until none moves, which makes the result independent of
the order the packages are listed in. Where no version is admitted, it
writes nothing and exits 3. The ranges are asked of the registry
(`npm view <name>@<range> version`), never compared locally. With `--check`
it tests the set the manifest holds first and exits 3 on a conflict there;
a pin that lags only because it is held is reported as held and passes,
and one that lags otherwise exits 1. `make publish` stops on exit 3 and
releases on exit 1. `test/toolchain.test.ts` drives all of this against a
table standing in for the registry.

`test/create-sdkgen.test.ts` fails on a pin
that is not a tilde range, or that is below the first release reading only
`.aontu`.

**Read the upgrade notes before moving the pins or releasing**, for every
version the pins cross, not only the newest. A change you had to work around
in an example, a README, a harness or a test to keep it passing is a breaking
change reaching every new SDK: stop and report it instead of adapting to it.
State in the release commit, the one that moves the pins, which versions'
notes you read and what they change.

Two gates hold a release to that:

- **The keyless check** (`npm run keyless-check`, `build/keyless-check.js`)
  scaffolds each real definition in `test/fixture/keyless/` with this
  checkout (no scheme, an optional key, an API with open and closed
  operations, a required bearer), installs the toolchain from the registry at
  the scaffold's pins, generates and builds the `ts` and `js` targets, and
  builds each client with no credential and outside test mode. One open call
  per definition goes to a local server; the check fails when construction
  throws, the call fails, or the request carries a credential. The generator
  never refuses what the API might accept: the server decides. In
  `publish.yml` it is the `keyless` job, which holds `contents: read` and no
  `id-token`, so the toolchain's install scripts never run beside the
  publishing credential; the `publish` job needs it, so a release cannot
  publish pins that fail it. It also runs in `build.yml`'s scaffold job.
  `test/workflow.test.ts` pins that wiring. The check needs the network and a
  few minutes, so `npm test` leaves it out. `KEYLESS_FACT_OVERLAY=<file>`
  copies a `fact.aontu` over the installed generator's before generating, to
  try a generator fix before its release; it is refused under GitHub Actions.
- **The upgrade notes** (`build/upgrade-notes.js`) compare the scaffold's
  pins at the latest release tag on origin with the working tree. For each
  moved pin whose package publishes an upgrade guide (`GUIDES` in the script;
  only `@voxgig/sdkgen` does), it fetches the guide at the tags of both
  versions and lists every `## ` section that is new or whose text changed,
  with its `### ` headings and first paragraph. Sections are compared by
  text, because a guide's headings do not reliably name the release that
  carries a change. It also lists each release the pin crosses that no
  section is headed for, with a link to what that release merged: a guide
  says nothing of a release it leaves out, and sdkgen 4.62.0, which changed
  the type of the client's `binary` builder, had no section when 0.35.3
  crossed it. For a moved pin whose package publishes no guide (`apidef`,
  `model`, `docgen`), it lists each release the pin crosses, read from the
  release tags of the package's repository (`REPOS`). Read such a release
  in the diff it makes to a regenerated project, not in the titles of its
  pull requests. `make publish` runs the
  script before anything is written and stops until `ACK=` names the token
  the listing prints (`make publish V=x.y.z ACK=1a2b3c4d`); a wrong or stale
  token, a guide that cannot be fetched, releases that cannot be listed and
  a version with no tag yet stop it too.
  `npm run toolchain` ends with the same listing. `--from=<ref>` and
  `--to=<ref>`, each a tag on origin or a `package.json` path, replay any
  pair: `node build/upgrade-notes.js --from=v0.35.1 --to=v0.35.2`.

### Releasing a generated SDK

A generated project emits its own OIDC publish workflow per npm target
(`.github/workflows/publish-<target>.yml`), a maintainer guide at
`.sdk/PUBLISHING.md` that names the one-time `npm trust` command, and
`.sdk/admin/setup-npm-trust.sh`, which runs that command from the same model
and with `--check` reports any drift from it. Release by dispatching that
workflow; it publishes and cuts the release tag.

Only the FIRST version of a brand-new package goes out by hand: npm exposes
the trusted-publisher settings only once a version exists, so there is nothing
to register against until then. Run `.sdk/admin/setup-npm-trust.sh` straight
after, and every later release is a dispatch.

The non-npm ports (PyPI, Packagist, RubyGems, LuaRocks, Go modules) release by
per-target git tag (`<target>/vX.Y.Z`) through the generated root `Makefile`'s
`deploy-<target>` recipes, which inject credentials from the vault at exec
time rather than storing them.

---

## Prose follows STYLE-GUIDE.md

[`STYLE-GUIDE.md`](STYLE-GUIDE.md) is normative for the reader-facing page:
the root `README.md`. This file, `CONTRIBUTING.md`, and everything under
`project/` (scaffold copied into a generated SDK project) are outside it.
Two gates enforce it and both run in CI (`.github/workflows/docs.yml`):

| Gate | Checks |
|---|---|
| `vale --minAlertLevel=error $(python3 tools/check_prose.py --files)` | Google's rules plus the banned list, at the levels in `.vale.ini` |
| `python3 tools/check_prose.py` | the banned list across line wraps, em-dash spacing and ration, first person, no emoji, no citations of a working document, resolving relative links, a complete page set |

`make scan-prose` runs both (Vale where installed); `npm run scan-prose`
runs the check_prose half. Neither hangs off `npm test`, because the build
matrix includes Windows. The banned list is
`.vale/styles/config/vocabularies/CreateSdkgen/reject.txt`, read by both
gates. The page set is the configuration block at the top of
`tools/check_prose.py`; a new documentation page must be reachable from it
or neither gate reads it.

Three things trip agents most often: the README must not name or link
`AGENTS.md` or `CLAUDE.md` (state the fact instead; `CONTRIBUTING.md` is
fine to link); the em dash is spaced (` — `) and rationed to one aside per
line; and a word Vale's dictionary does not know goes into `accept.txt` one
entry at a time, never as a suffix pattern.

---

## Where to look next

| Need | Go to |
| --- | --- |
| Generator internals, customizing templates/components, adding a language | [sdkgen/AGENTS.md](https://github.com/voxgig/sdkgen/blob/main/AGENTS.md) + [sdkgen/docs/](https://github.com/voxgig/sdkgen/blob/main/docs/README.md) |
| How your OpenAPI becomes the model (the `def`/model shape) | [apidef/AGENTS.md](https://github.com/voxgig/apidef/blob/main/AGENTS.md) |
| Step-by-step first SDK (human tutorial) | [sdkgen/docs/tutorial.md](https://github.com/voxgig/sdkgen/blob/main/docs/tutorial.md) |
| Model schema, CLI flags, project layout, hooks | [sdkgen/docs/reference/](https://github.com/voxgig/sdkgen/tree/main/docs/reference/) |

---

## Quick sanity checklist for an agent

1. Have an OpenAPI 3 spec? → `create-sdkgen <name> -d <spec> -o <dir>`.
2. `cd <dir>/.sdk` → `target add <langs>` → `feature add test`.
3. `npm run generate` (builds `.sdk` sources, then runs the generator) → generates target dirs.
4. Run each target's tests → **all green** (incl. doc-example tests).
5. Shape the API? → edit `.sdk/model/entity/*.aontu`, regenerate, re-test — never edit generated output.
6. Release when green — by **dispatching** the generated OIDC publish
   workflow, never `npm publish` from a checkout. See Publishing above.

## Documentation editions

New projects include `@voxgig/docgen`. Installing the `.sdk` dependencies adds
the `summary` and `github-pages` editions. `npm run generate` then produces
`SUMMARY.md` and a text QA workflow. The `github-pages` edition is off by
default: to generate the static HTML site in `docs/` and its GitHub Pages
deployment, set `main: kit: doc: edition: 'github-pages': active: true` in
`.sdk/model/project.aontu`. With `--no-install`, setup happens when
dependencies are installed.

Add the optional Slidev presentation from `.sdk`:

```sh
npx voxgig-sdkgen edition add presentation
npm run generate
```

Configure shared branding and each edition under `main.kit.doc` in the model.
Customise templates in `.sdk/tm/edition/` and add authored Markdown in
`.sdk/doc/content/`. SDK README generation remains a separate SDK phase.
The [docgen guide](https://github.com/voxgig/docgen) describes the model,
local assets, presentation builds, and Vale text QA.

## Source code comments

Follow [COMMENT-POLICY.md](COMMENT-POLICY.md): comments are sparse and terse,
only for intricate or surprising code. Names carry intent; documents carry
requirements. Run `make comments comments-test` after editing source.

Durable implementation rationale is in [COMMENT-NOTES.md](COMMENT-NOTES.md).

## Client work

Never mention or identify a private work-tracking repository, even indirectly,
in this repository or in anything the client can see. This includes code,
comments, documentation, configuration, branch names, commits, issues, pull
requests, chat messages, and visible tool calls or output.

Only plain delivery and task identifiers may be shared from internal tracking.
For example, “Delivery `rounds`, task `restart`.” Keep repository names,
URLs, paths, skill names, project and session identifiers, and transcript
references private. Describe the product work and test results normally.

## Set up the client checkout

Create a relative symlink named `CLAUDE.MD` at the repository root pointing to
`AGENTS.md` and commit the symlink. On first setup, run `ln -s AGENTS.md CLAUDE.MD`
from the root. On repeat setup, verify `readlink CLAUDE.MD` prints `AGENTS.md`.
If `CLAUDE.md` already links to `AGENTS.md`, keep it and add nothing: the two
names are the same file on a case-insensitive file system.
If a regular file already exists there, preserve its instructions in `AGENTS.md`
before replacing it. The target belongs to this client checkout.

## Track the current session

When you start a delivery, rename the active chat to its plain delivery ID if
the chat host supports renaming. Update the title when you switch deliveries.
Keep the private session key stable. If renaming is unavailable, continue
recording the worked tasks in the same session. Record the nickname of the
account that holds the chat privately when you know it, and leave it out rather
than guess.

In the deliverable description README, link to the session that worked on it.
Use the host's existing client-accessible conversation URL for a client README.
Keep private tracking links inside the private delivery report. Record the
real chat URL privately when available and link every worked task so the
report can link the session record even when the host supplies no URL.
Keep links to earlier sessions when another session takes over.

Record a timestamped session history entry of `working` when work starts or
resumes. Once the final response has been delivered and work is waiting on the
user, record `awaiting_input`. Keep `working` through progress updates. If
the host exposes delivery only after the turn ends, use its completion hook
or record the observed event on resume. Use `unknown` if activity cannot be
confirmed. Refresh the reports after a transition.

Capture each turn once in the session's private `turns.csv`. Use the capture
helper to maintain `requests.idx`, which lists only the physical CSV line
numbers of user requests. Preserve the exact message, role and turn number.

## Describe the goal

For every private node you create or update, keep both fields short and to the
point: `desc` in at most about 40 words, and `statusDetail` in a short
paragraph of at most about 80 words.

- **`desc`** states the intended outcome. For a project or delivery, name the
  capability it will provide. For a task, name the result that would finish it.
- **`statusDetail`** states where that goal stands. Say what is possible now
  and, if it affects the plan, name the remaining gap, blocker or decision.
- **`summary`**, on a delivery, is one sentence of at most 30 words on what
  the delivery makes possible and where it stands. Reports show it in place of
  longer prose, so a run-on sentence defeats it.

Create a delivery only with the user's explicit approval. Add new work,
follow-ups, rulings and redos as tasks of the delivery whose outcome they
serve, rather than opening a numbered successor for the next round.

Apply the same rule to the overall collection, sessions and messages. A
session summarizes its goal and where the work stood at handoff. A message
annotation captures the request or decision and its disposition. Preserve
the original message verbatim.

For example, a rounds delivery could have `desc` “Let players play a series
of rounds” and `statusDetail` “Players can start another round. The score still
resets between rounds.”

Keep PR and issue details, links, branch names, commit IDs, implementation
steps and test logs out of both fields. Put supporting references and
verification evidence in private history notes. When updating an older
summary that reads like a work log, condense it to the current goal and outcome.
At handoff, keep the task state and its history in sync. Update a parent
summary when the goal it describes has moved forward or its outlook has changed.

## Before and after a product pull request

1. **Before opening the product PR**, set each task whose implementation is
   ready to submit to `awaiting_merge` in its private record. In its history,
   record what was tested, the readiness time, and the branch or commit. Refresh
   the affected delivery and project summaries and reports. Open a private
   tracking PR, merge it, and confirm the update is on the tracking default
   branch. Only then submit the product PR.
2. **During review**, keep those tasks in `awaiting_merge` while the change
   is ready and waiting. If changes are requested that require more work,
   return the affected tasks to `in_progress` and record the reason. If the
   PR closes unmerged, record whether the work has resumed or returned to
   the queue.
3. **After the product PR merges**, verify the merge on the intended target
   branch. Set each task fully delivered by that merge to `done`. Append the
   actual merge time, product PR reference and merge commit to its private
   history. Refresh the summaries and reports, then open and merge a second
   private tracking PR. Confirm the completed tasks are on the tracking
   default branch.

Keep all tracking operations and references private under the sharing rules
above. The product PR describes the product change and its tests.

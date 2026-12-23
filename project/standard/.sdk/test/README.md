# Test corpus

Every generated SDK's own test suite reads `test.json` in this folder and
runs it against that SDK. `test.json` is compiled from `test.aontu`, which
includes the four families below. After editing a source here, recompile it
from `.sdk`:

```sh
npm run test-model
```

`npm run generate` compiles it as well. The targets execute `test.json`, not
the `.aontu` sources, so an edit that is not recompiled runs nowhere.

| Folder | Section of `test.json` | What it pins |
| --- | --- | --- |
| `struct/` | `struct` | the struct library every SDK carries |
| `primary/` | `primary` | the utility functions every operation goes through: `makeUrl`, `prepareAuth`, `makePoint` and the rest |
| `feature/` | `feature` | what a feature does, driven through a real generated client |
| `option/` | `option` | what a client does with its options: one named by its id, a required one, and one that has moved or is retired |

Each folder's index (`primary/primary-test-index.aontu`,
`feature/feature-test-index.aontu`, `option/option-test-index.aontu`)
registers its fixtures: a fixture the index does not name never reaches
`test.json`.

## Primary cases

One fixture per utility function, each a `basic: set` list. Every target's
primary-utility runner calls that function on each entry's `in` and compares
what comes back with `out`, or, with `match`, checks only the paths it names.
A section with no cases yet says why, in data, as `basic: pending: '<reason>'`,
and every runner carries the same names on its PENDING list. A section that
compiles to zero cases without one fails.

A `resultBasic` entry's context may carry `out.credential`, the mark the
auth step leaves on a call: `sent`, and where the step placed no credential,
`needs` (the options the scheme takes), `unset` (those of them the client
has not set) and `off` (auth switched off). Every target's runner sets it on
the context it builds. A `401` or `403` whose mark says the step placed no
credential ends its message with the options in `unset`, or says that auth
is switched off.

### The body codec sections

Four fixtures carry a section beside `basic` for the body codecs:
`prepareBody` has `form`, `multipart` and `raw`, `makeFetchDef` has
`encoded`, `resultBody` has `raw`, and `clean` has `binary`. The runners of
the ts, js, go, py, rb, php, perl, java, ocaml, rust, scala and zig targets
read them. A runner skips a section its project's `test.json` lacks, and
skips `prepareBody.form`, `prepareBody.multipart` and `resultBody.raw` in an
SDK generated without that codec, which is one whose model has no point that
sends or answers such a body. An empty section fails.

Each entry names itself with `name`, passes its context as `ctx`, or as the
first of `args`, and asserts with `out`, `err` or `match`. Bytes are written
as latin1 text, one character to a byte, and no string may hold U+0000,
because the c target's reader refuses a `test.json` that does.

| Marker | Stands for |
| --- | --- |
| `{ 'source$': '<bytes>' }` | A source built by the SDK's `binary.bytes`, with the `name` and `type` written beside it. With `blob: true`, the ts and js runners build it from a `Blob`. |
| `{ 'bytes$': '<bytes>' }` | Those bytes, held as the target holds bytes. |
| `'spec$'` | As the second of `args` in `clean.binary`, the context's own `spec`. That spec holds only `headers` and `body`, since some runners pass on no more. |

A `prepareBody` runner fixes the multipart boundary to `BOUNDARY` and answers
`{ type, body }`: the content type `prepareBody` set, if any, and the body as
latin1 text. A `resultBody.raw` entry asserts with `match` on the context: a
text body at `ctx.result.body.$body`, the bytes of a binary read at
`ctx.ctrl.transfer.bytes`. A `makeFetchDef.encoded` spec carries `base` and
`path` beside the `url` they join to, because the rust and zig runners build
the URL rather than take it.

The rust and zig data cannot hold a source, so their runners skip three
entries by name: `multipart: a source nested in other data is refused`,
`multipart: a source in the match is refused` and `a source in a record`.
Renaming one makes those runners run an entry they cannot state.

## Feature cases

A feature fixture is `feature/<name>.aontu`, registered in
`feature-test-index.aontu` as `feature: <name>: @"./<name>.aontu"`. The
feature corpus runners of the ts, js, go, py, rb, php, perl and java targets
run every section in `test.json` whose feature the SDK was generated with; the
other targets have no feature corpus runner yet. A project can add a section
of its own beside these, since the runners read the section names from
`test.json`.

```
basic: set: [
  {
    name: 'a transient failure is retried until the transport answers'
    feature: [
      { name: 'netsim', active: true, failTimes: 2, failStatus: 503 }
      { name: 'retry', active: true, retries: 3, minDelay: 1, jitter: false }
    ]
    op: [ { op: '#OP1' } ]
    out: { attempts: 2 }
  }
]
```

Everything in a case is data. The runner builds a client with the case's
features and options, scripts its transport from `res`, runs the steps in
`op`, and compares `out` with the client's own record of the section's
feature, `client._<name>`. A callback option is data too: the case writes
`#SINK` where the option takes a function, and lists under `sink` what that
function was called with. A case with `refused` builds no client at all.

### A case

| Field | Meaning |
| --- | --- |
| `name` | Names the case in every skip and failure message. |
| `feature` | The client's `feature` option, as a list of `{ name, active, ...options }`. Position is the order features are added, which is the order a transport wrapper nests in, so a case that depends on it (cost inside the cache) states it. An option is named by the key the feature reads, such as `minDelay`, or by its id within the feature, such as `'delay.min'`. |
| `options` | The client's options beside `feature`, such as `{ headers: { 'x-tenant': 'a' } }`. Each is named by its id, the name of its record under `main: kit: option` in the model, and the runner sets it where this SDK takes it, which a project may have moved. |
| `refused` | Building the client from `feature` and `options` fails, with an error whose message contains this text, such as the name of a misspelt option. No step runs, so a refused case carries only `name`, `feature` and `options` beside it. |
| `res` | The scripted transport's answers, used in order. The last one repeats, so a case need not count attempts. |
| `ctrl` | One control object that every step without a `ctrl` of its own shares, as the pages of a paging walk do. |
| `op` | The steps, run in order. |
| `sent` | Every request the transport received, in order. |
| `sink` | Every value the case's `#SINK` and `#FAILSINK` functions were called with, in order, matched item by item as a list in `out` is. |
| `pace` | `{ ms, max }`: at most `max` requests reached the transport in any window of `ms` milliseconds. |
| `out` | What `client._<name>` holds after the last step. A map names only the fields it is about; a list matches item by item and must have the same length. |

### A scripted answer, in `res`

| Field | Meaning |
| --- | --- |
| `status` | The HTTP status, 200 when absent. |
| `headers` | The response headers. |
| `body` | The JSON body, `{}` when absent. |
| `throw` | `true`: the transport fails instead of answering. |
| `cut` | `true`: the body breaks off before its end, as a dropped connection leaves it. |
| `delay` | Milliseconds before the answer. A target whose transport takes the call's cancel signal cuts it short. |

### A step, in `op`

| Field | Meaning |
| --- | --- |
| `op` | The operation, as a token (below). |
| `err` | `true`: the call fails. A string: it fails with that error code. Absent: it succeeds. |
| `ctrl` | The call's own control, such as `{ actor: 'user:42' }`. |
| `args` | The operation's first argument, such as `{ id: 'corpus-item' }`. |
| `headers` | Request headers added to the client's own for this call alone. |
| `wait` | Milliseconds slept before the call. |
| `cancel` | Milliseconds after the call starts at which it is cancelled. |
| `within` | Milliseconds from its start within which the call settles. |
| `together` | How many overlapping calls the step makes, each held to `err` and `within`. |
| `stream` | `true`: the operation is read through the entity's `stream()`. |
| `items` | With `stream`, how many items it yields. |

### An expected request, in `sent`

Each entry is one request, in the order the transport received them: `path`,
compared without its leading slash, `query`, the whole query as a map of
strings, and `headers`, only those it names, each matched in any case and
`null` where the request must not carry it. An empty entry asserts only that
the request was sent, and `sent: []` that none was.

### Tokens

A shared case cannot name an entity, because the SDKs that run it have none
in common. It names operations by token instead, and the runner finds each
on the generated client: by calling the candidates against a plain 200 with
no feature on and no arguments, or, for `#ACTION`, by reading the client's
config. A token stands for the same thing everywhere in the case, map keys
included, as in `rates: { '#OP1': 0.25 }`. A step's `op` names an operation;
`#ACTNAME`, `#ACCEPT`, `#SINK` and `#FAILSINK` stand for values instead.

| Token | Stands for |
| --- | --- |
| `#OP1`, `#OP2` | Two distinct operations that complete with no arguments, reads first. Where the section's feature acts on some operations alone, as `paging` and `streaming` do on `list`, both are among those. |
| `#READ` | A `list` or `load` of an entity that also has a write. |
| `#WRITE` | A `create`, `update`, `patch` or `remove` of that entity. |
| `#ITEM` | An `update`, `patch` or `remove` of that entity that completes with `args: { id: 'corpus-item' }`. |
| `#OTHER` | The first of `#OP1` and `#OP2` whose entity is not that of `#READ`. |
| `#ACTION` | An operation with an action that every endpoint carrying it needs a field for. |
| `#ACTNAME` | That action's name, passed as `args: { '$action': '#ACTNAME' }`. |
| `#ALT` | An operation whose one endpoint declares a response type beside its first, and which completes with no arguments. |
| `#ACCEPT` | That second response type, as in `ctrl: { accept: '#ACCEPT' }`. |
| `#SINK` | A function for a callback option, which keeps every value it is called with for `sink`. It is read only as a whole option value in `feature`. |
| `#FAILSINK` | The same function, failing on every call after it keeps the value. |

### What a runner reports

A runner skips a case it cannot drive, by name and with the first reason that
applies:

| The case needs | The runner prints |
| --- | --- |
| more operations than complete with no arguments | `skip "<case>": needs N operations, this SDK offers M` |
| `#READ`, `#WRITE`, `#ITEM` or `#OTHER`, where no entity has both a read and a write | `skip "<case>": needs a read and a write of one entity, this SDK offers none` |
| an `#ITEM` or `#OTHER` the SDK cannot drive, or an endpoint token for an endpoint the SDK does not have: `#ACTION` or `#ACTNAME` without such an action, `#ALT` or `#ACCEPT` without such a response type | `skip "<case>": needs <token>, which this SDK cannot drive` |
| a feature the SDK was not generated with | `skip "<case>": needs the <feature> feature, which this SDK does not generate` |

A section whose own feature the SDK lacks prints
`feature.<name>: inert (this SDK does not generate the feature)`, and one
whose feature acts on no operation the SDK has prints
`feature.<name>: inert (this SDK has no usable operation the feature acts on: list)`,
naming those it acts on. Every section that runs prints
`feature.<name>: ran N of M case(s) against K operation(s)`, where a refused
case counts as run, and fails when no case ran. The ts and js runners also
fail a case that leaves a new property on `Object` or `Object.prototype`. A
`test.json` with no `feature` section skips them all.

A section that runs but leaves part of its subject to each target's own
suites says why beside `basic`, as `partial: '<reason>'`. A callback option is
not such a subject, since a case writes it as `#SINK`. A function whose own
behaviour is the subject, such as an injected clock, is one.

## Option cases

An option fixture is `option/<name>.aontu`, registered in
`option-test-index.aontu` as `option: <name>: @"./<name>.aontu"`. The runners
that run the feature cases run it too, those of the ts, js, go, py, rb, php,
perl and java targets, and no other target has a runner for it yet. An option
section belongs to no feature, so they run it in every SDK. A project can add
a section of its own here as well.

| Section | What it pins |
| --- | --- |
| `rename` | An option named by its id is set where this SDK takes it, whether the client reads it or a feature does, and is checked there. |
| `required` | A live client made without an option the project requires is refused, by the option's name. In test mode it may be left unset. |
| `was` | An option set where it was before it moved is refused, naming where it is now, and so is a retired one. |

```
basic: set: [
  {
    name: 'an option set where it was is refused, naming where it is'
    options: { '#WAS': 'corpus' }
    refused: 'the #WAS option has moved: set #NOW instead'
  }
]
```

A case is written as a feature case is, except that `feature` may be left out
and `out` is not read, since there is no feature whose record it could name.
A runner builds every client in test mode, so a case about a live client sets
`options: { test: { active: false } }`.

### Option tokens

A shared case cannot name the option a project moved, retired or requires. It
names a path by token instead, and the runner reads which path that is from
the options the SDK was generated with, taking the first option by id where
several fit. As a key of `options`, a token sets its value at that dotted path.

| Token | Stands for |
| --- | --- |
| `#WAS` | A path an option has moved from, one that its record in the model lists in `was`. |
| `#NOW` | The path that option is set at now. |
| `#RETIRED` | The path of a retired option, which no client may set. |
| `#REQUIRED` | The path of an option whose record sets `required: true`. A credential a declared security scheme takes is never one, since no target reads the flag there. |

A runner replaces these in option cases alone. Of the tokens listed under
"Feature cases", an option case may use `#OP1`, `#OP2`, `#SINK` and
`#FAILSINK`, and no other.

### What a runner reports of an option case

A runner skips a case, by name and with the first reason that applies:

| The case needs | The runner prints |
| --- | --- |
| `#WAS`, `#NOW`, `#RETIRED` or `#REQUIRED`, in an SDK without such an option | `skip "<case>": needs <token>, which this SDK does not have` |
| more operations than complete with no arguments | `skip "<case>": needs N operations, this SDK offers M` |
| a feature the SDK was not generated with | `skip "<case>": needs the <feature> feature, which this SDK does not generate` |

A token counts wherever the case holds it, the name included. The second
`required` case holds `#REQUIRED` in its name alone, so that it too skips in
an SDK that requires no option.

A section whose every case skips for the first reason passes, and prints
`option.<name>: inert (every case needs an option this SDK does not have: <tokens>)`.
So do `was` and `required` in a project that has moved, retired and required
no option. Any other section prints `option.<name>: ran N of M case(s)`, where
a refused case counts as run, and fails when no case ran. A `test.json` with
no `option` section skips them all.

Two settings of a project make a case fail rather than skip:

- An option the project has switched off, where a case sets it by its id, as
  `rename` does `headers`: the client refuses it. A feature case fails there
  the same way.
- `required: true` on an option that has a value already, from the definition
  or its own default: a client is built without one from the caller, and the
  first `required` case expects a refusal.

In some SDKs every operation needs an argument, and a runner skips each case
that calls one. A section that ran nothing fails, so give a case that needs an
operation or a feature a companion that needs neither, and no option token the
first does not use. The third `rename` case is one.

## How these sources are checked

In create-sdkgen, `test/corpus.test.ts` checks these sources: every fixture
compiles and is registered, `test.json` matches them, and every case uses
only the fields and tokens above, each where a runner reads it.

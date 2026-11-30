# Test corpus

Every generated SDK's own test suite reads `test.json` in this folder and
runs it against that SDK. `test.json` is compiled from `test.aontu`, which
includes the three families below. After editing a source here, recompile it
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

Each folder's index (`primary/primary-test-index.aontu`,
`feature/feature-test-index.aontu`) registers its fixtures: a fixture the
index does not name never reaches `test.json`.

## Primary cases

One fixture per utility function, each a `basic: set` list. Every target's
primary-utility runner calls that function on each entry's `in` and compares
what comes back with `out`, or, with `match`, checks only the paths it names.
A section with no cases yet says why, in data, as `basic: pending: '<reason>'`,
and every runner carries the same names on its PENDING list. A section that
compiles to zero cases without one fails.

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
features, scripts its transport from `res`, runs the steps in `op`, and
compares `out` with the client's own record of the section's feature,
`client._<name>`.

### A case

| Field | Meaning |
| --- | --- |
| `name` | Names the case in every skip and failure message. |
| `feature` | The client's `feature` option, as a list of `{ name, active, ...options }`. Position is the order features are added, which is the order a transport wrapper nests in, so a case that depends on it (cost inside the cache) states it. |
| `res` | The scripted transport's answers, used in order. The last one repeats, so a case need not count attempts. |
| `ctrl` | One control object that every step without a `ctrl` of its own shares, as the pages of a paging walk do. |
| `op` | The steps, run in order. |
| `sent` | Every request the transport received, in order. |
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
compared without its leading slash, and `query`, the whole query as a map of
strings. An empty entry asserts only that the request was sent, and
`sent: []` that none was.

### Tokens

A shared case cannot name an entity, because the SDKs that run it have none
in common. It names operations by token instead, and the runner finds each
on the generated client by calling the candidates against a plain 200 with no
feature on and no arguments. A token stands for the same operation
everywhere in the case, map keys included, as in `rates: { '#OP1': 0.25 }`.

| Token | Stands for |
| --- | --- |
| `#OP1`, `#OP2` | Two distinct operations that complete with no arguments, reads first. |
| `#READ` | A `list` or `load` of an entity that also has a write. |
| `#WRITE` | A `create`, `update`, `patch` or `remove` of that entity. |
| `#ITEM` | An `update`, `patch` or `remove` of that entity that completes with `args: { id: 'corpus-item' }`. |
| `#OTHER` | The first of `#OP1` and `#OP2` whose entity is not that of `#READ`. |

### What a runner reports

A runner skips, by name and with its reason, a case that needs an operation,
a `#READ` and `#WRITE` pair, `#ITEM` or `#OTHER` the SDK cannot drive, or a
feature the SDK was not generated with. A section whose own feature the SDK
lacks prints `feature.<name>: inert (this SDK does not generate the feature)`.
Every section that runs prints
`feature.<name>: ran N of M case(s) against K operation(s)`, and fails when
no case ran. The ts and js runners also fail a case that leaves a new
property on `Object` or `Object.prototype`. A `test.json` with no `feature`
section skips them all.

A section that runs but leaves part of its subject to each target's own
suites says why beside `basic`, as `partial: '<reason>'`. A callback option
is one such subject, because a function cannot be written as data.

In create-sdkgen, `test/corpus.test.ts` checks these sources: every fixture
compiles and is registered, `test.json` matches them, and every case uses
only the fields and tokens above.

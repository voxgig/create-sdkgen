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
| `option/` | `option` | what a client does with its options: one named by its id, a required one, one that has moved or is retired, and a credential |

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

### The masking sets

`clean` has two more sets, for the secrets inside a text: `text`, for a field
of JSON, masked by its name, and `link`, for a link to a file that an answer
hands out. A runner skips a set its project's `test.json` lacks, so a target
can take them up after the others. An empty set fails.

`out` is what `clean` answers for `in.value`, a text or a structure, on a call
that holds the other fields of `in`. A case leaves out what its call does not
hold.

| Field of `in` | What the call holds |
| --- | --- |
| `clean` | The client's own `active`, `values`, `hint` and `mask`. The runner sets the rest to the defaults, so a project that sets one changes no case. |
| `links` | The places of the entity's links, as the generated config lists them: `url`, `upload.url` or `header:location`. |
| `result` | The answer: its `body` as it was parsed, and its `text` as it was read. |
| `response` | The `headers` of the answer. |
| `reqdata` | The data of the request. |
| `data` | The entity's own data, from an earlier call. |

A `hint` counts characters, so a case with one is written in ASCII.

## Feature cases

A feature fixture is `feature/<name>.aontu`, registered in
`feature-test-index.aontu` as `feature: <name>: @"./<name>.aontu"`. The
feature corpus runners of the ts, js, go, py, rb, php, perl and java targets
run every section in `test.json` whose feature the SDK was generated with; the
other targets have no feature corpus runner yet. All eight read the fields
and tokens of a credential case: `required`, `credential` and `exchange`,
`body` and `credential` in an expected request, and the scheme tokens. A project can add a section of its own beside these,
since the runners read the section names from `test.json`.

```
basic: set: [
  {
    name: 'a transient failure is retried until the transport answers'
    feature: [
      { name: 'netsim', active: true, fail: { times: 2, status: 503 } }
      { name: 'retry', active: true, count: 3, delay: { min: 1 }, jitter: false }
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
An entry of `extend` in `options`, such as `{ name: 'station' }`, is a
feature the caller supplies: the runner passes it as a feature of that name
whose stages do nothing, and a feature named in `feature` that `extend`
supplies counts as one the SDK has.

### A case

| Field | Meaning |
| --- | --- |
| `name` | Names the case in every skip and failure message. |
| `feature` | The client's `feature` option, as a list of `{ name, active, ...options }`, each option under its id within the feature, such as `count` or `'delay.min'` for `retry`. Position is the order features are added, which is the order a transport wrapper nests in, so a case that depends on it (cost inside the cache) states it. |
| `options` | The client's options beside `feature`, such as `{ headers: { 'x-tenant': 'a' } }`. Each is named by its id, the name of its record under `main: kit: option` in the model, and the runner sets it where this SDK takes it, which a project may have moved. |
| `refused` | Building the client from `feature` and `options` fails, with an error whose message contains this text, such as the name of a misspelt option. No step runs, so a refused case carries only `name`, `feature`, `options`, `required` and `credential` beside it. |
| `required` | `true`: the case runs only in an SDK whose client is refused without its credential, one where a set of the API's requirement lists a credential and no feature the model switches on supplies it. `false`: only in an SDK that declares a scheme and requires no credential. Absent: in either. |
| `credential` | Credential values by scheme token and slot, such as `{ '#BASIC': { user: 'a', pass: 'b' } }`. The runner sets each at the option that slot of the scheme binds, beside `options`. |
| `exchange` | `{ res, sent }`: a scripted token endpoint. The runner gives the client a `system.fetch` that answers from `res`, as the transport answers from the case's own, and `sent` lists the requests it received, as the case's `sent` does. A feature that refreshes a token asks this endpoint, beneath the transport. |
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
`null` where the request must not carry it. `body` is the text sent, or, as a
map, the map that text encodes by the request's content type, JSON or a form.
`credential` names, by scheme token, what the request carries where that
scheme places its credential: the header, query parameter or cookie the scheme
declares, or the header a signature goes in. A string is the value placed
there without the scheme's prefix, the key or token itself, or the encoded
pair of HTTP Basic; `true` is any value, and `null` none. `credential: null`
asserts that nothing is carried at any place a declared scheme uses. An empty
entry asserts only that the request was sent, and `sent: []` that none was.

### A credential, in `credential`

A case gives a credential by the slot of the scheme it fills, and the runner
reads which option each slot binds from the scheme in the client's config, so
the case reads the same in an SDK whose project named the option otherwise.
A slot whose scheme binds no option skips the case.

| Kind of scheme | Token | Slots |
| --- | --- | --- |
| an API key | `#APIKEY` | `key` |
| a bearer token | `#BEARER` | `token` |
| HTTP Basic | `#BASIC` | `user`, `pass` |
| a token refreshed with the client's credentials | `#CLIENT` | `token`, `id`, `secret`, `scope` |
| a token refreshed with a refresh token | `#REFRESH` | `token`, `refresh` |
| a signature | `#HMAC` | `id`, `secret` |

### Tokens

A shared case cannot name an entity, because the SDKs that run it have none
in common. It names operations by token instead, and the runner finds each
on the generated client: by calling the candidates against a plain 200 with
no feature on and no arguments, or, for `#ACTION`, by reading the client's
config. A token stands for the same thing everywhere in the case, map keys
included, as in `rates: { '#OP1': 0.25 }`. A step's `op` names an operation;
`#ACTNAME`, `#ACCEPT`, `#SINK`, `#FAILSINK` and the scheme tokens stand for
values instead.

| Token | Stands for |
| --- | --- |
| `#OP1`, `#OP2` | Two distinct operations that complete with no arguments, reads first, and that every feature of the case acts on. A feature's config can name the operations it acts on, as `paging` and `streaming` do with `list`, or the request methods, as `cache` does with `GET`. The method is read off the request, since an API can take a `list` as a `POST`. For `paging`, each endpoint of both is asked for by page number, and answers the parts of a page where the cases script them. For `streaming`, each endpoint of both answers with the records alone, not under a field of the body. |
| `#READ` | A `list` or `load` of an entity that also has a write, sent as a `GET`. |
| `#WRITE` | A `create`, `update`, `patch` or `remove` of that entity, sent with any other method. |
| `#ITEM` | An `update`, `patch` or `remove` of that entity that completes with `args: { id: 'corpus-item' }`. |
| `#OTHER` | The first of `#OP1` and `#OP2` whose entity is not that of `#READ`. |
| `#ACTION` | An operation with an action that every endpoint carrying it needs a field for. |
| `#ACTNAME` | That action's name, passed as `args: { '$action': '#ACTNAME' }`. |
| `#ALT` | An operation whose one endpoint declares a response type beside its first, and which completes with no arguments. |
| `#ACCEPT` | That second response type, as in `ctrl: { accept: '#ACCEPT' }`. |
| `#SINK` | A function for a callback option, which keeps every value it is called with for `sink`. It is read only as a whole option value in `feature`. |
| `#FAILSINK` | The same function, failing on every call after it keeps the value. |
| `#APIKEY`, `#BEARER`, `#BASIC`, `#CLIENT`, `#REFRESH` | The name of the first declared scheme of that kind that a set of the API's requirement sends alone, read from the client's config: an API key, a bearer token, HTTP Basic, a token refreshed with the client's credentials, a token refreshed with a refresh token. As the value of `auth.scheme`, it chooses that scheme. |
| `#HMAC` | The same for a scheme that signs. |

### What a runner reports

A runner skips a case it cannot drive, by name and with the first reason that
applies:

| The case needs | The runner prints |
| --- | --- |
| `required: true`, in an SDK whose client is built without its credential | `skip "<case>": needs a credential the project requires, which this SDK does not have` |
| `required: false`, in an SDK that declares no scheme or requires a credential | `skip "<case>": needs a credential the project does not require, which this SDK does not have` |
| more operations than complete with no arguments and suit its features | `skip "<case>": needs N operation(s) its features act on, this SDK offers M` |
| `#READ`, `#WRITE`, `#ITEM` or `#OTHER`, where no entity has both a read and a write | `skip "<case>": needs a read and a write of one entity, this SDK offers none` |
| an `#ITEM` or `#OTHER` the SDK cannot drive, or an endpoint token for an endpoint the SDK does not have: `#ACTION` or `#ACTNAME` without such an action, `#ALT` or `#ACCEPT` without such a response type | `skip "<case>": needs <token>, which this SDK cannot drive` |
| a scheme token, where the API declares no such scheme that a set sends alone, or a slot in `credential` its scheme binds no option to | `skip "<case>": needs <token>, which this SDK cannot drive` |
| a feature the SDK was not generated with | `skip "<case>": needs the <feature> feature, which this SDK does not generate` |

A section whose own feature the SDK lacks prints
`feature.<name>: inert (this SDK does not generate the feature)`, and one
whose feature acts on no operation the SDK has prints
`feature.<name>: inert (this SDK has no usable operation the feature acts on: list)`,
naming the operations or the methods it acts on, for `paging` adding
`, by page number`, and for `streaming`
`, answered with the records alone`. Every section that runs a case prints
`feature.<name>: ran N of M case(s) against K operation(s)`, where a refused
case counts as run. One whose every case skips passes, and prints
`feature.<name>: inert (every case needs a feature this SDK does not generate: <features>)`
where each case composes a feature the SDK lacks, else
`feature.<name>: inert (this SDK can drive none of its cases)`, as a section
of credential cases does in an SDK whose API declares no scheme. The ts and js
runners also fail a case that leaves a new property on `Object` or
`Object.prototype`. A `test.json` with no `feature` section skips them all.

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
| `credential` | Each kind of scheme places the credential it is given. Where a set of the API's requirement lists a credential, a live client without one is refused, naming every set or the options of the one it chose, unless auth is switched off, the client is in test mode, or its `secrets` or `station` feature is active, and a live client whose scheme signs is refused with the signer off. Where none does, a live client is built without one and sends none, even where its scheme needs a feature that is off. |

The credential cases that need a feature on are feature cases: `secrets`
refreshes a token for a `client` and a `refresh` scheme at a scripted token
endpoint and stands in for a required credential, and `hmac` signs a request.
The `station` case is an option case, since no SDK generates that feature: the
case supplies it through `extend`, and a `station` feature section would skip
in every SDK.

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
"Feature cases", an option case may use `#OP1`, `#OP2`, `#SINK`, `#FAILSINK`
and the scheme tokens, and no other.

### What a runner reports of an option case

A runner skips a case, by name and with the first reason that applies:

| The case needs | The runner prints |
| --- | --- |
| `required: true`, in an SDK whose client is built without its credential | `skip "<case>": needs a credential the project requires, which this SDK does not have` |
| `required: false`, in an SDK that declares no scheme or requires a credential | `skip "<case>": needs a credential the project does not require, which this SDK does not have` |
| `#WAS`, `#NOW`, `#RETIRED` or `#REQUIRED`, in an SDK without such an option | `skip "<case>": needs <token>, which this SDK does not have` |
| a scheme token, where the API declares no such scheme that a set sends alone, or a slot in `credential` its scheme binds no option to | `skip "<case>": needs <token>, which this SDK cannot drive` |
| more operations than complete with no arguments and suit its features | `skip "<case>": needs N operation(s) its features act on, this SDK offers M` |
| a feature the SDK was not generated with | `skip "<case>": needs the <feature> feature, which this SDK does not generate` |

A token counts wherever the case holds it, the name included. The second
`required` case holds `#REQUIRED` in its name alone, so that it too skips in
an SDK that requires no option.

A section whose every case skips for want of the option its token names
passes, and prints
`option.<name>: inert (every case needs an option this SDK does not have: <tokens>)`.
So do `was` and `required` in a project that has moved, retired and required
no option. Any other section that runs a case prints
`option.<name>: ran N of M case(s)`, where a refused case counts as run, and
one whose every case skips for other reasons passes, and prints
`option.<name>: inert (this SDK can drive none of its cases)`. A `test.json`
with no `option` section skips them all.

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

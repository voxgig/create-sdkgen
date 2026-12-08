# Keyless definitions

The OpenAPI definitions `build/keyless-check.js` scaffolds, one for each way
an API can declare its authentication. Each describes a real, public API and
is the public definition its SDK is generated from,
`.sdk/def/<slug>_0.1.0.json` in `https://github.com/voxgig-sdk/<slug>-sdk`,
where the slug is the second part of the file name. The four are copied
unchanged, except that `no-scheme.random-fox.json` leaves out the name in
`info.contact`, which is a person's handle.

Keep them real: the check exists because a generator default that every
hand-written fixture passed refused real APIs, and a definition trimmed or
invented to suit the generator would hide exactly that. To replace one,
vendor another real definition with the same shape and update the table in
the script and in `test/keyless.test.ts`, which pins each file's shape.

| File | Shape | What it stands for |
| --- | --- | --- |
| `no-scheme.random-fox.json` | `no-scheme` | An API that declares no security scheme at all. |
| `optional-key.agifyio.json` | `optional-key` | An API key scheme in the query (`apikey`) that no operation requires: the free tier answers without it. |
| `mixed.ip-intelligence.json` | `mixed` | Key schemes in a header (`X-API-Key`) and the query (`api_key`): `GET /api/{ip}` is open, `GET /api/usage` requires the key. The check calls the open one. |
| `all-required.hq-live-sports.json` | `all-required` | A bearer scheme required globally, by every operation. |

For every shape the expectation is the same: the generated client constructs
with no credential and outside test mode, and its request goes out with no
credential. The generator never refuses what the API might accept, so even
for `all-required` the server decides.

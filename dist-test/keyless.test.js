"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_test_1 = require("node:test");
const node_assert_1 = require("node:assert");
const Keyless = require('../build/keyless-check.js');
const FIXTURE = node_path_1.default.resolve(__dirname, '..', 'test', 'fixture', 'keyless');
const load = (file) => JSON.parse(node_fs_1.default.readFileSync(node_path_1.default.join(FIXTURE, file), 'utf8'));
const templateMatches = (template, path) => new RegExp('^' + template.replace(/\{[^}]+\}/g, '[^/]+') + '$').test(path);
function operationFor(entry) {
    const def = load(entry.file);
    const found = Object.entries(def.paths)
        .filter(([template]) => templateMatches(template, entry.path));
    (0, node_assert_1.equal)(found.length, 1, entry.shape + ': one path template matches ' + entry.path);
    const [template, item] = found[0];
    (0, node_assert_1.ok)(item.get, entry.shape + ': ' + template + ' has a GET operation');
    return { def, template, op: item.get };
}
const opensWithout = (security) => null == security || 0 === security.length || security.some((s) => 0 === Object.keys(s).length);
(0, node_test_1.describe)('keyless', () => {
    (0, node_test_1.test)('the table names every fixture once, by its shape', () => {
        const files = node_fs_1.default.readdirSync(FIXTURE).filter((f) => f.endsWith('.json')).sort();
        (0, node_assert_1.deepEqual)(Keyless.DEFINITIONS.map((e) => e.file).sort(), files);
        (0, node_assert_1.deepEqual)(Keyless.DEFINITIONS.map((e) => e.shape), ['no-scheme', 'optional-key', 'mixed', 'all-required']);
        for (const entry of Keyless.DEFINITIONS) {
            (0, node_assert_1.ok)(entry.file.startsWith(entry.shape + '.'), entry.file);
            (0, node_assert_1.match)(entry.name, /^[a-z][a-z0-9-]*$/);
            (0, node_assert_1.match)(entry.entity, /^[A-Z]/);
        }
    });
    (0, node_test_1.test)('each fixture has the auth shape its name says, at the operation called', () => {
        const byShape = {};
        for (const entry of Keyless.DEFINITIONS) {
            byShape[entry.shape] = operationFor(entry);
        }
        const fox = byShape['no-scheme'];
        (0, node_assert_1.equal)(undefined, fox.def.components?.securitySchemes);
        (0, node_assert_1.equal)(undefined, fox.def.security);
        const agify = byShape['optional-key'];
        (0, node_assert_1.ok)(0 < Object.keys(agify.def.components.securitySchemes).length);
        (0, node_assert_1.ok)(opensWithout(agify.def.security));
        for (const item of Object.values(agify.def.paths)) {
            for (const op of Object.values(item)) {
                (0, node_assert_1.ok)(opensWithout(op.security), 'no agify operation requires the key');
            }
        }
        const mixed = byShape['mixed'];
        (0, node_assert_1.ok)(opensWithout(mixed.op.security), 'the operation called is open');
        const closed = Object.values(mixed.def.paths)
            .flatMap((item) => Object.values(item))
            .filter((op) => !opensWithout(op.security));
        (0, node_assert_1.ok)(0 < closed.length, 'another operation requires the key');
        const hq = byShape['all-required'];
        (0, node_assert_1.ok)(!opensWithout(hq.def.security), 'the definition requires its scheme globally');
        (0, node_assert_1.equal)(undefined, hq.op.security);
    });
    (0, node_test_1.test)('the carriers checked include every one a fixture declares', () => {
        const carriers = (file) => Keyless.carriersFor(load(file));
        (0, node_assert_1.ok)(carriers('optional-key.agifyio.json').query.includes('apikey'));
        (0, node_assert_1.ok)(carriers('mixed.ip-intelligence.json').header.includes('x-api-key'));
        (0, node_assert_1.ok)(carriers('mixed.ip-intelligence.json').query.includes('api_key'));
        (0, node_assert_1.ok)(carriers('all-required.hq-live-sports.json').header.includes('authorization'));
        (0, node_assert_1.deepEqual)(carriers('no-scheme.random-fox.json'), {
            header: ['authorization', 'x-api-key'],
            query: ['api_key', 'apikey'],
            cookie: [],
        });
        (0, node_assert_1.deepEqual)(Keyless.declaredCarriers({
            components: { securitySchemes: { c: { type: 'apiKey', in: 'cookie', name: 'SID' } } },
        }), { header: [], query: [], cookie: ['sid'] });
    });
    (0, node_test_1.test)('a request is inspected for every carrier, set or empty', () => {
        const carriers = Keyless.carriersFor({});
        const inspect = (url, headers = {}) => Keyless.credentialsIn({ url, headers }, carriers);
        (0, node_assert_1.deepEqual)(inspect('/floof?name=a'), []);
        (0, node_assert_1.deepEqual)(inspect('/', { authorization: 'Bearer k' }), ['header authorization']);
        (0, node_assert_1.deepEqual)(inspect('/', { authorization: '' }), ['header authorization']);
        (0, node_assert_1.deepEqual)(inspect('/', { 'x-api-key': 'k' }), ['header x-api-key']);
        (0, node_assert_1.deepEqual)(inspect('/?name=a&apikey=k'), ['query parameter apikey']);
        (0, node_assert_1.deepEqual)(inspect('/?APIKEY=k'), ['query parameter apikey']);
        (0, node_assert_1.deepEqual)(inspect('/?api_key='), ['query parameter api_key']);
        (0, node_assert_1.deepEqual)(Keyless.credentialsIn({ url: '/', headers: { cookie: 'a=1; sid=2' } }, { header: [], query: [], cookie: ['sid'] }), ['cookie sid']);
    });
    (0, node_test_1.test)('the verdict fails each way a keyless call can go wrong', () => {
        const entry = Keyless.DEFINITIONS.find((e) => 'optional-key' === e.shape);
        const carriers = Keyless.carriersFor(load(entry.file));
        const sent = (url, headers = {}) => [{ method: 'GET', url, headers }];
        const done = { constructed: true, resolved: true };
        const refusal = 'auth_required: Agifyio: the API requires a credential';
        (0, node_assert_1.deepEqual)(Keyless.verdict(entry, carriers, done, sent('/?name=michael')), []);
        (0, node_assert_1.deepEqual)(Keyless.verdict(entry, carriers, { constructed: false, error: refusal }, []), ['construction threw: ' + refusal]);
        (0, node_assert_1.deepEqual)(Keyless.verdict(entry, carriers, { constructed: true, resolved: false, error: 'boom' }, sent('/')), ['the call failed: boom']);
        (0, node_assert_1.match)(Keyless.verdict(entry, carriers, done, [])[0], /no request reached/);
        (0, node_assert_1.match)(Keyless.verdict(entry, carriers, done, sent('/other'))[0], /is not the open operation/);
        (0, node_assert_1.deepEqual)(Keyless.verdict(entry, carriers, done, sent('/?name=michael&apikey=k')), ['GET /?name=michael&apikey=k carried the query parameter apikey']);
    });
    (0, node_test_1.test)('a shape names a definition, or the run refuses it', () => {
        (0, node_assert_1.deepEqual)(Keyless.selectDefinitions([]).length, Keyless.DEFINITIONS.length);
        (0, node_assert_1.deepEqual)(Keyless.selectDefinitions(['mixed']).map((e) => e.shape), ['mixed']);
        (0, node_assert_1.throws)(() => Keyless.selectDefinitions(['nope']), /no definition has the shape nope/);
    });
});
//# sourceMappingURL=keyless.test.js.map
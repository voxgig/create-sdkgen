"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const node_assert_1 = __importDefault(require("node:assert"));
const keymerge_1 = require("../dist/keymerge");
const text = (value) => JSON.stringify(value, null, 2) + '\n';
(0, node_test_1.describe)('keymerge', () => {
    (0, node_test_1.test)('a carried file takes every key the incoming copy sets', () => {
        const incoming = text({ name: 'b', scripts: { build: 'tsc' }, dev: { tool: '~2.0.0' } });
        const local = text({
            dev: { mine: '^1.0.0', tool: '~1.0.0' },
            scripts: { build: 'make', deploy: 'echo' },
            name: 'a',
            private: true,
        });
        node_assert_1.default.equal((0, keymerge_1.carryKeys)(incoming, local), text({
            dev: { mine: '^1.0.0', tool: '~2.0.0' },
            scripts: { build: 'tsc', deploy: 'echo' },
            name: 'b',
            private: true,
        }));
    });
    (0, node_test_1.test)('a carried file adds the keys only the incoming copy has', () => {
        const incoming = text({ a: 1, dev: { x: '1', y: '2' } });
        node_assert_1.default.equal((0, keymerge_1.carryKeys)(incoming, text({ dev: { x: '0' } })), text({ dev: { x: '1', y: '2' }, a: 1 }));
    });
    (0, node_test_1.test)('the incoming copy stands as written when nothing is carried', () => {
        const incoming = '{"a":1,\n "b":{"c":2}}\n';
        node_assert_1.default.equal((0, keymerge_1.carryKeys)(incoming, null), incoming);
        node_assert_1.default.equal((0, keymerge_1.carryKeys)(incoming, text({ a: 0, b: { c: 1 } })), incoming);
        node_assert_1.default.equal((0, keymerge_1.carryKeys)(incoming, '{ not json'), incoming);
        node_assert_1.default.equal((0, keymerge_1.carryKeys)(incoming, '[1, 2]'), incoming);
    });
    (0, node_test_1.test)('a key named like a prototype member is a key', () => {
        const carried = JSON.parse((0, keymerge_1.carryKeys)(text({ a: 1 }), '{"__proto__":{"x":1},"constructor":2}'));
        node_assert_1.default.deepEqual(Object.keys(carried), ['__proto__', 'constructor', 'a']);
        node_assert_1.default.equal(Object.getPrototypeOf(carried), Object.prototype);
    });
    (0, node_test_1.test)('a merge keeps the change each side made', () => {
        const base = text({ v: '1', dev: { tool: '~1.0.0' }, scripts: { build: 'tsc', gone: 'x' } });
        const local = text({
            v: '1', dev: { mine: '^1.0.0', tool: '~1.0.0' }, scripts: { build: 'tsc -b', gone: 'x' },
        });
        const incoming = text({ v: '2', dev: { tool: '~2.0.0' }, scripts: { build: 'tsc' } });
        const res = (0, keymerge_1.mergeKeys)(incoming, base, local);
        node_assert_1.default.deepEqual(res?.conflicts, []);
        node_assert_1.default.equal(res?.content, text({
            v: '2', dev: { mine: '^1.0.0', tool: '~2.0.0' }, scripts: { build: 'tsc -b' },
        }));
    });
    (0, node_test_1.test)('a key both sides set differently is a conflict, by its path', () => {
        const base = text({ scripts: { build: 'tsc' }, v: '1' });
        const res = (0, keymerge_1.mergeKeys)(text({ scripts: { build: 'tsc -p .' }, v: '2' }), base, text({ scripts: { build: 'make' }, v: '2' }));
        node_assert_1.default.deepEqual(res?.conflicts, ['scripts.build']);
    });
    (0, node_test_1.test)('the same change on both sides, null and absent are told apart', () => {
        const base = text({ a: 1, b: null });
        node_assert_1.default.deepEqual((0, keymerge_1.mergeKeys)(text({ a: 2 }), base, text({ a: 2, b: null })), { conflicts: [], content: text({ a: 2 }) });
        node_assert_1.default.deepEqual((0, keymerge_1.mergeKeys)(text({ a: 1, b: 0 }), base, text({ a: 1 }))?.conflicts, ['b']);
    });
    (0, node_test_1.test)('a merge that changes nothing returns the local file as written', () => {
        const local = '{"a":1,"b":2}';
        node_assert_1.default.equal((0, keymerge_1.mergeKeys)(text({ a: 1 }), text({ a: 1 }), local)?.content, local);
    });
    (0, node_test_1.test)('a side that is not a JSON object is left to a line merge', () => {
        node_assert_1.default.equal((0, keymerge_1.mergeKeys)('{}', '{}', 'not json'), undefined);
        node_assert_1.default.equal((0, keymerge_1.mergeKeys)('[]', '{}', '{}'), undefined);
    });
});
//# sourceMappingURL=keymerge.test.js.map
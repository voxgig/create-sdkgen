"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const node_assert_1 = require("node:assert");
const jostraca_1 = require("jostraca");
const scaffoldsource_1 = require("./scaffoldsource");
// The test records the scaffold writes for one entity.
function records(entity) {
    const written = {};
    let file = '';
    const inside = (_props, children) => children();
    const { BuildSDK } = (0, scaffoldsource_1.scaffoldSource)('BuildSDK.ts', {
        '@voxgig/struct': { size: (val) => Object.keys(val ?? {}).length },
        '@voxgig/sdkgen': {
            cmp: (fn) => (props) => fn({ ...props, ctx$: { model: {} } }),
            each: (map, fn) => Object.keys(map).sort().forEach((key) => fn(map[key])),
            Folder: inside,
            File: (props, children) => { file = props.name; children(); },
            Content: (text) => { written[file] = JSON.parse(text); },
        },
        '@voxgig/apidef': {
            KIT: 'kit',
            getModelPath: () => ({ [entity.name]: entity }),
            nom: (val) => (0, jostraca_1.camelify)(val.name),
        },
        'jostraca': { camelify: jostraca_1.camelify, lcf: jostraca_1.lcf },
    });
    BuildSDK({});
    return written[(0, jostraca_1.camelify)(entity.name) + 'TestData.json'];
}
const fields = (types) => Object.fromEntries(Object.entries(types).map(([n, t]) => [n, { n, t: '`$' + t + '`' }]));
const load = (...names) => ({ load: { points: [{ g: { params: names.map((n) => ({ n })) } }] } });
(0, node_test_1.describe)('test-records', () => {
    (0, node_test_1.test)('a field an operation finds a record by holds the value the test calls with', () => {
        const { existing, new: made } = records({
            name: 'menu', id: { field: 'id' }, op: load('handle', 'shop_id'),
            fields: fields({ handle: 'STRING', id: 'STRING', title: 'STRING' }),
        });
        (0, node_assert_1.deepEqual)(Object.values(existing.menu).map((ent) => [ent.id, ent.handle, ent.shop_id]), [['MENU00', 'HANDLE01', 'SHOP01'], ['MENU01', 'HANDLE01', 'SHOP01'], ['MENU02', 'HANDLE01', 'SHOP01']]);
        (0, node_assert_1.equal)('HANDLE01' === made.menu.menu_ref01.handle, false);
    });
    (0, node_test_1.test)('the id, and a field of another type, keep the values of their own', () => {
        const { existing } = records({
            name: 'tag', id: { field: 'name' }, op: load('name', 'rank'),
            fields: fields({ name: 'STRING', rank: 'INTEGER' }),
        });
        const made = Object.values(existing.tag);
        (0, node_assert_1.equal)(new Set(made.map((ent) => ent.name)).size, 3);
        (0, node_assert_1.equal)(made.every((ent) => 'NAME01' !== ent.name && 'number' === typeof ent.rank), true);
    });
});
//# sourceMappingURL=buildsdk.test.js.map
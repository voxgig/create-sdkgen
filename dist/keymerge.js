"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
exports.carryKeys = carryKeys;
exports.mergeKeys = mergeKeys;
// A JSON object file merged by key rather than by line, as a project's
// package.json is: npm rewrites the whole file when it adds a dependency.
const node_util_1 = require("node:util");
function isObject(value) {
    return null != value && 'object' === typeof value && !Array.isArray(value);
}
function parseObject(text) {
    try {
        const value = null == text ? undefined : JSON.parse(text);
        return isObject(value) ? value : undefined;
    }
    catch (err) {
        return undefined;
    }
}
function own(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}
function keysOf(first, then) {
    return [...new Set([...Object.keys(first), ...Object.keys(then)])];
}
function render(value) {
    return JSON.stringify(value, null, 2) + '\n';
}
// Object.fromEntries keeps a `__proto__` key as data, where assignment would not.
function carry(incoming, local) {
    return Object.fromEntries(keysOf(local, incoming).map((key) => {
        const inc = own(incoming, key);
        const loc = own(local, key);
        return [key, undefined === inc ? loc :
                isObject(inc) && isObject(loc) ? carry(inc, loc) : inc];
    }));
}
// The incoming copy sets every key it has; the local file keeps the keys only
// it has, at its own values and in its own order.
function carryKeys(incoming, local) {
    const inc = parseObject(incoming);
    const loc = parseObject(local);
    if (null == inc || null == loc) {
        return incoming;
    }
    const carried = render(carry(inc, loc));
    return carried === render(inc) ? incoming : carried;
}
function merge(base, local, incoming, path, conflicts) {
    if ((0, node_util_1.isDeepStrictEqual)(local, base)) {
        return incoming;
    }
    if ((0, node_util_1.isDeepStrictEqual)(incoming, base) || (0, node_util_1.isDeepStrictEqual)(incoming, local)) {
        return local;
    }
    if (isObject(local) && isObject(incoming) && (undefined === base || isObject(base))) {
        const before = base ?? {};
        return Object.fromEntries(keysOf(local, incoming)
            .map((key) => [key, merge(own(before, key), own(local, key), own(incoming, key), [...path, key], conflicts)])
            .filter((entry) => undefined !== entry[1]));
    }
    conflicts.push(path.join('.'));
    return local;
}
// Undefined when a side is not a JSON object, which leaves it to a line merge.
function mergeKeys(incoming, base, local) {
    const inc = parseObject(incoming);
    const bas = parseObject(base);
    const loc = parseObject(local);
    if (null == inc || null == bas || null == loc) {
        return undefined;
    }
    const conflicts = [];
    const merged = render(merge(bas, loc, inc, [], conflicts));
    return { content: merged === render(loc) ? local : merged, conflicts };
}
//# sourceMappingURL=keymerge.js.map
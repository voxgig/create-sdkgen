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
const PUBLISH = node_path_1.default.resolve(__dirname, '..', '.github', 'workflows', 'publish.yml');
// Each job's lines, and each of its top-level keys with the value on its own
// line or the entries indented under it. Enough for scalars, flow lists and
// one-level maps or block lists, which is all these facts are written as.
function jobs(text) {
    const found = {};
    let inJobs = false;
    let job = null;
    let key = null;
    for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
        if (/^\S/.test(line) && !line.startsWith('#')) {
            inJobs = 'jobs:' === line.trim();
            job = null;
            continue;
        }
        if (!inJobs) {
            continue;
        }
        const name = line.match(/^ {2}([\w-]+):\s*$/);
        if (null != name) {
            job = found[name[1]] = { lines: [], keys: {} };
            key = null;
            continue;
        }
        if (null == job) {
            continue;
        }
        job.lines.push(line);
        const top = line.match(/^ {4}([\w-]+):\s*(.*?)\s*$/);
        if (null != top) {
            key = top[1];
            job.keys[key] = '' === top[2] ? []
                : top[2].replace(/^\[|\]$/g, '').split(',').map((v) => v.trim()).filter(Boolean);
        }
        else if (null != key && /^ {6}\S/.test(line) && !line.trim().startsWith('#')) {
            job.keys[key].push(line.trim().replace(/^-\s*/, ''));
        }
        else if (/^ {4}\S/.test(line) && !line.trim().startsWith('#')) {
            key = null;
        }
    }
    return found;
}
(0, node_test_1.describe)('workflow', () => {
    const all = jobs(node_fs_1.default.readFileSync(PUBLISH, 'utf8'));
    (0, node_test_1.test)('the publish workflow has the keyless, publish and tag jobs', () => {
        (0, node_assert_1.deepEqual)(Object.keys(all).sort(), ['keyless', 'publish', 'tag']);
        (0, node_assert_1.ok)(all.publish.keys.permissions.includes('id-token: write'), 'the reader finds the publish job\'s own id-token');
    });
    (0, node_test_1.test)('publish needs keyless, and tag still needs publish', () => {
        (0, node_assert_1.ok)(all.publish.keys.needs.includes('keyless'), 'publish needs keyless');
        (0, node_assert_1.ok)(all.tag.keys.needs.includes('publish'), 'tag needs publish');
    });
    (0, node_test_1.test)('keyless holds contents: read and no id-token', () => {
        (0, node_assert_1.deepEqual)(all.keyless.keys.permissions, ['contents: read']);
        (0, node_assert_1.equal)(all.keyless.lines.some((line) => /id-token/.test(line.replace(/#.*$/, ''))), false);
    });
    (0, node_test_1.test)('keyless runs the keyless check', () => {
        (0, node_assert_1.ok)(all.keyless.lines.some((line) => /run:\s*node build\/keyless-check\.js\s*$/.test(line)));
    });
});
//# sourceMappingURL=workflow.test.js.map
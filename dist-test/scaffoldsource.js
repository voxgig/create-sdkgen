"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SRC = void 0;
exports.scaffoldSource = scaffoldSource;
const node_fs_1 = __importDefault(require("node:fs"));
const node_module_1 = __importDefault(require("node:module"));
const node_path_1 = __importDefault(require("node:path"));
const node_assert_1 = require("node:assert");
const SRC = node_path_1.default.resolve(__dirname, '..', 'project', 'standard', '.sdk', 'src');
exports.SRC = SRC;
// What a source of the standard scaffold exports, run with stand-ins for its imports, since it
// compiles only inside a project.
function scaffoldSource(name, stubs) {
    const js = node_module_1.default.stripTypeScriptTypes(node_fs_1.default.readFileSync(node_path_1.default.join(SRC, name), 'utf8'))
        .replace(/import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g, (_all, names, from) => `const {${names}} = stub(${JSON.stringify(from)})`)
        .replace(/export\s*\{([^}]*)\}/, 'return {$1}');
    return new Function('stub', js)((from) => {
        (0, node_assert_1.ok)(null != stubs[from], name + ' imports ' + from + ', which this test does not stand in for');
        return stubs[from];
    });
}
//# sourceMappingURL=scaffoldsource.js.map
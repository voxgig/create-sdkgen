"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.NAME_USAGE = exports.NAME_REQUIRED = void 0;
exports.askName = askName;
exports.interactive = interactive;
exports.nameProblem = nameProblem;
exports.terminalAsk = terminalAsk;
const Readline = __importStar(require("node:readline"));
const NAME_REQUIRED = 'The first argument must be the project name.';
exports.NAME_REQUIRED = NAME_REQUIRED;
const NAME_USAGE = NAME_REQUIRED + ' Usage: create-sdkgen <name> -d <spec>, as in ' +
    'npm create @voxgig/sdkgen@latest my-api -- -d ./openapi.yaml';
exports.NAME_USAGE = NAME_USAGE;
function nameProblem(name) {
    return '' === name ? NAME_REQUIRED : undefined;
}
function interactive(stdin = process.stdin, stdout = process.stdout) {
    return true === stdin.isTTY && true === stdout.isTTY;
}
// Lines typed ahead of their question are kept for it. A closed input (end of
// file, or Ctrl-C) ends the questions with an error rather than a hang.
function terminalAsk(input = process.stdin, output = process.stdout) {
    const rl = Readline.createInterface({ input, output });
    const lines = [];
    const waiting = [];
    let closed = false;
    rl.on('line', (line) => {
        const next = waiting.shift();
        null == next ? lines.push(line) : next.resolve(line);
    });
    rl.on('close', () => {
        closed = true;
        waiting.splice(0).forEach((next) => next.reject(new Error('No answer given.')));
    });
    rl.on('SIGINT', () => rl.close());
    return {
        question: (text) => new Promise((resolve, reject) => {
            if (0 < lines.length) {
                output.write(text + '\n');
                return resolve(lines.shift());
            }
            if (closed) {
                return reject(new Error('No answer given.'));
            }
            waiting.push({ resolve, reject });
            rl.setPrompt(text);
            rl.prompt();
        }),
        say: (text) => output.write(text + '\n'),
        close: () => rl.close(),
    };
}
async function askName(ask) {
    for (;;) {
        const name = (await ask.question('Project name (as in my-api): ')).trim();
        const problem = nameProblem(name);
        if (null == problem) {
            return name;
        }
        ask.say(problem);
    }
}
//# sourceMappingURL=prompt.js.map
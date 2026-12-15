"use strict";
/* Copyright (c) 2026 Richard Rodger, MIT License */
Object.defineProperty(exports, "__esModule", { value: true });
const node_stream_1 = require("node:stream");
const node_test_1 = require("node:test");
const node_assert_1 = require("node:assert");
const create_sdkgen_1 = require("../dist/create-sdkgen");
// Answers given in order, and what was asked and said.
function scripted(answers) {
    const asked = [];
    const said = [];
    return {
        asked,
        said,
        question: async (text) => {
            asked.push(text);
            const answer = answers.shift();
            if (undefined === answer) {
                throw new Error('asked more than the script answers: ' + text);
            }
            return answer;
        },
        say: (text) => said.push(text),
    };
}
(0, node_test_1.describe)('project-name-prompt', () => {
    (0, node_test_1.test)('an empty answer is refused as a missing name is, then asked again', async () => {
        const ask = scripted(['', '  ', ' petstore ']);
        (0, node_assert_1.equal)(await (0, create_sdkgen_1.askName)(ask), 'petstore');
        (0, node_assert_1.equal)(ask.asked.length, 3);
        (0, node_assert_1.deepEqual)(ask.said, [(0, create_sdkgen_1.nameProblem)(''), (0, create_sdkgen_1.nameProblem)('')]);
    });
    (0, node_test_1.test)('a name is refused only when empty', () => {
        (0, node_assert_1.equal)((0, create_sdkgen_1.nameProblem)('petstore'), undefined);
        (0, node_assert_1.equal)(typeof (0, create_sdkgen_1.nameProblem)(''), 'string');
    });
    (0, node_test_1.test)('only a terminal on both sides is interactive', () => {
        (0, node_assert_1.equal)((0, create_sdkgen_1.interactive)({ isTTY: true }, { isTTY: true }), true);
        (0, node_assert_1.equal)((0, create_sdkgen_1.interactive)({ isTTY: true }, {}), false);
        (0, node_assert_1.equal)((0, create_sdkgen_1.interactive)({}, { isTTY: true }), false);
    });
    (0, node_test_1.test)('the terminal reader answers each question from its input', async () => {
        const input = new node_stream_1.PassThrough();
        const output = new node_stream_1.PassThrough();
        const ask = (0, create_sdkgen_1.terminalAsk)(input, output);
        try {
            input.write('\npetstore\n');
            (0, node_assert_1.equal)(await (0, create_sdkgen_1.askName)(ask), 'petstore');
        }
        finally {
            ask.close();
        }
    });
    (0, node_test_1.test)('a closed input ends the questions with an error', async () => {
        const input = new node_stream_1.PassThrough();
        const ask = (0, create_sdkgen_1.terminalAsk)(input, new node_stream_1.PassThrough());
        const answer = ask.question('Project name: ');
        input.end();
        await (0, node_assert_1.rejects)(answer, /No answer given/);
        await (0, node_assert_1.rejects)(ask.question('again: '), /No answer given/);
    });
});
//# sourceMappingURL=prompt.test.js.map
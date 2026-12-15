/* Copyright (c) 2026 Richard Rodger, MIT License */


import { PassThrough } from 'node:stream'
import { describe, test } from 'node:test'
import { deepEqual, equal, rejects } from 'node:assert'

import { askName, interactive, nameProblem, terminalAsk } from '../dist/create-sdkgen'


// Answers given in order, and what was asked and said.
function scripted(answers: string[]) {
  const asked: string[] = []
  const said: string[] = []
  return {
    asked,
    said,
    question: async (text: string) => {
      asked.push(text)
      const answer = answers.shift()
      if (undefined === answer) {
        throw new Error('asked more than the script answers: ' + text)
      }
      return answer
    },
    say: (text: string) => said.push(text),
  }
}


describe('project-name-prompt', () => {

  test('an empty answer is refused as a missing name is, then asked again', async () => {
    const ask = scripted(['', '  ', ' petstore '])
    equal(await askName(ask), 'petstore')
    equal(ask.asked.length, 3)
    deepEqual(ask.said, [nameProblem('') as string, nameProblem('') as string])
  })

  test('a name is refused only when empty', () => {
    equal(nameProblem('petstore'), undefined)
    equal(typeof nameProblem(''), 'string')
  })

  test('only a terminal on both sides is interactive', () => {
    equal(interactive({ isTTY: true }, { isTTY: true }), true)
    equal(interactive({ isTTY: true }, {}), false)
    equal(interactive({}, { isTTY: true }), false)
  })

  test('the terminal reader answers each question from its input', async () => {
    const input = new PassThrough()
    const output = new PassThrough()
    const ask = terminalAsk(input, output)
    try {
      input.write('\npetstore\n')
      equal(await askName(ask), 'petstore')
    }
    finally {
      ask.close()
    }
  })

  test('a closed input ends the questions with an error', async () => {
    const input = new PassThrough()
    const ask = terminalAsk(input, new PassThrough())
    const answer = ask.question('Project name: ')
    input.end()
    await rejects(answer, /No answer given/)
    await rejects(ask.question('again: '), /No answer given/)
  })
})

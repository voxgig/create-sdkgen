/* Copyright (c) 2026 Richard Rodger, MIT License */

import * as Readline from 'node:readline'


// One question and its answer, and a line said between questions.
type Ask = {
  question: (text: string) => Promise<string>
  say: (text: string) => void
}

type TerminalAsk = Ask & { close: () => void }


const NAME_REQUIRED = 'The first argument must be the project name.'

const NAME_USAGE = NAME_REQUIRED + ' Usage: create-sdkgen <name> -d <spec>, as in ' +
  'npm create @voxgig/sdkgen@latest my-api -- -d ./openapi.yaml'


function nameProblem(name: string): string | undefined {
  return '' === name ? NAME_REQUIRED : undefined
}


function interactive(stdin: any = process.stdin, stdout: any = process.stdout): boolean {
  return true === stdin.isTTY && true === stdout.isTTY
}


// Lines typed ahead of their question are kept for it. A closed input (end of
// file, or Ctrl-C) ends the questions with an error rather than a hang.
function terminalAsk(input: any = process.stdin, output: any = process.stdout): TerminalAsk {
  const rl = Readline.createInterface({ input, output })
  const lines: string[] = []
  const waiting: { resolve: (line: string) => void, reject: (err: Error) => void }[] = []
  let closed = false

  rl.on('line', (line: string) => {
    const next = waiting.shift()
    null == next ? lines.push(line) : next.resolve(line)
  })
  rl.on('close', () => {
    closed = true
    waiting.splice(0).forEach((next) => next.reject(new Error('No answer given.')))
  })
  rl.on('SIGINT', () => rl.close())

  return {
    question: (text: string) => new Promise((resolve, reject) => {
      if (0 < lines.length) {
        output.write(text + '\n')
        return resolve(lines.shift() as string)
      }
      if (closed) {
        return reject(new Error('No answer given.'))
      }
      waiting.push({ resolve, reject })
      rl.setPrompt(text)
      rl.prompt()
    }),
    say: (text: string) => output.write(text + '\n'),
    close: () => rl.close(),
  }
}


async function askName(ask: Ask): Promise<string> {
  for (; ;) {
    const name = (await ask.question('Project name (as in my-api): ')).trim()
    const problem = nameProblem(name)
    if (null == problem) {
      return name
    }
    ask.say(problem)
  }
}


export type {
  Ask,
  TerminalAsk,
}


export {
  NAME_REQUIRED,
  NAME_USAGE,
  askName,
  interactive,
  nameProblem,
  terminalAsk,
}

/* Copyright (c) 2026 Richard Rodger, MIT License */


import Fs from 'node:fs'
import Module from 'node:module'
import Path from 'node:path'
import { ok } from 'node:assert'


const SRC = Path.resolve(__dirname, '..', 'project', 'standard', '.sdk', 'src')


// What a source of the standard scaffold exports, run with stand-ins for its imports, since it
// compiles only inside a project.
function scaffoldSource(name: string, stubs: Record<string, any>): any {
  const js = (Module as any).stripTypeScriptTypes(Fs.readFileSync(Path.join(SRC, name), 'utf8'))
    .replace(/import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g,
      (_all: string, names: string, from: string) => `const {${names}} = stub(${JSON.stringify(from)})`)
    .replace(/export\s*\{([^}]*)\}/, 'return {$1}')

  return new Function('stub', js)((from: string) => {
    ok(null != stubs[from], name + ' imports ' + from + ', which this test does not stand in for')
    return stubs[from]
  })
}


export {
  SRC,
  scaffoldSource,
}

/* Copyright (c) 2026 Richard Rodger, MIT License */


import Fs from 'node:fs'
import Module from 'node:module'
import Path from 'node:path'
import { before, describe, test } from 'node:test'
import { deepEqual, equal, match, ok, throws } from 'node:assert'


const SRC = Path.resolve(__dirname, '..', 'project', 'standard', '.sdk', 'src')

let rootPlan: (kit: any, Fail?: new (message: string) => Error) => any


// The scaffold compiles only inside a generated project, so RootPlan.ts is
// loaded from source with its types stripped.
before(async () => {
  const source = Fs.readFileSync(Path.join(SRC, 'RootPlan.ts'), 'utf8')
  const js = (Module as any).stripTypeScriptTypes(source)
  const mod = await import(
    'data:text/javascript;base64,' + Buffer.from(js).toString('base64'))
  rootPlan = mod.rootPlan
})


const targets = (...names: string[]) =>
  Object.fromEntries(names.map((name: string) => [name, { name }]))


describe('root-plan', () => {

  test('every target in its own folder, and the repository files, by default', () => {
    deepEqual(rootPlan({ target: targets('ts', 'go', 'py') }), {
      top: true,
      build: true,
      place: { go: 'folder', py: 'folder', ts: 'folder' },
    })
  })


  test('an inactive target is not generated', () => {
    const plan = rootPlan({
      target: { ...targets('go'), ts: { name: 'ts', active: false } },
    })
    deepEqual(plan.place, { go: 'folder' })
  })


  test('the top and build phases switch off independently', () => {
    const top = rootPlan({ phase: { top: { active: false } }, target: {} })
    equal(top.top, false)
    equal(top.build, true)

    const build = rootPlan({ phase: { build: { active: false } }, target: {} })
    equal(build.top, true)
    equal(build.build, false)
  })


  test('a target can be generated at the project root', () => {
    const plan = rootPlan({
      phase: { top: { active: false }, build: { active: false } },
      target: {
        ts: { name: 'ts', active: false },
        'seneca-provider': { name: 'seneca-provider', output: { root: true } },
      },
    })
    deepEqual(plan, {
      top: false,
      build: false,
      place: { 'seneca-provider': 'root' },
    })
  })


  test('only one target can take the project root', () => {
    throws(() => rootPlan({
      phase: { top: { active: false } },
      target: {
        a: { name: 'a', output: { root: true } },
        b: { name: 'b', output: { root: true } },
      },
    }), /Only one target .* 2 declare `output: root: true`: a, b\./)
  })


  test('a root target needs the repository files switched off', () => {
    throws(() => rootPlan({
      target: { p: { name: 'p', output: { root: true } } },
    }), /main: kit: phase: top: active: false/)
  })


  test('an inactive target does not claim the root', () => {
    const plan = rootPlan({
      phase: { top: { active: false } },
      target: {
        a: { name: 'a', output: { root: true } },
        b: { name: 'b', active: false, output: { root: true } },
      },
    })
    deepEqual(plan.place, { a: 'root' })
  })


  test('a model without targets plans none', () => {
    deepEqual(rootPlan({}), { top: true, build: true, place: {} })
    deepEqual(rootPlan(undefined), { top: true, build: true, place: {} })
  })


  test('failures take the caller\'s error type', () => {
    class Refusal extends Error { }
    try {
      rootPlan({ target: { p: { name: 'p', output: { root: true } } } }, Refusal)
      ok(false, 'expected a refusal')
    }
    catch (err: any) {
      ok(err instanceof Refusal, 'not the caller\'s error type: ' + err)
    }
  })


  // A plan the standard Root does not consult would pass every test above.
  test('the standard Root renders through the plan', () => {
    const root = Fs.readFileSync(Path.join(SRC, 'Root.ts'), 'utf8')
    match(root, /import \{ rootPlan \} from '\.\/RootPlan'/)
    match(root, /rootPlan\(model\.main\[KIT\], SdkGenError\)/)
    match(root, /if \(plan\.top\) \{\s*Top\(\{\}\)/)
    match(root, /if \(plan\.build\) \{\s*BuildSDK\(\{\}\)/)
    match(root, /plan\.place\[target\.name\]/)
  })

})


type Node = { name: string, props: any, children: Node[] }


// The standard Root, run with stand-ins for its imports that record the
// component tree it defines.
function rootTree(model: any): Node {
  const top: Node = { name: '', props: {}, children: [] }
  let at = top
  const ctx$ = { log: { debug: () => undefined } }

  const component = (name: string, body?: (props: any) => void) =>
    (props: any = {}, children?: () => void) => {
      const node: Node = { name, props, children: [] }
      at.children.push(node)
      const parent = at
      at = node
      try {
        body?.({ ...props, ctx$ })
        children?.()
      }
      finally {
        at = parent
      }
    }

  const unused = () => { throw new Error('the Root called a helper this test does not stand in for') }
  const each = (map: any, fn?: (item: any) => any) => {
    const items = Object.keys(map ?? {}).sort().map((key: string) => map[key])
    return null == fn ? items : items.map(fn)
  }

  const stubs: Record<string, any> = {
    '@voxgig/sdkgen': {
      names: () => undefined, cmp: (fn: any) => component(fn.name, fn), each, getx: unused,
      SdkGenError: Error,
      ...Object.fromEntries(['Project', 'Folder', 'Main', 'Entity', 'Feature', 'Readme',
        'AgentGuide', 'Test'].map((name: string) => [name, component(name)])),
    },
    '@voxgig/apidef': { KIT: 'kit' },
    '@voxgig/struct': { transform: unused, select: unused, ismap: unused },
    'jostraca': { PointUtil: { buildPoints: unused, SerialPoint: class { } }, Content: unused },
    './Top': { Top: component('Top') },
    './BuildSDK': { BuildSDK: component('BuildSDK') },
    './RootPlan': { rootPlan },
  }

  const js = (Module as any).stripTypeScriptTypes(Fs.readFileSync(Path.join(SRC, 'Root.ts'), 'utf8'))
    .replace(/import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g,
      (_all: string, names: string, from: string) => `const {${names}} = stub(${JSON.stringify(from)})`)
    .replace(/export\s*\{([^}]*)\}/, 'return {$1}')

  const { Root } = new Function('stub', js)((from: string) => {
    ok(null != stubs[from], 'the Root imports ' + from + ', which this test does not stand in for')
    return stubs[from]
  })

  Root({ model })
  return top
}


// sdkgen's ownerTarget: the target a child of the Root's Project belongs to.
function ownerTarget(node: Node, targets: Set<string>): string | undefined {
  if ('Folder' === node.name && targets.has(node.props.name)) {
    return node.props.name
  }
  const name = node.props.target?.name
  return targets.has(name) ? name : undefined
}


function within(node: Node): Node[] {
  return node.children.flatMap((child: Node) => [child, ...within(child)])
}


describe('standard-root', () => {

  // sdkgen generates, writes and releases one target before it defines the
  // next only for a target it finds among the Project's own children. A Root
  // that nests one deeper still generates, but holds every target at once.
  test('each target sits directly under the Project, so sdkgen writes one at a time', () => {
    const entity = { planet: { name: 'planet', active: true } }
    const feature = { test: { name: 'test', active: true } }

    for (const kit of [
      { target: targets('go', 'ts'), entity, feature },
      {
        phase: { top: { active: false } },
        target: {
          ts: { name: 'ts', active: false },
          'seneca-provider': { name: 'seneca-provider', output: { root: true } },
        },
        entity, feature,
      },
    ] as any[]) {
      const placed = Object.keys(rootPlan(kit).place)
      const named = new Set(Object.keys(kit.target)
        .filter((name: string) => false !== kit.target[name].active))
      const [root] = rootTree({ name: 'demo', main: { kit } }).children
      equal(root.children.length, 1, 'the Root defines one Project')
      const [project] = root.children
      equal(project.name, 'Project')

      deepEqual(placed.filter((name: string) =>
        !project.children.some((child: Node) => name === ownerTarget(child, named))), [],
      'a placed target has nothing of its own directly under the Project')

      for (const child of project.children) {
        const owner = ownerTarget(child, named)
        for (const node of within(child)) {
          const nested = ownerTarget(node, named)
          ok(null == nested || nested === owner,
            nested + ' is generated inside ' + child.name + ', not directly under the Project')
        }
      }
    }
  })

})

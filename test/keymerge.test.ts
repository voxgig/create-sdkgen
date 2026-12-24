/* Copyright (c) 2026 Richard Rodger, MIT License */

import { test, describe } from 'node:test'
import assert from 'node:assert'

import { carryKeys, mergeKeys } from '../dist/keymerge'


const text = (value: any) => JSON.stringify(value, null, 2) + '\n'


describe('keymerge', () => {

  test('a carried file takes every key the incoming copy sets', () => {
    const incoming = text({ name: 'b', scripts: { build: 'tsc' }, dev: { tool: '~2.0.0' } })
    const local = text({
      dev: { mine: '^1.0.0', tool: '~1.0.0' },
      scripts: { build: 'make', deploy: 'echo' },
      name: 'a',
      private: true,
    })

    assert.equal(carryKeys(incoming, local), text({
      dev: { mine: '^1.0.0', tool: '~2.0.0' },
      scripts: { build: 'tsc', deploy: 'echo' },
      name: 'b',
      private: true,
    }))
  })


  test('a carried file adds the keys only the incoming copy has', () => {
    const incoming = text({ a: 1, dev: { x: '1', y: '2' } })
    assert.equal(carryKeys(incoming, text({ dev: { x: '0' } })),
      text({ dev: { x: '1', y: '2' }, a: 1 }))
  })


  test('the incoming copy stands as written when nothing is carried', () => {
    const incoming = '{"a":1,\n "b":{"c":2}}\n'
    assert.equal(carryKeys(incoming, null), incoming)
    assert.equal(carryKeys(incoming, text({ a: 0, b: { c: 1 } })), incoming)
    assert.equal(carryKeys(incoming, '{ not json'), incoming)
    assert.equal(carryKeys(incoming, '[1, 2]'), incoming)
  })


  test('a key named like a prototype member is a key', () => {
    const carried = JSON.parse(carryKeys(text({ a: 1 }), '{"__proto__":{"x":1},"constructor":2}'))
    assert.deepEqual(Object.keys(carried), ['__proto__', 'constructor', 'a'])
    assert.equal(Object.getPrototypeOf(carried), Object.prototype)
  })


  test('a merge keeps the change each side made', () => {
    const base = text({ v: '1', dev: { tool: '~1.0.0' }, scripts: { build: 'tsc', gone: 'x' } })
    const local = text({
      v: '1', dev: { mine: '^1.0.0', tool: '~1.0.0' }, scripts: { build: 'tsc -b', gone: 'x' },
    })
    const incoming = text({ v: '2', dev: { tool: '~2.0.0' }, scripts: { build: 'tsc' } })

    const res = mergeKeys(incoming, base, local)

    assert.deepEqual(res?.conflicts, [])
    assert.equal(res?.content, text({
      v: '2', dev: { mine: '^1.0.0', tool: '~2.0.0' }, scripts: { build: 'tsc -b' },
    }))
  })


  test('a key both sides set differently is a conflict, by its path', () => {
    const base = text({ scripts: { build: 'tsc' }, v: '1' })
    const res = mergeKeys(
      text({ scripts: { build: 'tsc -p .' }, v: '2' }),
      base,
      text({ scripts: { build: 'make' }, v: '2' }))

    assert.deepEqual(res?.conflicts, ['scripts.build'])
  })


  test('the same change on both sides, null and absent are told apart', () => {
    const base = text({ a: 1, b: null })
    assert.deepEqual(mergeKeys(text({ a: 2 }), base, text({ a: 2, b: null })),
      { conflicts: [], content: text({ a: 2 }) })
    assert.deepEqual(mergeKeys(text({ a: 1, b: 0 }), base, text({ a: 1 }))?.conflicts, ['b'])
  })


  test('a merge that changes nothing returns the local file as written', () => {
    const local = '{"a":1,"b":2}'
    assert.equal(mergeKeys(text({ a: 1 }), text({ a: 1 }), local)?.content, local)
  })


  test('a side that is not a JSON object is left to a line merge', () => {
    assert.equal(mergeKeys('{}', '{}', 'not json'), undefined)
    assert.equal(mergeKeys('[]', '{}', '{}'), undefined)
  })
})

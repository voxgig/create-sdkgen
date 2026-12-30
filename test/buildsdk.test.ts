/* Copyright (c) 2026 Richard Rodger, MIT License */


import { describe, test } from 'node:test'
import { deepEqual, equal } from 'node:assert'

import { camelify, lcf } from 'jostraca'

import { scaffoldSource } from './scaffoldsource'


// The test records the scaffold writes for one entity.
function records(entity: any): any {
  const written: Record<string, any> = {}
  let file = ''
  const inside = (_props: any, children: () => void) => children()

  const { BuildSDK } = scaffoldSource('BuildSDK.ts', {
    '@voxgig/struct': { size: (val: any) => Object.keys(val ?? {}).length },
    '@voxgig/sdkgen': {
      cmp: (fn: any) => (props: any) => fn({ ...props, ctx$: { model: {} } }),
      each: (map: any, fn: (item: any) => void) => Object.keys(map).sort().forEach((key) => fn(map[key])),
      Folder: inside,
      File: (props: any, children: () => void) => { file = props.name; children() },
      Content: (text: string) => { written[file] = JSON.parse(text) },
    },
    '@voxgig/apidef': {
      KIT: 'kit',
      getModelPath: () => ({ [entity.name]: entity }),
      nom: (val: any) => camelify(val.name),
    },
    'jostraca': { camelify, lcf },
  })
  BuildSDK({})

  return written[camelify(entity.name) + 'TestData.json']
}


const fields = (types: Record<string, string>) =>
  Object.fromEntries(Object.entries(types).map(([n, t]) => [n, { n, t: '`$' + t + '`' }]))

const load = (...names: string[]) =>
  ({ load: { points: [{ g: { params: names.map((n) => ({ n })) } }] } })


describe('test-records', () => {

  test('a field an operation finds a record by holds the value the test calls with', () => {
    const { existing, new: made } = records({
      name: 'menu', id: { field: 'id' }, op: load('handle', 'shop_id'),
      fields: fields({ handle: 'STRING', id: 'STRING', title: 'STRING' }),
    })
    deepEqual(Object.values(existing.menu).map((ent: any) => [ent.id, ent.handle, ent.shop_id]),
      [['MENU00', 'HANDLE01', 'SHOP01'], ['MENU01', 'HANDLE01', 'SHOP01'], ['MENU02', 'HANDLE01', 'SHOP01']])
    equal('HANDLE01' === made.menu.menu_ref01.handle, false)
  })


  test('the id, and a field of another type, keep the values of their own', () => {
    const { existing } = records({
      name: 'tag', id: { field: 'name' }, op: load('name', 'rank'),
      fields: fields({ name: 'STRING', rank: 'INTEGER' }),
    })
    const made: any[] = Object.values(existing.tag)
    equal(new Set(made.map((ent) => ent.name)).size, 3)
    equal(made.every((ent) => 'NAME01' !== ent.name && 'number' === typeof ent.rank), true)
  })

})

/* Copyright (c) 2026 Richard Rodger, MIT License */


import Fs from 'node:fs'
import Path from 'node:path'
import { describe, test } from 'node:test'
import { deepEqual, equal, ok } from 'node:assert'


const PUBLISH = Path.resolve(__dirname, '..', '.github', 'workflows', 'publish.yml')


type Job = { lines: string[], keys: Record<string, string[]> }


// Each job's lines, and each of its top-level keys with the value on its own
// line or the entries indented under it. Enough for scalars, flow lists and
// one-level maps or block lists, which is all these facts are written as.
function jobs(text: string): Record<string, Job> {
  const found: Record<string, Job> = {}
  let inJobs = false
  let job: Job | null = null
  let key: string | null = null
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\S/.test(line) && !line.startsWith('#')) {
      inJobs = 'jobs:' === line.trim()
      job = null
      continue
    }
    if (!inJobs) {
      continue
    }
    const name = line.match(/^ {2}([\w-]+):\s*$/)
    if (null != name) {
      job = found[name[1]] = { lines: [], keys: {} }
      key = null
      continue
    }
    if (null == job) {
      continue
    }
    job.lines.push(line)
    const top = line.match(/^ {4}([\w-]+):\s*(.*?)\s*$/)
    if (null != top) {
      key = top[1]
      job.keys[key] = '' === top[2] ? []
        : top[2].replace(/^\[|\]$/g, '').split(',').map((v) => v.trim()).filter(Boolean)
    }
    else if (null != key && /^ {6}\S/.test(line) && !line.trim().startsWith('#')) {
      job.keys[key].push(line.trim().replace(/^-\s*/, ''))
    }
    else if (/^ {4}\S/.test(line) && !line.trim().startsWith('#')) {
      key = null
    }
  }
  return found
}


describe('workflow', () => {

  const all = jobs(Fs.readFileSync(PUBLISH, 'utf8'))

  test('the publish workflow has the keyless, publish and tag jobs', () => {
    deepEqual(Object.keys(all).sort(), ['keyless', 'publish', 'tag'])
    ok(all.publish.keys.permissions.includes('id-token: write'),
      'the reader finds the publish job\'s own id-token')
  })

  test('publish needs keyless, and tag still needs publish', () => {
    ok(all.publish.keys.needs.includes('keyless'), 'publish needs keyless')
    ok(all.tag.keys.needs.includes('publish'), 'tag needs publish')
  })

  test('keyless holds contents: read and no id-token', () => {
    deepEqual(all.keyless.keys.permissions, ['contents: read'])
    equal(all.keyless.lines.some((line) => /id-token/.test(line.replace(/#.*$/, ''))), false)
  })

  test('keyless runs the keyless check', () => {
    ok(all.keyless.lines.some((line) => /run:\s*node build\/keyless-check\.js\s*$/.test(line)))
  })
})

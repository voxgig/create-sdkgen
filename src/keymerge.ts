/* Copyright (c) 2026 Richard Rodger, MIT License */

// A JSON object file merged by key rather than by line, as a project's
// package.json is: npm rewrites the whole file when it adds a dependency.

import { isDeepStrictEqual } from 'node:util'


type JsonObject = Record<string, any>

type KeyMerge = {
  content: string

  // Dotted paths of the keys both sides set differently.
  conflicts: string[]
}


function isObject(value: any): value is JsonObject {
  return null != value && 'object' === typeof value && !Array.isArray(value)
}


function parseObject(text: string | null): JsonObject | undefined {
  try {
    const value = null == text ? undefined : JSON.parse(text)
    return isObject(value) ? value : undefined
  }
  catch (err: any) {
    return undefined
  }
}


function own(obj: JsonObject, key: string): any {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined
}


function keysOf(first: JsonObject, then: JsonObject): string[] {
  return [...new Set([...Object.keys(first), ...Object.keys(then)])]
}


function render(value: JsonObject): string {
  return JSON.stringify(value, null, 2) + '\n'
}


// Object.fromEntries keeps a `__proto__` key as data, where assignment would not.
function carry(incoming: JsonObject, local: JsonObject): JsonObject {
  return Object.fromEntries(keysOf(local, incoming).map((key: string) => {
    const inc = own(incoming, key)
    const loc = own(local, key)
    return [key, undefined === inc ? loc :
      isObject(inc) && isObject(loc) ? carry(inc, loc) : inc]
  }))
}


// The incoming copy sets every key it has; the local file keeps the keys only
// it has, at its own values and in its own order.
function carryKeys(incoming: string, local: string | null): string {
  const inc = parseObject(incoming)
  const loc = parseObject(local)

  if (null == inc || null == loc) {
    return incoming
  }

  const carried = render(carry(inc, loc))
  return carried === render(inc) ? incoming : carried
}


function merge(
  base: any, local: any, incoming: any, path: string[], conflicts: string[],
): any {
  if (isDeepStrictEqual(local, base)) {
    return incoming
  }

  if (isDeepStrictEqual(incoming, base) || isDeepStrictEqual(incoming, local)) {
    return local
  }

  if (isObject(local) && isObject(incoming) && (undefined === base || isObject(base))) {
    const before = base ?? {}
    return Object.fromEntries(keysOf(local, incoming)
      .map((key: string) => [key, merge(own(before, key), own(local, key),
        own(incoming, key), [...path, key], conflicts)])
      .filter((entry: any[]) => undefined !== entry[1]))
  }

  conflicts.push(path.join('.'))
  return local
}


// Undefined when a side is not a JSON object, which leaves it to a line merge.
function mergeKeys(incoming: string, base: string, local: string): KeyMerge | undefined {
  const inc = parseObject(incoming)
  const bas = parseObject(base)
  const loc = parseObject(local)

  if (null == inc || null == bas || null == loc) {
    return undefined
  }

  const conflicts: string[] = []
  const merged = render(merge(bas, loc, inc, [], conflicts))

  return { content: merged === render(loc) ? local : merged, conflicts }
}


export type {
  KeyMerge,
}

export {
  carryKeys,
  mergeKeys,
}

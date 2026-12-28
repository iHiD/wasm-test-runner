// Instantiates main.wasm in the current folder and calls the function it exports as "main".
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { format } from 'node:util'
import { WasmRunner } from '@exercism/wasm-lib'
import { flush, send } from './events.mjs'
import { readTable, wasmFrames } from './line-table.mjs'

const table = readTable()
Error.stackTraceLimit = 20

// A world's library asks this for the line of main.wat that called it, and
// sends the runner's events before it writes each call.
globalThis.worldsRunner = {
  line(stack) {
    if (table.lines.size === 0) return undefined
    return wasmFrames(stack, table)[0]?.line ?? 0
  },
  flush,
}

// Each print goes through console.log in the track's WasmRunner, so each one
// is sent as @stdout_written, with the line of main.wat that called it.
console.log = (...values) => {
  const line = wasmFrames(new Error().stack, table)[0]?.line
  send('stdout_written', line || '', `${format(...values)}\n`)
}

const module = new WebAssembly.Module(readFileSync('main.wasm'))

// WasmRunner's constructor instantiates a module with the track's imports and
// no others. This runner is made without the constructor, so the program can
// import from files in its folder too.
const runner = Object.create(WasmRunner.prototype)

const imports = { console: {}, math: { random: Math.random } }
for (const name of Object.getOwnPropertyNames(WasmRunner.prototype)) {
  if (name.startsWith('log_')) {
    imports.console[name] = runner[name].bind(runner)
  }
}

// Any other module the program imports from is a file in the folder: "maze" is maze.mjs.
// The file's default export is a function that takes the runner and returns the module's functions.
for (const { module: name } of WebAssembly.Module.imports(module)) {
  if (name in imports) {
    continue
  }

  const file = resolve(`${name}.mjs`)
  if (!/^[\w-]+$/.test(name) || !existsSync(file)) {
    console.error(
      `main.wat imports from "${name}", and the folder has no ${name}.mjs.`
    )
    process.exit(1)
  }

  const library = await import(pathToFileURL(file).href)
  imports[name] = library.default(runner)
}

runner.instance = new WebAssembly.Instance(module, imports)

if (typeof runner.exports.main !== 'function') {
  console.error('main.wat has to export a function named "main".')
  process.exit(1)
}

runner.exports.main()

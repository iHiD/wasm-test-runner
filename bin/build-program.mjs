// Compiles main.wat in the current folder to main.wasm, as a test file does.
import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { compileWat } from '@exercism/wasm-lib'
import { sendCompileErrors } from './compile-errors.mjs'
import { close, send } from './events.mjs'
import {
  TABLE_FILE,
  assemble,
  functionNames,
  printWithLines,
  writeTable,
} from './line-table.mjs'
import { TRACE_FILE, trace } from './trace-program.mjs'

rmSync('main.wasm', { force: true })
rmSync(TABLE_FILE, { force: true })
rmSync(TRACE_FILE, { force: true })

// The track's compiler checks the program, so its errors read as they do in
// the track's tests.
let buffer
try {
  ;({ buffer } = await compileWat('main.wat'))
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  console.error(message)
  if (sendCompileErrors(message) === 0) {
    send('error_raised', 'compile', '', '', message)
  }
  close()
  process.exit(1)
}

// wasm-tools builds the module that runs, with a table of the line of each
// instruction. If it can't, the track's own build runs with no table.
try {
  assemble('main.wat', 'main.wasm')
  const { printed, lines } = printWithLines('main.wasm')
  let table = { lines, names: functionNames(printed) }

  // The traced copy reports each line it runs. If it can't be built, the
  // plain main.wasm runs, and run-program.sh leaves executed_lines out of
  // @launched.
  try {
    table = trace(printed, lines, 'main.traced.wasm')
    renameSync('main.traced.wasm', 'main.wasm')
  } catch {
    rmSync(TRACE_FILE, { force: true })
  }
  writeTable(table.lines, table.names)
} catch {
  writeFileSync('main.wasm', buffer)
  rmSync(TABLE_FILE, { force: true })
}

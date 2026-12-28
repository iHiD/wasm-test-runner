// Builds a copy of main.wat that reports each line it runs and each variable
// it sets, by calling functions that it imports from "__worlds".
//
// The rewrite works on wasm-tools' printed form of the module, which has one
// instruction on each line and a name for every function, local and label,
// so it never parses the student's own layout. The line table says which line
// of main.wat each instruction came from.
import { writeFileSync } from 'node:fs'
import { assemble, functionNames, printWithLines } from './line-table.mjs'

export const TRACE_FILE = 'main.trace.json'

const NUMBER_TYPES = ['i32', 'i64', 'f32', 'f64']

// After these, the next instruction may be reached from somewhere other than
// the instruction above it, so it reports its line even when the line above
// had the same number. The tracer leaves out a repeat of the line that is
// running, so "(if (x) (then (call $move)))" on one line is one step.
const OPENERS = [
  'block',
  'if',
  'else',
  'end',
  'try',
  'try_table',
  'catch',
  'catch_all',
]

// These run nothing themselves, so they get no line call of their own.
const STRUCTURE = ['end', 'else', 'catch', 'catch_all', 'delegate']

// "$count" is shown as the student wrote it. A local with no name, which
// --name-unnamed calls "$#local1", is shown as "local 1".
function displayName(name) {
  const unnamed = /^\$#(local|global)(\d+)$/.exec(name)
  return unnamed ? `${unnamed[1]} ${unnamed[2]}` : name
}

// Returns the traced text, and the line of main.wat for each of its lines.
export function rewrite(printed, lines) {
  const names = []
  const out = []
  const sourceLines = []
  const emit = (text, line) => {
    out.push(text)
    sourceLines.push(line ?? null)
  }

  const variable = (name, type, line) => {
    if (!NUMBER_TYPES.includes(type)) return ''
    names.push(displayName(name))
    return ` i32.const ${line} i32.const ${
      names.length - 1
    } call $__worlds_var_${type}`
  }
  const lineCall = (line, always) =>
    `i32.const ${line} i32.const ${always ? 1 : 0} call $__worlds_line `

  const globals = {}
  for (const { text, indent } of printed) {
    if (indent !== 2) continue
    const global =
      /^\((?:import "[^"]*" "[^"]*" \()?global (\$\S+) \(;\d+;\) \(mut (\w+)\)/.exec(
        text
      )
    if (global) globals[global[1]] = global[2]
  }

  let importsAdded = false
  let inFunction = false
  let locals = {}
  let params = []
  let previousLine = null
  let next = null
  let firstInstruction = false

  for (const item of printed) {
    const { raw, text, indent } = item
    if (text === undefined) {
      emit(raw)
      continue
    }
    // The line table of main.wat is left out, and the traced module gets its own.
    if (text.startsWith('(@custom ".debug_')) continue

    if (indent === 2) {
      if (!importsAdded && !/^\((type|import|rec) /.test(text)) {
        emit(
          '  (import "__worlds" "line" (func $__worlds_line (param i32 i32)))'
        )
        for (const type of NUMBER_TYPES) {
          emit(
            `  (import "__worlds" "var_${type}" (func $__worlds_var_${type} (param ${type} i32 i32)))`
          )
        }
        importsAdded = true
      }
      inFunction = text.startsWith('(func ')
      if (inFunction) {
        locals = {}
        for (const [, name, type] of text.matchAll(
          /\(param (\$\S+) (\w+)\)/g
        )) {
          locals[name] = type
        }
        params = Object.entries(locals)
        previousLine = null
        firstInstruction = true
      }
      emit(`  ${text}`)
      continue
    }

    if (!inFunction) {
      emit(' '.repeat(indent) + text)
      continue
    }

    if (text.startsWith('(local ')) {
      for (const [, name, type] of text.matchAll(/\(local (\$\S+) (\w+)\)/g)) {
        locals[name] = type
      }
      emit(' '.repeat(indent) + text)
      continue
    }

    const line = lines.get(item.offset)
    const op = text.split(' ')[0]
    let before = ''
    let after = ''

    if (line !== undefined && !STRUCTURE.includes(op)) {
      if (firstInstruction) {
        // A function's parameters are reported on its first line.
        before = lineCall(line, true)
        for (const [name, type] of params) {
          const report = variable(name, type, line)
          if (report) before += `local.get ${name}${report} `
        }
        firstInstruction = false
      } else if (next === 'loop') {
        before = lineCall(line, true)
      } else if (next === 'opened' || line !== previousLine) {
        before = lineCall(line, false)
      }
      previousLine = line
      next = null
    }

    if (op === 'loop') next = 'loop'
    else if (OPENERS.includes(op)) next = 'opened'

    const set = /^(local\.set|local\.tee|global\.set) (\$\S+)/.exec(text)
    if (set && line !== undefined) {
      const type = set[1] === 'global.set' ? globals[set[2]] : locals[set[2]]
      const report = variable(set[2], type, line)
      if (report)
        after = ` ${set[1] === 'global.set' ? 'global' : 'local'}.get ${
          set[2]
        }${report}`
    }

    emit(' '.repeat(indent) + before + text + after, line)
  }

  return { text: out.join('\n'), sourceLines, names }
}

// Builds the traced main.wasm from the module in lines.wasm, and returns the
// line table of the traced module.
export function trace(printed, lines, wasmFile) {
  const { text, sourceLines, names } = rewrite(printed, lines)
  writeFileSync('main.traced.wat', text)
  assemble('main.traced.wat', wasmFile)

  // The traced module's own line table points at main.traced.wat, whose lines
  // each come from one line of main.wat.
  const traced = printWithLines(wasmFile)
  const table = new Map()
  for (const [offset, tracedLine] of traced.lines) {
    const line = sourceLines[tracedLine - 1]
    if (line !== null && line !== undefined) table.set(offset, line)
  }

  writeFileSync(TRACE_FILE, JSON.stringify({ names }))
  return { lines: table, names: functionNames(traced.printed) }
}

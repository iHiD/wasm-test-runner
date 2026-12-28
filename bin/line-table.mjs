// Builds main.wasm with wasm-tools, and a table from each instruction's place
// in it to its line in main.wat. The table gives a line to every WebAssembly
// frame in a JavaScript stack, so a print, a world call or a trap knows the
// line of main.wat it came from.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

export const TABLE_FILE = 'main.lines.json'

export function wasmTools(...args) {
  return execFileSync(process.env.WASM_TOOLS ?? 'wasm-tools', args, {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

// Assembles a text file into a module with a DWARF line table, which maps
// each instruction to its line and column in the text file.
export function assemble(watFile, wasmFile) {
  wasmTools('parse', '--generate-dwarf', 'lines', watFile, '-o', wasmFile)
}

// Prints a module with one instruction on each line, and the place of each
// one, as in "(;@9f    ;)        call $can_move". --name-unnamed gives every
// function, local and label a name, so a rewriter never has to count indexes.
// Returns the printed lines, each with its place and text, and the line of
// the assembled text file that each place came from.
export function printWithLines(wasmFile) {
  const printed = wasmTools(
    'print',
    '--print-offsets',
    '--name-unnamed',
    wasmFile
  )
    .split('\n')
    .map((raw) => {
      const match = /^\(;@([0-9a-f]+)\s*;\)( *)(.*)$/.exec(raw)
      return match
        ? {
            raw,
            offset: parseInt(match[1], 16),
            indent: match[2].length,
            text: match[3],
          }
        : { raw }
    })

  // Only the places of instructions inside a function body are in the line
  // table, and wasm-tools stops at the first place that isn't.
  const places = []
  let inFunction = false
  for (const item of printed) {
    if (item.offset === undefined) continue
    if (item.indent === 2) inFunction = item.text.startsWith('(func ')
    else if (inFunction) places.push(item.offset)
  }

  const lines = new Map()
  if (places.length > 0) {
    const output = wasmTools(
      'addr2line',
      wasmFile,
      ...places.map((place) => `0x${place.toString(16)}`)
    )
    for (const row of output.split('\n')) {
      const match = /^0x([0-9a-f]+): .*:(\d+):(\d+)$/.exec(row)
      if (match) lines.set(parseInt(match[1], 16), Number(match[2]))
    }
  }

  return { printed, lines }
}

// The name of each function, as the student wrote it, by its index. A
// function with no name of its own takes the name it is exported as.
// --name-unnamed names it "$#func5". In a module built from printed text, that
// name is kept, and printing it again gives "$"#func7 #func2"".
const NAME = String.raw`\$(?:"[^"]*"|\S+)`
const EXPORT = new RegExp(
  String.raw`^\(export "((?:[^"\\]|\\.)*)" \(func (${NAME})\)\)`
)
const FUNC = new RegExp(
  String.raw`^\((?:import "[^"]*" "[^"]*" \()?func (${NAME})(?: \(@name "[^"]*"\))? \(;(\d+);\)`
)

export function functionNames(printed) {
  const names = []
  const exported = new Map()
  for (const { text } of printed) {
    const match = text === undefined ? null : EXPORT.exec(text)
    if (match) exported.set(match[2], match[1])
  }
  for (const { text, indent } of printed) {
    const match = text === undefined || indent !== 2 ? null : FUNC.exec(text)
    if (!match) continue
    const [, name, index] = match
    names[Number(index)] = name.includes('#func')
      ? exported.get(name) ?? `function ${index}`
      : name
  }
  return names
}

export function writeTable(lines, names) {
  writeFileSync(TABLE_FILE, JSON.stringify({ lines: [...lines], names }))
}

export function readTable() {
  try {
    const { lines, names } = JSON.parse(readFileSync(TABLE_FILE, 'utf8'))
    return { lines: new Map(lines), names }
  } catch {
    return { lines: new Map(), names: [] }
  }
}

// The line of the instruction at a place. A frame at a place with no
// instruction, such as a function's start when the stack overflows, takes the
// line of the next instruction.
function lineAt(place, table) {
  const line = table.lines.get(place)
  if (line !== undefined) return line
  table.places ??= [...table.lines.keys()].sort((a, b) => a - b)
  const next = table.places.find((other) => other > place)
  return next === undefined ? 0 : table.lines.get(next)
}

// Each WebAssembly frame in a stack is written as
// "at walk (wasm://wasm/fc0f4a6e:wasm-function[4]:0x95)", and 0x95 is the
// place of the frame's instruction in main.wasm. Returns the frames innermost
// first, each with its line (0 when the table has none) and its function.
export function wasmFrames(stack, table) {
  const frames = []
  for (const match of (stack ?? '').matchAll(
    /wasm:\/\/wasm\/[^:]*:wasm-function\[(\d+)\]:0x([0-9a-f]+)/g
  )) {
    const index = Number(match[1])
    frames.push({
      line: lineAt(parseInt(match[2], 16), table),
      function: table.names[index] ?? `function ${index}`,
    })
  }
  return frames
}

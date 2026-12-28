// Sends events, such as @line_started, to the caller on the calls pipe.
// Events wait in a buffer, and are written before each world call and when
// the process ends, so they stay in order with the calls and cost one write
// for many events.
import { closeSync, openSync, writeSync } from 'node:fs'

let pipe
let buffer = []

const escape = (field) =>
  String(field)
    .replaceAll('\\', '\\\\')
    .replaceAll('\t', '\\t')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')

export function send(name, ...fields) {
  if (!process.env.INTEROP_CALLS) return
  buffer.push(`@${name}\t${fields.map(escape).join('\t')}\n`)
  if (buffer.length >= 4096) flush()
}

export function flush() {
  if (buffer.length === 0) return
  pipe ??= openSync(process.env.INTEROP_CALLS, 'w')
  writeSync(pipe, buffer.join(''))
  buffer = []
}

export function close() {
  flush()
  if (pipe !== undefined) closeSync(pipe)
  pipe = undefined
}

process.on('exit', flush)

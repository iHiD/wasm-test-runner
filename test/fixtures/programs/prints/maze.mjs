// A small copy of a caller's library, so the tests can run a real program.
// Each function sends its name and line to the caller over one pipe and reads the reply from the other.
import { openSync, readSync, writeSync } from 'node:fs'

const calls = openSync(process.env.INTEROP_CALLS, 'w')
const replies = openSync(process.env.INTEROP_REPLIES, 'r')
const byte = Buffer.alloc(1)

function exec(name) {
  globalThis.worldsRunner?.flush()
  const line = globalThis.worldsRunner?.line(new Error().stack) ?? 0
  writeSync(calls, `${name}\t${line}\n`)

  const bytes = []
  while (readSync(replies, byte, 0, 1, null) === 1 && byte[0] !== 10) {
    bytes.push(byte[0])
  }
  const [status, value] = Buffer.from(bytes).toString().split('\t')
  if (status === 'done') process.exit(0)
  if (status !== 'ok') process.exit(1)
  return value
}

export default () => ({
  move() {
    exec('move')
  },
  can_move() {
    return exec('can_move') === 'true' ? 1 : 0
  },
})

exec('program_started')

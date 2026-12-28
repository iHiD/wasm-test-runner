// The functions that a traced main.wasm imports from "__worlds". They send
// @line_started for each line that runs and @variable_changed for each
// variable that a line sets.
import { existsSync, readFileSync } from 'node:fs'
import { send } from './events.mjs'
import { TRACE_FILE } from './trace-program.mjs'

const LINE_LIMIT = 10000

export function tracerImports() {
  if (!existsSync(TRACE_FILE)) return undefined
  const { names } = JSON.parse(readFileSync(TRACE_FILE, 'utf8'))

  let current = null
  let count = 0
  let stopped = false

  const variable = (value, line, id) => {
    if (!stopped) send('variable_changed', line, names[id], String(value))
  }

  return {
    // "always" is 1 for a function's first line and the first line of each
    // turn of a loop. Other lines are left out when they repeat the line that
    // is running.
    line(line, always) {
      if (stopped || (!always && line === current)) return
      current = line
      if (++count > LINE_LIMIT) {
        stopped = true
        send('lines_stopped', line)
        return
      }
      send('line_started', line)
    },
    var_i32: variable,
    var_i64: variable,
    var_f32: variable,
    var_f64: variable,
  }
}

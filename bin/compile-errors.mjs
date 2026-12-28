// Turns the track compiler's message into one @error_raised for each error.
// wabt writes each error as its place, the source line and a caret:
//
//   parseWat failed:
//   main.wat:5:11: error: undefined function variable "$moev"
//       (call $moev)
//             ^^^^^
import { send } from './events.mjs'

const ERROR = /^(.*?):(\d+):(\d+): error: (.*)$/

// Errors in names, such as a call to a function that doesn't exist, come
// from wabt's parser too, but they are compile errors.
const COMPILE_ERRORS = /^(undefined |redefinition of |duplicate )/

export function sendCompileErrors(message) {
  const lines = message.split('\n')
  const parsing = lines[0].startsWith('parseWat')
  const errors = []
  for (let index = 0; index < lines.length; index++) {
    const match = ERROR.exec(lines[index])
    if (!match) continue
    const [, file, line, column, text] = match
    const raw = lines.slice(index, index + 3).join('\n')
    const kind = parsing && !COMPILE_ERRORS.test(text) ? 'syntax' : 'compile'
    errors.push({ kind, line, column, text, file, raw })
  }

  // After a syntax error the parser's later errors are often knock-on
  // errors, so only the first one is sent.
  const first = errors.find(({ kind }) => kind === 'syntax')
  for (const error of first ? [first] : errors) {
    send(
      'error_raised',
      error.kind,
      error.line,
      '',
      error.text,
      'file',
      error.file,
      'start_column',
      error.column,
      'raw',
      error.raw
    )
  }
  return errors.length
}

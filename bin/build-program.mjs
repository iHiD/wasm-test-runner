// Compiles main.wat in the current folder to main.wasm, as a test file does.
import { rmSync, writeFileSync } from 'node:fs'
import { compileWat } from '@exercism/wasm-lib'

rmSync('main.wasm', { force: true })

try {
  const { buffer } = await compileWat('main.wat')
  writeFileSync('main.wasm', buffer)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

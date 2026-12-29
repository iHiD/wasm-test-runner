# Exercism WebAssembly Test Runner

[![wasm-test-runner / deploy](https://github.com/exercism/wasm-test-runner/actions/workflows/deploy.yml/badge.svg)](https://github.com/exercism/wasm-test-runner/actions/workflows/deploy.yml) [![wasm-test-runner / main](https://github.com/exercism/wasm-test-runner/actions/workflows/ci.js.yml/badge.svg)](https://github.com/exercism/wasm-test-runner/actions/workflows/ci.js.yml)

The Docker image for automatically run tests on WebAssembly solutions submitted to [exercism][web-exercism].

> At this moment, the input path _must_ be relative to the `package.json` of this repository.
> `jest` doesn't like running outside of its tree.
> This might change in the future.

## Installation

Clone this repository and then run:

```shell
pnpm install
```

You'll need at least Node LTS for this to work.

```shell
pnpm build
```

## Usage

If you're developing this, you can run this via `pnpm` or the provided shell script.

- `.sh` enabled systems (UNIX, WSL): `pnpm execute:dev`
- `.bat` fallback (cmd.exe, Git Bash for Windows): _unsupported_

You'll want these `:dev` variants because it will _build_ the required code (it will transpile from TypeScript to JavaScript, which is necessary to run this in Node environments, unlike Deno environments).
When on Windows, if you're using Git Bash for Windows or a similar terminal, the `.sh` files will work, but will open a new window (which closes after execution).
The `.bat` scripts will work in the same terminal.
In this case it might be much easier to run `bin/run.sh` directly, so a new shell won't open.

You can also manually build using `pnpm` or `pnpm build`, and then run the script directly: `./bin/run.sh arg1 arg2 arg3`.

## Running the Solution's Tests

To run a solution's tests, do the following:

1. Open terminal in project's root
2. Run `./bin/run.sh <exercise-slug> <path-to-solution-folder> [<path-to-output-folder>]`

For example:

```shell
$ ./bin/run.sh two-fer ./test/fixtures/two-fer/pass

Using reporter : **/dist/reporter.js
Using test-root: **/test/fixtures/two-fer/pass/
Using base-root: **/
Using setup-env: **/dist/jest/setup.js

test/fixtures/two-fer/pass/ matches test/fixtures/two-fer/pass/. Not copying anything.
Using test/fixtures/two-fer/pass/.meta/config.json as base configuration
Enabling tests in test/fixtures/two-fer/pass/two-fer.spec.js
Determining test suites to run...
Find the output at:
test/fixtures/two-fer/pass/results.json
```

## Running the Tests of a Remote Solution

Instead of passing in an `<exercises-slug>` and `<path-to-solution-folder>`, you can also directly pass in an `https://exercism.io` url, as long as you have the `exercism` CLI installed.

You can pass the following type of URLs:

- Published solutions: `/tracks/wasm/exercises/<slug>/<id>`
- Mentor solutions: `/mentor/solutions/<id>`
- Your solutions: `/my/solutions/<id>`
- Private solutions: `/solutions/<id>`

For example:

```
$ ./bin/run.sh https://exercism.io/my/solutions/a7d1b71693fb4298a3a99bd352dd4d74
Exercism remote UUID: a7d1b71693fb4298a3a99bd352dd4d74

Downloaded to
C:\Users\Derk-Jan\Exercism\javascript\clock

...

Determining test suites to run...
Find the output at:
./tmp/clock/a7d1b71693fb4298a3a99bd352dd4d74/clock/results.json
```

As you can see, it will be copied to a local directory.
It's up to you to clean-up this directory.

## Running the Solution's Tests in Docker container

_This script is provided for testing purposes_

To run a solution's test in the Docker container, do the following:

1. Open terminal in project's root
2. Run `./bin/run-in-docker.sh <exercise-slug> <relative-path-to-solution-folder>`

## Running a program

A caller that runs one program several times builds it once, so building and running are two scripts.

`bin/build-program.sh <program-dir>` compiles `main.wat` in that folder to `main.wasm`, with the `compileWat` function that a test file uses.
The compiler's errors go to the error output in the form `main.wat:5:11: error:`, and a program that doesn't compile gives exit code 1.
Once the program compiles, `wasm-tools` builds the `main.wasm` that runs, with a DWARF line table, and the build writes `main.lines.json` from that table.
It gives the line of `main.wat` for each instruction's place in `main.wasm`.
If `wasm-tools` fails, the build writes the track compiler's `main.wasm` and no table.

`bin/run-program.sh <program-dir>` runs the built program once with Node, from that folder.
It instantiates `main.wasm` and calls the function the module exports as `main`.
The program can import the `console` and `math` functions that an exercise can.
Any other module it imports from is a file in the folder, so `(import "maze" "move" (func $move))` needs `maze.mjs`.
The file's default export is a function that takes the `WasmRunner` and returns the module's functions.
The caller sets `INTEROP_CALLS` and `INTEROP_REPLIES` to the paths of two named pipes before it starts the script.
The program inherits them, and its library uses them to send each call to the caller and read the reply.
The program's output, error output and exit code are its own.
A world's library calls `globalThis.worldsRunner.line(new Error().stack)` to find the line of `main.wat` that called it, from the nearest WebAssembly frame in the stack and `main.lines.json`.
It gives `undefined` when the build wrote no table.
The library calls `globalThis.worldsRunner.flush()` before it writes each call, so the runner's events on the calls pipe stay in order with the calls.

`bin/build-program.sh` and `bin/run-program.sh` each start by sending one line on the calls pipe, which names the runner's features: `@launched`, then `tests.results_per_test`, `tests.task_ids`, `programs.stdout`, `programs.executed_lines`, `programs.structured_errors` and `programs.stdout_per_line`, separated by tabs.

### Executed lines

`bin/trace-program.mjs` builds a copy of the program that reports each line it runs, and the build runs that copy as `main.wasm`.
It works on the text that `wasm-tools print --print-offsets --name-unnamed` gives, which has one instruction on each line and a name for every function, local and label.
In front of each instruction on a new line of `main.wat`, it adds a call to `$__worlds_line`, which the module imports from `"__worlds"`.
After each `local.set`, `local.tee` and `global.set` of an `i32`, `i64`, `f32` or `f64`, it adds a call that reports the new value.
At the start of each function it reports the parameters, on the function's first line.
The copy gets its own line table, so `main.lines.json` still gives the lines of `main.wat`.

`bin/line-tracer.mjs` gives those functions to the program.
They send `@line_started` and `@variable_changed`, and they leave out a repeat of the running line, so a line with several instructions is one step.
The first line of each turn of a loop and the first line of a function are always sent.
After 10,000 lines the tracer sends `@lines_stopped` and the program carries on untraced.

```
@line_started	12
@line_started	6
@variable_changed	6	$steps	2
move	6
@line_started	7
@variable_changed	12	$total	3
```

In folded instructions the operands run first, so `(local.set $total (call $walk (i32.const 2)))` sends `$walk`'s lines before the change on line 12.
A local with no name is shown as `local 1`.
Stores to memory, and locals of type `v128` or a reference type, send nothing.
If the copy can't be built, the build runs the program as it is, and `bin/run-program.sh` leaves `programs.executed_lines` out of `@launched`.

### Structured errors

When the program doesn't compile, `bin/compile-errors.mjs` turns each error in the compiler's message into an `@error_raised` on the calls pipe, with its line, message, `file`, `start_column` and `raw`, which holds the error's three lines of text.
An error from wabt's parser has the kind `syntax`, and only the first is sent, because the later ones are often caused by the first.
A name that doesn't exist or is defined twice, and every error from validation, has the kind `compile`.

When the program fails at run time, `bin/run-program.mjs` sends `@error_raised` with the kind `runtime`, the line of the innermost WebAssembly frame, the error's class, such as `RuntimeError`, and its message.
Then it sends one `@error_frame_added` for each WebAssembly frame, innermost first, with its line and its function.
A function with no name of its own is shown by the name it is exported as.

```
@error_raised	runtime	5	RuntimeError	divide by zero	file	main.wat
@error_frame_added	5	main.wat	$divide
@error_frame_added	10	main.wat	main
```

An import from a module with no file, and a module with no `main`, are sent with their message only.
The error's text still reaches the error output.

### Stdout per line

Every print goes through `console.log` in the track's `WasmRunner`, from the `console` functions such as `log_i32_s` and `log_mem_as_utf8`.
`bin/run-program.mjs` replaces `console.log` with a function that sends `@stdout_written` on the calls pipe, with the line of `main.wat` that called the print, from the nearest WebAssembly frame and `main.lines.json`.
The print no longer reaches the output.

```
@stdout_written	9	3\n
@stdout_written	14	6\n
```

The line is empty when the build wrote no table.

`bin/run-tests-in-docker.sh` also runs `bin/run-program-tests.sh`, which builds and runs the programs in `test/fixtures/programs/` with a stand-in for the caller.

## Maintaining

The `package.json` needs to be in-sync with the [`wasm` track `package.json`][git-wasm].

### Testing

Running the tests of the test-runner itself can be achieved by using the `test` script from `package.json`.
The tests delegate to the _build output_, which is why `pnpm test` first calls `pnpm build` before running `jest`.
**The tests take over a minute to run on a decent machine**.

[web-exercism]: https://exercism.io
[git-automated-tests]: https://github.com/exercism/automated-tests
[git-wasm]: https://github.com/exercism/wasm

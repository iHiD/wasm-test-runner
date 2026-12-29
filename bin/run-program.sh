#!/usr/bin/env bash

# Synopsis:
# Run the program that bin/build-program.sh built, once.

# Arguments:
# $1: path to the folder that holds the built program

# The caller sets INTEROP_CALLS and INTEROP_REPLIES to the paths of two named
# pipes, and the program's library uses them.

# Output:
# The program's output, error output and exit code.

# Example:
# INTEROP_CALLS=/tmp/calls INTEROP_REPLIES=/tmp/replies ./bin/run-program.sh path/to/program/folder/

if [ -z "$1" ]; then
  echo "usage: ./bin/run-program.sh path/to/program/folder/" >&2
  exit 1
fi

# The program inherits this open end of the calls pipe, so a caller that reads
# the pipe until it closes also reads the program's calls.
if [ -n "${INTEROP_CALLS:-}" ]; then
    exec 9> "${INTEROP_CALLS}"
    features='tests.results_per_test\ttests.task_ids\tprograms.stdout\tprograms.structured_errors\tprograms.stdout_per_line'
    # The build leaves main.trace.json when it built a copy that reports its lines.
    if [ -f "$1/main.trace.json" ]; then
        features="${features}\tprograms.executed_lines"
    fi
    printf "@launched\t${features}\n" >&9
fi

root_dir=$(dirname "$(dirname "$(realpath "$0")")")
cd "$1" || exit 1

if [ ! -f main.wasm ]; then
  echo "The program has not been built. Build it with bin/build-program.sh first." >&2
  exit 1
fi

exec node "${root_dir}/bin/run-program.mjs"

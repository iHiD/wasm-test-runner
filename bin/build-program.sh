#!/usr/bin/env bash

# Synopsis:
# Build the program in a folder once, so bin/run-program.sh can run it any number of times.

# Arguments:
# $1: path to the folder that holds the program, with main.wat as its module

# Output:
# The compiler's errors on the error output, and exit code 1 if there were any.
# The built module is left in the folder, as main.wasm.

# Example:
# ./bin/build-program.sh path/to/program/folder/

if [ -z "$1" ]; then
  echo "usage: ./bin/build-program.sh path/to/program/folder/" >&2
  exit 1
fi

if [ -n "${INTEROP_CALLS:-}" ]; then
    printf '@launched\ttests.results_per_test\ttests.task_ids\tprograms.stdout\tprograms.executed_lines\tprograms.structured_errors\tprograms.stdout_per_line\n' > "${INTEROP_CALLS}"
fi

root_dir=$(dirname "$(dirname "$(realpath "$0")")")
cd "$1" || exit 1

exec node "${root_dir}/bin/build-program.mjs"

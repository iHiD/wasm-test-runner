#!/usr/bin/env bash

# Synopsis:
# Test bin/build-program.sh and bin/run-program.sh by building the programs in
# test/fixtures/programs/ and running them with a stand-in for the caller on the other
# end of the two named pipes.

# Output:
# Outputs what differs from the expected calls, output and exit codes.

# Example:
# ./bin/run-program-tests.sh

exit_code=0
work_dir=$(mktemp -d)

# Copies a program's folder to a place the build can write to, and builds it.
# $1: program
build_program() {
  cp -r "test/fixtures/programs/$1" "${work_dir}/$1"
  bin/build-program.sh "${work_dir}/$1" > "${work_dir}/build-output" 2>&1
  build_exit_code=$?
}

# Builds a program with a stand-in caller on the calls pipe. It records the
# first seven fields of each event after @launched, with ":" between them.
# $1: program
build_events() {
  cp -r "test/fixtures/programs/$1" "${work_dir}/$1-events"
  pipes=$(mktemp -d)
  mkfifo "${pipes}/calls"
  cat "${pipes}/calls" > "${work_dir}/build-events" &
  reader=$!
  exec 7> "${pipes}/calls"
  INTEROP_CALLS="${pipes}/calls" bin/build-program.sh "${work_dir}/$1-events" > /dev/null 2>&1
  exec 7>&-
  wait "${reader}"
  build_events=$(grep -v '^@launched' "${work_dir}/build-events" | cut -f 1-7 | tr '\t\n' ': ')
}

# Runs the built program and answers each call. It records the name of
# @launched, and every field of each other event and call, with ":" between
# them, as "move:7" or "@line_started:7".
# $1: program
# $2: reply to can_move
run_program() {
  pipes=$(mktemp -d)
  mkfifo "${pipes}/calls" "${pipes}/replies"
  : > "${work_dir}/received"

  INTEROP_CALLS="${pipes}/calls" INTEROP_REPLIES="${pipes}/replies" \
    bin/run-program.sh "${work_dir}/$1" > "${work_dir}/output" 2>&1 &
  program=$!

  # A program that never opens the pipes would leave these opens waiting, so they run in the background.
  (
    exec 3< "${pipes}/calls" 4> "${pipes}/replies"
    while IFS= read -r message <&3; do
      name=${message%%$'\t'*}
      case "${name}" in
        @launched) echo "${name}" >> "${work_dir}/received" ;;
        *) echo "${message//$'\t'/:}" >> "${work_dir}/received" ;;
      esac
      case "${name}" in @*) continue ;; esac
      if [ "${name}" = "can_move" ]; then
        printf '%b\n' "$2" >&4
      else
        printf 'ok\n' >&4
      fi
    done
  ) &
  caller=$!

  wait "${program}"
  program_exit_code=$?
  kill "${caller}" 2> /dev/null
  wait "${caller}" 2> /dev/null
  received=$(tr '\n' ' ' < "${work_dir}/received")
  output=$(cat "${work_dir}/output")
}

check() {
  if [ "$2" != "$3" ]; then
    echo "$1: expected '$3', got '$2'"
    exit_code=1
  fi
}

echo "maze: one build, then three runs of it"
build_program maze
check "maze: build exit code" "${build_exit_code}" 0
check "maze: build output" "$(cat "${work_dir}/build-output")" ""
# The runs below would fail if they needed the text, because only the built module and the library are left.
rm "${work_dir}/maze/main.wat"

run_program maze 'ok\ttrue'
# The print reaches the caller as an event, and not as output.
check "maze, ok: calls" "${received}" "@launched program_started:0 @line_started:7 move:7 @line_started:8 can_move:8 @line_started:10 move:10 @line_started:13 @stdout_written:13:42\\n "
check "maze, ok: output" "${output}" ""
check "maze, ok: exit code" "${program_exit_code}" 0

run_program maze 'done'
check "maze, done: calls" "${received}" "@launched program_started:0 @line_started:7 move:7 @line_started:8 can_move:8 "
check "maze, done: output" "${output}" ""
check "maze, done: exit code" "${program_exit_code}" 0

run_program maze 'error\tYou walked into a wall'
check "maze, error: calls" "${received}" "@launched program_started:0 @line_started:7 move:7 @line_started:8 can_move:8 "
check "maze, error: output" "${output}" ""
check "maze, error: exit code" "${program_exit_code}" 1

echo "lines: each line that runs, and each variable it sets"
build_program lines
check "lines: build exit code" "${build_exit_code}" 0
run_program lines 'ok\ttrue'
# Line 12 sets $total from $walk's result, so the change comes after $walk's lines.
check "lines: calls" "${received}" "@launched program_started:0 @line_started:12 @line_started:6 @variable_changed:6:\$steps:2 move:6 move:6 @line_started:7 @variable_changed:12:\$total:3 @line_started:13 @line_started:14 @variable_changed:14:\$total:4 @line_started:15 @line_started:14 @variable_changed:14:\$total:5 @line_started:15 "
check "lines: exit code" "${program_exit_code}" 0

echo "limit: the line events stop after 10,000 lines"
build_program limit
run_program limit 'ok\ttrue'
check "limit: line events" "$(grep -c '^@line_started:' "${work_dir}/received")" 10000
check "limit: last events" "$(tail -2 "${work_dir}/received" | tr '\n' ' ')" "@lines_stopped:8 move:10 "
check "limit: exit code" "${program_exit_code}" 0

echo "prints: each print with the line that called it"
build_program prints
run_program prints 'ok\ttrue'
# Line 14 prints after $twice has printed on line 9.
check "prints: calls" "${received}" "@launched program_started:0 @line_started:14 @line_started:9 @variable_changed:9:\$n:3 @stdout_written:9:3\\n @line_started:10 @stdout_written:14:6\\n @line_started:15 @stdout_written:15:hi\\n @line_started:16 move:16 "
check "prints: output" "${output}" ""
check "prints: exit code" "${program_exit_code}" 0

echo "does-not-compile: the build fails and names the line"
build_program does-not-compile
check "does-not-compile: build exit code" "${build_exit_code}" 1
if ! grep -q '^main.wat:5:' "${work_dir}/build-output"; then
  echo "does-not-compile: the build's output doesn't name line 5"
  cat "${work_dir}/build-output"
  exit_code=1
fi

echo "does-not-compile: the build sends the error"
build_events does-not-compile
check "does-not-compile: build events" "${build_events}" '@error_raised:compile:5::undefined function variable "$moev":file:main.wat '

echo "syntax-error: the build sends the first syntax error"
build_events syntax-error
check "syntax-error: build events" "${build_events}" '@error_raised:syntax:3::unexpected token drop, expected ).:file:main.wat '

echo "trap: a runtime error with its line and stack"
build_program trap
run_program trap 'ok\ttrue'
check "trap: calls" "${received}" "@launched program_started:0 @line_started:9 move:9 @line_started:10 @line_started:5 @variable_changed:5:\$n:6 @error_raised:runtime:5:RuntimeError:divide by zero:file:main.wat @error_frame_added:5:main.wat:\$divide @error_frame_added:10:main.wat:main "
check "trap: exit code" "${program_exit_code}" 1

echo "does-not-compile: a run of a program that was never built"
run_program does-not-compile 'ok\ttrue'
check "does-not-compile: run exit code" "${program_exit_code}" 1
check "does-not-compile: calls" "${received}" ""

if [ ${exit_code} -eq 0 ]; then
  echo "run-program tests passed"
fi

exit ${exit_code}

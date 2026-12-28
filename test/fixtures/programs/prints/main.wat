(module
  (import "console" "log_i32_s" (func $log (param i32)))
  (import "console" "log_mem_as_utf8" (func $log_text (param i32 i32)))
  (import "maze" "move" (func $move))
  (memory (export "mem") 1)
  (data (i32.const 0) "hi")

  (func $twice (param $n i32) (result i32)
    (call $log (local.get $n))
    (i32.mul (local.get $n) (i32.const 2))
  )

  (func (export "main")
    (call $log (call $twice (i32.const 3)))
    (call $log_text (i32.const 0) (i32.const 2))
    (call $move)
  )
)

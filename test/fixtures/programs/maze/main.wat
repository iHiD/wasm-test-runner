(module
  (import "console" "log_i32_s" (func $log (param i32)))
  (import "maze" "move" (func $move))
  (import "maze" "can_move" (func $can_move (result i32)))

  (func (export "main")
    (call $move)
    (if (call $can_move)
      (then
        (call $move)
      )
    )
    (call $log (i32.const 42))
  )
)

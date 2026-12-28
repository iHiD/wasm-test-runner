(module
  (import "maze" "move" (func $move))
  (import "maze" "can_move" (func $can_move (result i32)))

  (func $walk (param $steps i32) (result i32)
    (call $move) (call $move)
    (i32.add (local.get $steps) (i32.const 1))
  )

  (func (export "main")
    (local $total i32)
    (local.set $total (call $walk (i32.const 2)))
    (loop $again
      (local.set $total (i32.add (local.get $total) (i32.const 1)))
      (br_if $again (i32.lt_s (local.get $total) (i32.const 5)))
    )
  )
)

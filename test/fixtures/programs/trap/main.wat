(module
  (import "maze" "move" (func $move))

  (func $divide (param $n i32) (result i32)
    (i32.div_s (local.get $n) (i32.const 0))
  )

  (func (export "main")
    (call $move)
    (drop (call $divide (i32.const 6)))
  )
)

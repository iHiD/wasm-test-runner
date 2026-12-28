(module
  (import "maze" "move" (func $move))

  (func (export "main")
    (local $count i32)
    (loop $again
      (local.set $count (i32.add (local.get $count) (i32.const 1)))
      (br_if $again (i32.lt_s (local.get $count) (i32.const 6000)))
    )
    (call $move)
  )
)

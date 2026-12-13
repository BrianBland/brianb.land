# BB-32E. All device addresses fit a signed 12-bit displacement from x0.
.equ line,     0x40
.equ url,      0x60
.equ name,     0x70
.equ ticks,    0xe0
.equ blink,    0xe1
.equ length,   0xe2
.equ stress,   0xe3
.equ pressure, 0xe4
.equ mode,     0xe6
.equ hold,     0xea
.equ caret,    0xf1
.equ speed,    0x52
.macro wait n
  li a0, \n
  jal ra, delay
.endm
.global _start
_start:
  wait 9
  li a2, 0
  li a3, 11
type:
  lbu a4, url(a2)
  sb a4, line(a2)
  addi a2, a2, 1
  sb a2, length(zero)
  sb a2, caret(zero)
  lbu a0, speed(zero)
  jal ra, delay
  bne a2, a3, type
  li s0, name
again:
  wait 380
  li a2, 11
rewind:
  lbu t2, hold(zero)
  bnez t2, held
  addi a2, a2, -1
  sb a2, caret(zero)
  wait 4
  bnez a2, rewind
  wait 6
seek:
  lbu t2, hold(zero)
  bnez t2, held
  beq a2, a3, swap
  add t2, a2, s0
  lbu a4, 0(t2)
  li t2, 5
  beq a2, t2, separator
  li t2, 6
  beq a2, t2, insert
  lbu a5, line(a2)
  beq a4, a5, advance
  j remove
separator:
  # Delete both old separator bytes under the cursor before typing
  # their replacements from left to right.
  jal s1, erase
remove:
  jal s1, erase
  wait 13
insert:
  lbu t2, hold(zero)
  bnez t2, held
  mv a1, a3
shift:
  beq a1, a2, replace
  lbu t2, line-1(a1)
  sb t2, line(a1)
  addi a1, a1, -1
  j shift
replace:
  sb a4, line(a2)
  addi a3, a3, 1
  sb a3, length(zero)
  addi a2, a2, 1
  sb a2, caret(zero)
  wait 13
  j seek
advance:
  addi a2, a2, 1
  sb a2, caret(zero)
  wait 4
  j seek
erase:
  lbu t2, hold(zero)
  bnez t2, held
  mv a1, a2
  addi a3, a3, -1
left:
  lbu t2, line+1(a1)
  sb t2, line(a1)
  addi a1, a1, 1
  blt a1, a3, left
  sb a3, length(zero)
  jr s1
held:
  li a3, 11
  sb a3, caret(zero)
  j again
swap:
  xori s0, s0, 16
  j again

# ECALL advances the scan controller and sleeps until the next blank.
delay:
  lbu t0, ticks(zero)
  addi t0, t0, 1
  sb t0, ticks(zero)
  andi t1, t0, 32
  sb t1, blink(zero)
  andi t1, t0, 15
  bnez t1, blank
  lbu t1, pressure(zero)
  bnez t1, blank
  lbu t1, mode(zero)
  bnez t1, blank
  lbu t1, stress(zero)
  beqz t1, blank
  addi t1, t1, -1
  sb t1, stress(zero)
blank:
  ecall
  addi a0, a0, -1
  bgtz a0, delay
  ret

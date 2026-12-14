# Reset vector. The core starts at $0000 in RAM; everything else runs from flash.
.section .reset, "ax"
.global _reset
_reset:
  li sp, 0x180
  lui t0, %hi(_start)
  jalr zero, %lo(_start)(t0)

.section .text.start, "ax"
.global _start
_start:
  # Zero the firmware's variables, then enter C.
  la t0, __bss_start
  la t1, __bss_end
1:
  bgeu t0, t1, 2f
  sb zero, 0(t0)
  addi t0, t0, 1
  j 1b
2:
  jal ra, main
3:
  ecall
  j 3b

# RV32E has no multiplier. Compilers fold loops into multiplies anyway.
.section .text.mulsi3, "ax"
.global __mulsi3
__mulsi3:
  mv t0, a0
  li a0, 0
1:
  andi t1, a1, 1
  beqz t1, 2f
  add a0, a0, t0
2:
  slli t0, t0, 1
  srli a1, a1, 1
  bnez a1, 1b
  ret

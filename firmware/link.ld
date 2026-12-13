MEMORY {
  RESET (rx) : ORIGIN = 0x100, LENGTH = 0x20
  VARS (rw)  : ORIGIN = 0x120, LENGTH = 0x60
  FLASH (rx) : ORIGIN = 0x10000, LENGTH = 0x8000
}
ENTRY(_reset)
SECTIONS {
  .reset : { *(.reset) } > RESET
  .text : { *(.text.start) *(.text .text.*) *(.rodata .rodata.* .srodata .srodata.*) } > FLASH
  .bss (NOLOAD) : {
    __bss_start = .;
    *(.sbss .sbss.* .bss .bss.* COMMON)
    __bss_end = .;
  } > VARS
  /DISCARD/ : { *(.comment) *(.riscv.attributes) *(.note*) *(.eh_frame*) }
}
ASSERT(SIZEOF(.bss) <= 0x60, "firmware variables overflow")

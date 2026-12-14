// BB-32E memory map, as seen by the firmware. Mirrors src/machine.ts.
#pragma once
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;

#define REG(a) (*(u8 *)(a))
#define BUF(a) ((u8 *)(a))

// Scenery and panel
#define SPEED REG(0x52)
#define HOSTNAME BUF(0x60) // 16 bytes, NUL padded
#define NAME BUF(0x70)     // 16 bytes, NUL padded

// Devices
#define TICKS REG(0xe0)
#define BLINK REG(0xe1)
#define LENGTH REG(0xe2)
#define STRESS REG(0xe3)
#define PRESSURE REG(0xe4)
#define GLASS REG(0xe6) // 0 intact, 1 giving way, 2 open
#define HOLD REG(0xea)
#define CARET REG(0xf1)

// Sound chip noise channel
#define HISS REG(0x2dd)  // rain bed level
#define GRAIN REG(0x2e6) // patter: bits 0-6 hardness, bit 7 tonal
#define GUST REG(0x2de)  // wind bed level
#define SFX REG(0x2df)   // one-shot triggers, cleared by the chip once played
enum { SFX_THUNDER = 0x80, SFX_HORN = 0x40 }; // bits 5-0: thunder distance

// Scenery
#define ROOF BUF(0x40) // architecture: form, height, width, spread
#define WORLD REG(0x50)
#define SEED REG(0x51)
#define AUTO REG(0x55)   // seconds between scenes; 0 holds the scene
#define ROTATE REG(0x57) // scene handoff with the display, below
#define HEIGHT REG(0x53)
#define WIDTH REG(0x54)
#define SKY REG(0x56)
// ROTATE bits. The display sets SHUFFLE to ask for a new scene and HELD
// while someone is touching the glass. The firmware raises PENDING before
// it changes the scene and waits for the display to clear it, once the
// display has a picture of the old scene to paint over.
#define R_SHUFFLE 0x01
#define R_HELD 0x02
#define R_PENDING 0x80

// Real-time clock and weather
#define HOUR REG(0x2e8)
#define MINUTE REG(0x2e9)
#define SECOND REG(0x2ea)
#define MONTH REG(0x2f9) // 1 to 12
#define LAPSE REG(0x2eb) // 0 stopped, 1 real time, n > 1 minutes a second
#define RAIN REG(0x2ec)
#define FOG REG(0x2ed)
#define WIND REG(0x2ee)    // signed around 128: below blows west, above east
#define WEATHER REG(0x2ef)
enum {
  W_DRIFT = 0x01,     // the firmware picks new weather now and then
  W_STORM = 0x02,     // heavy weather: gusts, and lightning if allowed
  W_LIGHTNING = 0x04, // storms may strike
  W_PRECIP = 0x18,    // what falls: rain, snow, hail, or glyphs
  W_AURORA = 0x20,
  W_FIREFLIES = 0x40,
  W_METEORS = 0x80,
};
enum { RAIN_DROPS = 0, SNOW = 1, HAIL = 2, GLYPHS = 3 };
#define PRECIP_SHIFT 3
#define ENTROPY (*(u32 *)0x2f0)
#define RAIN_TO REG(0x2f4)
#define FOG_TO REG(0x2f5)
#define WIND_TO REG(0x2f6)
#define STRIKE REG(0x2f7) // a lightning flash: distance, cleared by the display

// Console
#define LINE BUF(0x980)   // address line, NUL terminated
#define TARGET BUF(0x9b0) // what the address line is becoming
#define KEYS BUF(0x9e0)   // 16 byte key ring
#define COLS REG(0x9f0)
#define ROWS REG(0x9f1)
#define VIEW REG(0x9f2) // 0 home, 1 page
#define SCROLL REG(0x9f3)
#define PAGE REG(0x9f4)
#define NLINKS REG(0x9f5)
#define SEL REG(0x9f6)
#define PCOL REG(0x9f7)
#define PROW REG(0x9f8)
#define EVENTS REG(0x9f9)
#define KWRITE REG(0x9fa)
#define KREAD REG(0x9fb)
#define OUT REG(0x9fc)
#define OUTARG REG(0x9fd)
#define EDIT REG(0x9fe)
#define TOTAL REG(0x9ff)
#define LINKS BUF(0xa00)   // 48 x {row, col, length, entry}
#define REQUEST BUF(0xac0) // 64 byte path
#define SCREEN BUF(0xb00)  // COLS x ROWS characters
#define ICON BUF(0xdb00)   // 16 x 16 favicon, palette indices; bit 7 is clear

#define LINE_MAX 47
#define REQUEST_MAX 63
#define MAX_LINKS 48

enum { EV_CLICK = 1, EV_NAVIGATE = 2, EV_RESIZE = 4 };
// OUT_HARDWARE asks the host to run a device action, named by entry OUTARG.
enum { OUT_COMMIT = 1, OUT_EXTERNAL = 2, OUT_HARDWARE = 4 };
enum { K_BACKSPACE = 8, K_TAB = 9, K_BACKTAB = 11, K_ENTER = 13, K_UP = 17, K_DOWN = 18,
       K_PAGEUP = 19, K_PAGEDOWN = 20, K_LEFT = 21, K_RIGHT = 22, K_ESCAPE = 27 };

// Page store in flash
#define STORE ((const u8 *)0x18000)
enum { KIND_PAGE = 0, KIND_EXTERNAL = 1, KIND_HARDWARE = 2 };
// Commands a page can run when it opens. Mirrored in src/content/pages.ts.
enum { CMD_SCENE = 1, CMD_STORM, CMD_FOG, CMD_CLEAR, CMD_TIME, CMD_LAPSE, CMD_PRECIP, CMD_SKY };
#define LINK_START 1
#define LINK_END 2

// BB-32E memory map, as seen by the firmware. Mirrors src/machine.ts.
#pragma once
typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;

#define REG(a) (*(u8 *)(a))
#define BUF(a) ((u8 *)(a))

// Console: names and typing speed
#define SPEED REG(0x5a0)
#define HOSTNAME BUF(0x500) // 16 bytes, NUL padded
#define NAME BUF(0x510)     // 16 bytes, NUL padded

// Devices
#define TICKS REG(0x180)
#define BLINK REG(0x181)
#define STRESS REG(0x182)
#define PRESSURE REG(0x183)
#define GLASS REG(0x185) // 0 intact, 1 giving way, 2 open

// Sound chip noise channel
#define HISS REG(0x25d)  // rain bed level
#define GRAIN REG(0x260) // patter: bits 0-6 hardness, bit 7 tonal
#define GUST REG(0x25e)  // wind bed level
#define SFX REG(0x25f)   // one-shot triggers, cleared by the chip once played
enum { SFX_THUNDER = 0x80, SFX_HORN = 0x40 }; // bits 5-0: thunder distance

// Scenery
#define ROOF BUF(0x1008) // architecture: form, height, width, spread
#define WORLD REG(0x1000)
#define SEED REG(0x1001)
#define AUTO REG(0x1005)   // seconds between scenes; 0 holds the scene
#define ROTATE REG(0x1006) // scene handoff with the display, below
#define HEIGHT REG(0x1002)
#define WIDTH REG(0x1003)
#define SKY REG(0x1004)
// ROTATE bits. The display sets SHUFFLE to ask for a new scene and HELD
// while someone is touching the glass. The firmware raises PENDING before
// it changes the scene and waits for the display to clear it, once the
// display has a picture of the old scene to paint over.
#define R_SHUFFLE 0x01
#define R_HELD 0x02
#define R_PENDING 0x80

// Real-time clock and weather
#define HOUR REG(0x1c0)
#define MINUTE REG(0x1c1)
#define SECOND REG(0x1c2)
#define MONTH REG(0x1c5) // 1 to 12
#define LAPSE REG(0x1c3) // 0 stopped, 1 real time, n > 1 minutes a second
#define RAIN REG(0x1010)
#define FOG REG(0x1011)
#define WIND REG(0x1012)    // signed around 128: below blows west, above east
#define WEATHER REG(0x1013)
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
#define ENTROPY (*(u32 *)0x1014)
#define RAIN_TO REG(0x1018)
#define FOG_TO REG(0x1019)
#define WIND_TO REG(0x101a)
#define STRIKE REG(0x101b) // a lightning flash: distance, cleared by the display

// Console
#define LINE BUF(0x520)   // address line, NUL terminated
#define TARGET BUF(0x550) // what the address line is becoming
#define KEYS BUF(0x580)   // 16 byte key ring
#define COLS REG(0x590)
#define ROWS REG(0x591)
#define VIEW REG(0x592) // 0 home, 1 page
#define SCROLL REG(0x593)
#define PAGE REG(0x594)
#define NLINKS REG(0x595)
#define SEL REG(0x596)
#define PCOL REG(0x597)
#define PROW REG(0x598)
#define EVENTS REG(0x599)
#define KWRITE REG(0x59a)
#define KREAD REG(0x59b)
#define OUT REG(0x59c)
#define OUTARG REG(0x59d)
#define EDIT REG(0x59e)
#define TOTAL REG(0x59f)
#define LENGTH REG(0x5a1) // address line length
#define CARET REG(0x5a2)
#define HOLD REG(0x5a3)   // the typist leaves the address line alone
#define LINKS BUF(0x5c0)   // 48 x {row, col, length, entry}
#define REQUEST BUF(0x680) // 64 byte path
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

// BB-32E console firmware.
//
// The browser is a set of devices: it writes a request path, pointer cells
// and key codes into RAM, and reads back a character screen, a link table
// and an output latch. Everything in between happens here: finding the page
// in flash, wrapping it to the panel, hit testing, keyboard focus, editing
// the address line and animating it toward the current address.
#include "bb32e.h"

// hurry is set while the line catches up with a navigation.
static u8 dirty, wait, home_name, weather_tick, hurry, opened;
// Keyboard focus is a link's place in the whole page (pick), so it can
// leave the screen and come back. Render counts the links above the screen
// (above) and on the whole page (all), finds the row of pick (spot), and
// maps pick to SEL.
static u8 pick, above, all, spot;
static u16 idle, weather_clock;

// ---------------------------------------------------------------- strings

static u8 length(const u8 *s) {
  u8 n = 0;
  while (s[n]) n++;
  return n;
}

static void copy(u8 *to, const u8 *from, u8 max) {
  u8 n = 0;
  for (; from[n] && n < max; n++) to[n] = from[n];
  to[n] = 0;
}

static u8 same(const u8 *a, const u8 *b) {
  while (*a && *a == *b) a++, b++;
  return *a == *b;
}

// ---------------------------------------------------------------- page store

static const u8 *entry(u8 i) { return STORE + 4 + (i << 3) + (i << 1); }
static const u8 *field(u8 i, u8 which) {
  const u8 *e = entry(i) + (which << 1);
  return STORE + (e[0] | e[1] << 8);
}
#define PATH(i) field(i, 0)
#define BODY(i) field(i, 1)
#define KIND(i) (entry(i)[8])
#define COMMAND(i) (entry(i)[6])
#define ARGUMENT(i) (entry(i)[7])

/** The routed entry for a path, or the not-found page. */
static u8 lookup(const u8 *path) {
  for (u8 i = 0; i < STORE[0]; i++)
    if (same(PATH(i), path)) return i;
  return STORE[1];
}

// ---------------------------------------------------------------- frames

/** Ends the scan slice. The core resumes here after the next vertical blank. */
static void frame(void) {
  u8 t = TICKS + 1;
  TICKS = t;
  BLINK = t & 32;
  // Load on the glass relaxes while nobody is pressing it.
  if (!(t & 15) && !PRESSURE && !GLASS && STRESS) STRESS--;
  __asm__ volatile("ecall" ::: "memory");
}

// ---------------------------------------------------------------- navigation

/** The address line for the current request: host name, then path. */
/** The address line for the current request: host name, then path. Home is "/". */
static void address(void) {
  u8 n = length(HOSTNAME);
  copy(TARGET, HOSTNAME, 16);
  copy(TARGET + n, REQUEST, LINE_MAX - n);
  home_name = 0;
}

// ---------------------------------------------------------------- commands
//
// Some pages run a command when they open. The page store names it and one
// argument byte; the routines live here, in ROM.

/** Scene presets: world flags, then form, height, width and spread for the
 *  buildings. The four worlds, then a city in the valley and a keep. */
static const u8 presets[][5] = {
  {0xcc, 0x00, 0, 64, 0x00},    // Alpine: wilderness
  {0x09, 0x11, 36, 150, 0x58},  // Dunes: low, wide and domed
  {0x8a, 0xa0, 64, 64, 0xcd},   // Harbor: skyline with setbacks and masts
  {0x9b, 0xce, 110, 84, 0x66},  // Caldera: tiered spires on the flanks
  {0xcc, 0xa0, 72, 64, 0xcd},   // city: Harbor's skyline in Alpine
  {0xcc, 0xce, 120, 84, 0x6a},  // keep: spires above the lake
};

static void scene(u8 preset) {
  const u8 *p = presets[preset];
  WORLD = p[0];
  for (u8 k = 0; k < 4; k++) ROOF[k] = p[k + 1];
  HEIGHT = WIDTH = 64;
  SKY = 0x88;
}

// Weather commands hold the weather where they put it; clear lets it drift.
static void storm(void) {
  RAIN_TO = 235;
  WIND_TO = 236;
  WEATHER = (WEATHER & ~(W_DRIFT | W_PRECIP)) | W_STORM | W_LIGHTNING;
}

static void fog(void) {
  FOG_TO = 225;
  RAIN_TO = 0;
  WEATHER &= ~(W_DRIFT | W_STORM);
}

static void clear(void) {
  RAIN_TO = FOG_TO = 0;
  WIND_TO = 128;
  WEATHER = (WEATHER & ~(W_STORM | W_PRECIP)) | W_DRIFT;
}

/** Snow, hail or stranger things, falling steadily. */
static void precip(u8 kind) {
  RAIN_TO = kind == HAIL ? 210 : 170;
  WEATHER = (WEATHER & ~(W_DRIFT | W_PRECIP | W_STORM)) | (kind << PRECIP_SHIFT) | (kind == HAIL ? W_STORM : 0);
}

/** Set the clock: the hour, then tens of minutes in the low three bits. */
static void set_time(u8 at) {
  u8 tens = at & 7;
  HOUR = at >> 3;
  MINUTE = (tens << 3) + (tens << 1);
  SECOND = 0;
}

static void command(u8 i) {
  u8 arg = ARGUMENT(i);
  switch (COMMAND(i)) {
  case CMD_SCENE: scene(arg); break;
  case CMD_STORM: storm(); break;
  case CMD_FOG: fog(); break;
  case CMD_CLEAR: clear(); break;
  case CMD_TIME: set_time(arg); break;
  case CMD_LAPSE: LAPSE = arg; break;
  case CMD_PRECIP: precip(arg); break;
  case CMD_SKY: WEATHER ^= arg; break;
  }
}

/** Follow a link or a request to entry i. */
static void open(u8 i) {
  u8 kind = KIND(i);
  if (kind == KIND_EXTERNAL) {
    OUT |= OUT_EXTERNAL;
    OUTARG = i;
    return;
  }
  if (kind == KIND_HARDWARE) {
    OUT |= OUT_HARDWARE;
    OUTARG = i;
    return;
  }
  // A missing page keeps the path that was asked for.
  if (i != STORE[1]) copy(REQUEST, PATH(i), REQUEST_MAX);
  command(i);
  opened = 1;
  PAGE = i;
  // A missing page looks like home, with the stray path on the address line.
  VIEW = i != 0 && i != STORE[1];
  SCROLL = 0;
  SEL = pick = 0xff;
  EDIT = 0;
  dirty = 1;
  OUT |= OUT_COMMIT;
  address();
  hurry = 1;
}

/** Tidy a path in REQUEST: one leading slash, no trailing slash. */
static void normalize(void) {
  u8 n = length(REQUEST);
  if (REQUEST[0] != '/') {
    if (n >= REQUEST_MAX) n = REQUEST_MAX - 1;
    for (u8 j = n + 1; j > 0; j--) REQUEST[j] = REQUEST[j - 1];
    REQUEST[0] = '/';
    n++;
  }
  while (n > 1 && REQUEST[n - 1] == '/') REQUEST[--n] = 0;
}

static void navigate(void) {
  normalize();
  open(lookup(REQUEST));
  // A device or link address loaded on its own still needs a page under it.
  if (!opened) {
    REQUEST[0] = '/';
    REQUEST[1] = 0;
    open(0);
  }
}

// ---------------------------------------------------------------- layout

static u8 *cell, row, col;
static u8 *line_start(void) {
  u8 *p = SCREEN;
  for (u8 r = row - SCROLL; r; r--) p += COLS;
  return p;
}
static u8 visible(void) { return row >= SCROLL && row - SCROLL < ROWS; }
static void newline(void) {
  row++;
  col = 0;
  if (visible()) cell = line_start();
}
static void put(u8 ch) {
  if (col >= COLS) newline();
  if (visible()) cell[col] = ch;
  col++;
}

/** Word-wraps the page body onto the screen, starting SCROLL lines down. */
static void render(void) {
  u8 *end = SCREEN;
  for (u8 r = ROWS; r; r--) end += COLS;
  for (u8 *p = SCREEN; p < end; p++) *p = ' ';
  NLINKS = 0;
  SEL = 0xff;
  above = all = 0;
  row = 0;
  col = 0;
  cell = SCREEN;
  const u8 *s = BODY(PAGE);
  u8 spaces = 0;
  while (*s) {
    u8 ch = *s;
    if (ch == ' ') {
      spaces++;
      s++;
      continue;
    }
    if (ch == '\n') {
      newline();
      spaces = 0;
      s++;
      continue;
    }
    // Measure the word. A link label is one unbreakable word.
    u8 width = 0;
    const u8 *w = s;
    if (*w == LINK_START) {
      w += 2;
      while (*w && *w != LINK_END) w++, width++;
    } else
      while (*w > ' ') w++, width++;
    if (col && col + spaces + width > COLS) newline();
    else if (col)
      for (; spaces; spaces--) put(' ');
    spaces = 0;
    if (*s == LINK_START) {
      if (all == pick) spot = row;
      if (row < SCROLL) above++;
      else if (visible() && NLINKS < MAX_LINKS) {
        if (all == pick) SEL = NLINKS;
        u8 *l = LINKS + (NLINKS++ << 2);
        l[0] = row - SCROLL;
        l[1] = col;
        // A label wider than the panel wraps; its first row is the target.
        l[2] = width > COLS ? COLS : width;
        l[3] = s[1];
      }
      all++;
      s += 2;
      while (*s && *s != LINK_END) put(*s++);
      if (*s) s++;
    } else
      while (*s > ' ') put(*s++);
  }
  TOTAL = row + 1;
  dirty = 0;
}

// ---------------------------------------------------------------- input

static void scroll(int by) {
  int top = SCROLL + by, last = TOTAL - ROWS;
  if (top > last) top = last;
  if (top < 0) top = 0;
  if (top != SCROLL) {
    SCROLL = top;
    dirty = 1;
  }
}

static u8 base(void) { return length(HOSTNAME); }

/** Start editing the address line, as if it had just been selected. */
static void edit(u8 keep) {
  if (EDIT) return;
  EDIT = 1;
  SEL = pick = 0xff;
  if (keep) copy(LINE, TARGET, LINE_MAX);
  else {
    u8 n = base();
    copy(LINE, HOSTNAME, 16);
    LINE[n] = '/';
    LINE[n + 1] = 0;
  }
}

static void fresh(void) {
  if (dirty) render();
}
static u8 shown(u8 n) { return n >= above && n - above < NLINKS; }
static void focus(u8 n) {
  pick = n;
  dirty = 1;
}

/** Focus link n and scroll just far enough to show it. */
static void reach(u8 n) {
  focus(n);
  render();
  if (spot < SCROLL) scroll(spot - SCROLL);
  else if (spot - SCROLL >= ROWS) scroll(spot - SCROLL - ROWS + 1);
}

/**
 * Arrow keys walk the links in reading order and scroll when the next one
 * is off screen, so every link on a long page can be reached. Above the
 * first link is the address line.
 */
static void step(u8 down) {
  fresh();
  u8 n;
  if (down) {
    n = pick == 0xff || !shown(pick) ? above : pick + 1;
    if (n < all && shown(n)) return focus(n);
    return scroll(1);
  }
  if (pick == 0xff) return scroll(-1);
  if (!pick) return focus(0xff);
  n = pick - 1;
  if (n >= above + NLINKS && NLINKS) n = above + NLINKS - 1;
  if (shown(n)) return focus(n);
  scroll(-1);
}

/** Tab jumps straight to the next link. Past either end, focus leaves. */
static void hop(u8 forward) {
  fresh();
  if (!all) return focus(0xff);
  u8 n;
  if (forward) n = pick == 0xff ? (above < all ? above : 0) : pick + 1;
  else n = (pick == 0xff ? all : pick) - 1;
  if (n >= all) return focus(0xff);
  reach(n);
}

static void key(u8 k) {
  u8 n = length(LINE), b = base();
  if (EDIT && (k == K_DOWN || k == K_TAB || k == K_RIGHT)) EDIT = 0;
  switch (k) {
  case K_TAB:
  case K_RIGHT: return hop(1);
  case K_BACKTAB:
  case K_LEFT: return hop(0);
  case K_UP: return step(0);
  case K_DOWN: return step(1);
  case K_PAGEUP: return scroll(-(int)ROWS + 1);
  case K_PAGEDOWN: return scroll(ROWS - 1);
  case K_ESCAPE:
    // Cancel an edit, then go home.
    if (EDIT) EDIT = 0;
    else if (PAGE) {
      REQUEST[0] = '/';
      REQUEST[1] = 0;
      open(0);
    } else focus(0xff);
    return;
  case K_ENTER:
    fresh();
    if (EDIT) {
      EDIT = 0;
      copy(REQUEST, LINE + b, REQUEST_MAX);
      navigate();
    } else if (SEL != 0xff)
      open(LINKS[(SEL << 2) + 3]);
    return;
  case K_BACKSPACE:
    edit(1);
    n = length(LINE);
    if (n > b + 1) LINE[n - 1] = 0;
    return;
  }
  if (k < ' ' || k > '~') return;
  edit(0);
  n = length(LINE);
  if (k == '/' && LINE[n - 1] == '/') return;
  if (n < LINE_MAX) {
    LINE[n] = k;
    LINE[n + 1] = 0;
  }
}

static void click(void) {
  for (u8 i = 0; i < NLINKS; i++) {
    u8 *l = LINKS + (i << 2);
    if (PROW == l[0] && PCOL >= l[1] && PCOL < l[1] + l[2]) {
      SEL = pick = 0xff;
      return open(l[3]);
    }
  }
}

static void events(void) {
  u8 e = EVENTS;
  EVENTS = 0;
  if (e & EV_NAVIGATE) navigate();
  if (e & EV_RESIZE) {
    dirty = 1;
    scroll(0);
  }
  if (e & EV_CLICK) click();
  while (KREAD != KWRITE) key(KEYS[KREAD++ & 15]);
}

// ---------------------------------------------------------------- address line

static void erase(u8 at, u8 n) {
  for (; at < n; at++) LINE[at] = LINE[at + 1];
}
static void insert(u8 at, u8 n, u8 ch) {
  if (n >= LINE_MAX) return;
  for (u8 j = n + 1; j > at; j--) LINE[j] = LINE[j - 1];
  LINE[at] = ch;
}
/** Frames to the next keystroke: quick while catching up with a navigation. */
static void pause(u8 slow, u8 quick) { wait = hurry ? quick : slow; }

/**
 * One keystroke toward TARGET, typed the way a person would: the cursor
 * walks one cell at a time to the first wrong run, backspaces it, then types
 * the replacement. Each step looks for the shortest edit that brings the
 * two lines back into agreement, so "brianb.land/" becomes "Brian Bland/"
 * by fixing the first letter and replacing "b." with " B".
 */
static void typer(void) {
  u8 n = length(LINE);
  LENGTH = n;
  if (EDIT) {
    CARET = n;
    return;
  }
  if (HOLD) return;
  if (wait) {
    wait--;
    return;
  }
  u8 t = length(TARGET), i = 0;
  while (i < n && i < t && LINE[i] == TARGET[i]) i++;
  if (i == n && i == t) {
    // Done. Park the cursor at the end of the line.
    if (CARET < n) {
      CARET++;
      return pause(3, 0);
    }
    CARET = n;
    hurry = 0;
    // On the home page the line alternates between host and owner.
    if (!PAGE && ++idle > 380) {
      idle = 0;
      home_name ^= 1;
      u8 k = length(home_name ? NAME : HOSTNAME);
      copy(TARGET, home_name ? NAME : HOSTNAME, 16);
      TARGET[k] = '/';
      TARGET[k + 1] = 0;
    }
    // A path that missed stays up for a moment, then backspaces away and
    // leaves you at home, like a shell shrugging off a typo.
    else if (PAGE == STORE[1] && ++idle > 150) {
      idle = 0;
      REQUEST[0] = '/';
      REQUEST[1] = 0;
      open(0);
      hurry = 0;
    }
    return;
  }
  idle = 0;
  // Drop a characters and type b so that the lines agree again for two
  // characters, or both end. Smallest a + b wins.
  u8 drop = n - i, add = t - i;
  for (u8 s = 1; s < drop + add; s++)
    for (u8 x = 0; x <= s; x++) {
      u8 y = s - x;
      if (i + x > n || i + y > t) continue;
      u8 ch = LINE[i + x];
      if (ch != TARGET[i + y]) continue;
      if (ch && LINE[i + x + 1] != TARGET[i + y + 1]) continue;
      drop = x;
      add = y;
      goto found;
    }
found:;
  u8 want = i + drop;
  if (CARET != want) {
    CARET = CARET < want ? CARET + 1 : CARET - 1;
    return pause(3, 0);
  }
  if (drop) {
    erase(want - 1, n);
    CARET = want - 1;
    pause(5, 0);
  } else {
    insert(i, n, TARGET[i]);
    CARET = i + 1;
    pause(SPEED, 1);
  }
  LENGTH = length(LINE);
}

// ---------------------------------------------------------------- weather

static u8 chance(void) {
  u32 x = ENTROPY;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  ENTROPY = x;
  return x >> 24;
}

static u8 toward(u8 v, u8 to) { return v < to ? v + 1 : v > to ? v - 1 : v; }

static u8 thunder_wait, thunder_far;
static u16 horn;

/**
 * Slow drift between clear spells, showers and fog banks, and the sound of
 * it: the firmware sets the sound chip's noise beds from the weather, picks
 * when lightning strikes and fires the thunder once its sound has had time
 * to arrive.
 */
static u8 night(void) { return HOUR < 6 || HOUR >= 20; }

// How likely a cold world is to snow in each month, out of 256. Harbor gets
// a quarter of this, and the desert and the volcano none.
static const u8 snowy[12] = {200, 200, 120, 40, 0, 0, 0, 0, 0, 40, 120, 200};

static u8 month(void) {
  u8 m = MONTH - 1;
  return m > 11 ? 0 : m;
}

/**
 * A new spell of weather: how hard it rains and what falls, the fog and the
 * wind, and what lights a clear night. What falls only changes between
 * showers, so rain does not turn to snow mid-storm.
 */
static void spell(void) {
  u8 roll = chance();
  RAIN_TO = roll < 150 ? 0 : roll < 215 ? 70 + (chance() >> 2) : 150 + (chance() >> 2) + (chance() >> 3);
  roll = chance();
  FOG_TO = roll < 140 ? 0 : (chance() >> 1) + 40;
  WIND_TO = 64 + (chance() >> 1);
  u8 id = WORLD & 3, m = month();
  u8 kind = (WEATHER & W_PRECIP) >> PRECIP_SHIFT;
  if (RAIN < 30) {
    u8 cold = id == 0 || (WORLD & 0x20) ? snowy[m] : id == 2 ? snowy[m] >> 2 : 0;
    kind = chance() < cold ? SNOW : RAIN_DROPS;
    // Summer thunderstorms sometimes hail.
    if (kind == RAIN_DROPS && RAIN_TO > 170 && m >= 4 && m <= 8 && chance() < 48) kind = HAIL;
  }
  u8 w = (WEATHER & ~(W_PRECIP | W_AURORA | W_METEORS | W_FIREFLIES)) | (kind << PRECIP_SHIFT);
  // Clear nights: aurora where the world has one, a meteor shower now and
  // then, and fireflies on summer evenings anywhere but the volcano.
  if (night() && RAIN_TO < 60) {
    if ((WORLD & 0x04) && chance() < 112) w |= W_AURORA;
    if (chance() < 40) w |= W_METEORS;
    if (id != 3 && m >= 5 && m <= 8 && chance() < 150) w |= W_FIREFLIES;
  }
  WEATHER = w;
}

static void weather(void) {
  if ((WEATHER & W_DRIFT) && ++weather_clock >= 1800) {
    weather_clock = 0;
    spell();
  }
  if (thunder_wait && !--thunder_wait) SFX |= SFX_THUNDER | thunder_far;
  if (++weather_tick & 3) return;
  RAIN = toward(RAIN, RAIN_TO);
  FOG = toward(FOG, FOG_TO);
  WIND = toward(WIND, WIND_TO);
  u8 kind = (WEATHER & W_PRECIP) >> PRECIP_SHIFT;
  // Heavy rain or hail makes a storm. Heavy snow is a blizzard, which has
  // wind but no thunder; only a glitch in this register strikes in the snow.
  if (WEATHER & W_DRIFT) {
    if (RAIN > 170 && kind != SNOW) WEATHER |= W_STORM;
    else if ((RAIN < 120 && RAIN_TO < 120) || kind == SNOW) WEATHER &= ~W_STORM;
  }
  // The sound chip's noise beds: snow hushes the rain bed and its patter,
  // hail clatters, and glyphs chirp.
  HISS = kind == SNOW ? RAIN >> 3 : RAIN;
  GRAIN = kind == SNOW ? 0 : kind == HAIL ? 120 : kind == GLYPHS ? 0x80 | 50 : 40;
  u8 calm = WIND > 128 ? WIND - 128 : 128 - WIND;
  u16 gust = calm + calm + (WEATHER & W_STORM ? 80 : 0);
  GUST = gust > 255 ? 255 : gust;
  // Lightning, more often the harder it rains. Sound travels a kilometre in
  // about three seconds; here the farthest strike is heard 2.8 s later.
  if ((WEATHER & (W_STORM | W_LIGHTNING)) == (W_STORM | W_LIGHTNING) && chance() < 3 && chance() < RAIN) {
    u8 far = chance();
    STRIKE = far | 1;
    thunder_far = far >> 2;
    thunder_wait = 9 + (far >> 1) + (far >> 3);
  }
  // A foghorn out past the harbor, every half minute or so in thick fog.
  if ((WORLD & 3) == 2 && FOG > 115) {
    if (++horn > 720) {
      horn = chance();
      SFX |= SFX_HORN;
    }
  } else horn = 420;
}

// ---------------------------------------------------------------- favicon
//
// The browser tab shows a 16 x 16 panel at ICON. Like the LCD it holds palette
// indices, so the sky behind the prompt follows the scene, weather and hour.

static const u8 bayer[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};
// The prompt, four pixels wide, leftmost pixel in bit 3.
static const u8 prompt[7] = {0x8, 0xc, 0x6, 0x3, 0x6, 0xc, 0x8};
// Clear pixels that round off each corner.
static const u8 corners[12] = {0, 1, 16, 14, 15, 31, 224, 240, 241, 239, 254, 255};
static u8 icon_blink;

/** Sky colours 1 to 3 down the icon, dithered like the LCD's sky. */
static u8 sky(u8 x, u8 y) { return (u8)(16 + y + y + y + bayer[((y & 3) << 2) | (x & 3)]) >> 4; }

static void icon_cursor(u8 on) {
  for (u8 y = 10; y < 12; y++)
    for (u8 x = 9; x < 13; x++) ICON[(y << 4) | x] = on ? 17 : sky(x, y);
}

static void icon_draw(void) {
  for (u8 y = 0; y < 16; y++)
    for (u8 x = 0; x < 16; x++) {
      u8 c = sky(x, y);
      if (y >= 4 && y < 11 && x >= 3 && x < 7 && (prompt[y - 4] >> (6 - x)) & 1) c = 16;
      ICON[(y << 4) | x] = c;
    }
  for (u8 i = 0; i < 12; i++) ICON[corners[i]] = 0x80;
  icon_cursor(1);
}

// ---------------------------------------------------------------- rotation

static u16 scene_age;
static u8 scene_asked;

/** A different world, a fresh seed, and mountains a little off true. */
static void reroll(void) {
  u8 c = chance();
  scene(((WORLD & 3) + 1 + ((c + (c << 1)) >> 8)) & 3);
  SEED = chance();
  c = chance();
  HEIGHT = 57 + (((c << 4) - c) >> 8);
  c = chance();
  WIDTH = 53 + (((c << 4) + (c << 3)) >> 8);
}

/** Every AUTO seconds of frames, a new scene, after the display has looked. */
static void rotate(void) {
  u8 r = ROTATE;
  if (scene_asked) {
    if (!(r & R_PENDING)) {
      scene_asked = 0;
      scene_age = 0;
      reroll();
    }
    return;
  }
  u8 auto_s = AUTO;
  if (r & R_SHUFFLE) {
    ROTATE = r & ~R_SHUFFLE;
  } else if (!auto_s || GLASS) {
    scene_age = 0;
    return;
  } else if ((r & R_HELD) || ++scene_age < (u16)((auto_s << 6) - (auto_s << 2))) {
    return;
  }
  ROTATE |= R_PENDING;
  scene_asked = 1;
}

/** The icon's cursor blinks with the LCD's. */
static void icon(void) {
  if (BLINK == icon_blink) return;
  icon_blink = BLINK;
  icon_cursor(icon_blink);
}

// ---------------------------------------------------------------- main

int main(void) {
  wait = 9;
  SEL = pick = 0xff;
  horn = 420;
  icon_draw();
  // The host normally asks for a path before the first frame.
  if (!(EVENTS & EV_NAVIGATE)) {
    REQUEST[0] = '/';
    REQUEST[1] = 0;
    open(0);
  }
  for (;;) {
    frame();
    events();
    if (dirty) render();
    typer();
    weather();
    rotate();
    icon();
  }
}

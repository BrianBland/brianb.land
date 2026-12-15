# Builds the BB32E webfont from glyphs.json (needs fontTools and brotli).
import json, sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
P = 100  # units per pixel
g = json.load(open(sys.argv[1]))
names = ['.notdef'] + ['u%04X' % ord(c) for c in g]
cmap = {ord(c): 'u%04X' % ord(c) for c in g}
fb = FontBuilder(1100, isTTF=True)
fb.setupGlyphOrder(names)
fb.setupCharacterMap(cmap)
glyf = {}
for n in names:
    pen = TTGlyphPen(None)
    if n != '.notdef':
        rows = g[chr(int(n[1:], 16))]
        for r, bits in enumerate(rows):
            c = 0
            while c < 6:
                if bits >> (5 - c) & 1:
                    s = c
                    while c < 6 and bits >> (5 - c) & 1: c += 1
                    x0, x1 = s * P, c * P
                    y1 = (9 - r) * P; y0 = y1 - P
                    pen.moveTo((x0, y0)); pen.lineTo((x0, y1)); pen.lineTo((x1, y1)); pen.lineTo((x1, y0)); pen.closePath()
                else: c += 1
    glyf[n] = pen.glyph()
fb.setupGlyf(glyf)
fb.setupHorizontalMetrics({n: (700, 0) for n in names})
fb.setupHorizontalHeader(ascent=1000, descent=-100)
fb.setupNameTable({'familyName': 'BB32E', 'styleName': 'Regular'})
fb.setupOS2(sTypoAscender=1000, sTypoDescender=-100, sTypoLineGap=0, usWinAscent=1000, usWinDescent=100, fsType=0)
fb.setupPost(isFixedPitch=1)
fb.font.flavor = 'woff2'
fb.save(sys.argv[2])

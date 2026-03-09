# SupaFire WLED — Development Status

> This file is the persistent source of truth for AI-assisted development on this project.
> It lives in the OneDrive-synced project folder. Update it whenever major work completes.
> At the start of any new session, read this file to resume without re-discovering anything.

---

## Current State (Last updated: 2026-03-07)

### Build Status
- `npm test`: **16/16 PASS**
- `pio run -e esp32dev`: **SUCCESS** — 81.6% Flash, 24.9% RAM
- `node --check tools/dev-server.js`: **OK**

### What's Complete
All work through the "parity + completeness" pass and effect simulation pass is DONE:
1. ✅ Dev server endpoint parity (all WLED API routes simulated)
2. ✅ Custom app — all tabs wired (Home, Effects, Color, Presets, Audio, Devices, Settings)
3. ✅ Effect liveview simulations — all 219 effects (IDs 0–218) have unique visual simulations
4. ✅ Default fallback uses user's colors instead of rainbow
5. ✅ Integration fixes: CCT, sync toggles, classic UI link, settings routing, test timing

---

## Architecture Quick Reference

### Development Server
- **File**: `tools/dev-server.js`
- **Start**: `node tools/dev-server.js` (port 8080)
- **Kill port if stuck**: `Get-NetTCPConnection -LocalPort 8080 | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`
- **App URL**: http://localhost:8080/app/shell.htm
- **Classic UI**: http://localhost:8080/index.htm
- Simulates WLED HTTP + WebSocket. Broadcasts binary liveview frames at 10Hz.

### Custom App (SPA)
- **File**: `wled00/data/app/shell.htm` — entire SPA (~1500+ lines)
- **API**: `wled00/data/skin/api.js` — PG namespace
- **Styles**: `wled00/data/skin/primitives.css`, `base.css`, `tokens.css`
- **Components**: `wled00/data/skin/primitives.js` — router, dial, sheets, hero canvas

### Build
```
npm run build       # Rebuild html_*.h from wled00/data/ (3s)
npm test            # 16 tests (~60s)
python -m platformio run -e esp32dev  # Firmware build (~60s cached, 20min first time)
```

---

## Key Implementation Details

### Dev Server — generateLiveviewPixels (tools/dev-server.js ~line 780)
Per-LED loop with `switch(fx)`. Available variables:
- `fx` effect ID, `col`/`col2`/`col3` colors, `spd`/`intv` (0–1), `t` seconds, `pos` (0–1), `i` index, `count`
- Helper arrays: `seeds[]`, `seeds2[]` (deterministic per-pixel floats)
- Helpers: `hsvToRgb(h,s,v)`, `lerp(a,b,t)`, `clamp(x,lo,hi)`, `push(r,g,b)`, `pnoise(idx,freq)`, `mixC(a,b,m)`

### PG Namespace (wled00/data/skin/api.js)
- `PG.send(obj)` — sends JSON state command over WebSocket
- `PG.state` / `PG.info` — current device state/info
- `PG.hasCCT()`, `PG.has2D()`, `PG.hasAudio()`, `PG.hasRGB()` — capability flags
- `PG.getURL(path)` — constructs URL to connected device

### Important Quirks
- Classic UI link: `window.open(PG.getURL('/index.htm'), '_blank')` — NOT `/` (loops back)
- Settings routing: `startsWith('/settings')` NOT exact `=== '/settings'`
- `info.leds.lc = 1` in dev server default state → `hasRGB() = true`
- CCT slider only shown when `PG.hasCCT()` returns true
- Sync checkboxes (#sync-send-toggle, #sync-recv-toggle) → `{udpn:{send/recv: checked}}`

---

## Effect Simulation Coverage (tools/dev-server.js)

All 219 WLED effects (IDs 0–218) have explicit case handlers. No effect falls through to default.
Default fallback: smooth animated gradient between `col` and `col2` (user's chosen colors).

| ID Range | Category |
|----------|----------|
| 0–9 | Solid, Blink, Breathe, Wipe×2, Random Colors, Sweep, Dynamic, Colorloop, Rainbow |
| 10–11, 40, 60 | Scan, Dual Scan, Scanner, Scanner Dual |
| 12 | Fade |
| 13–14 | Theater Chase, Theater Rainbow |
| 15–16, 52 | Running, Saw, Running Dual |
| 17–22, 49, 51, 74, 80–81, 106 | Twinkle / Sparkle / Fairy variants |
| 18–19 | Dissolve, Dissolve Random |
| 23–26 | Strobe, Strobe Rainbow, Strobe Mega, Blink Rainbow |
| 27–33, 37, 54 | Chase variants (Android, Chase, Chase Random, Chase Rainbow, Flash, Rainbow Runner, Chase 2, Chase 3) |
| 34–36, 38–43 | Colorful, Traffic Light, Sweep Random, Aurora, Stream, Lighthouse, Fireworks, Rain |
| 44–47 | Tetrix, Fire Flicker, Fire 2012, Gradient, Loading |
| 48–50, 62, 91, 95 | Bouncing Balls, Two Dots, Oscillate, Popcorn |
| 53–59 | Image, Tri Wipe, Tri Fade, Lightning, ICU, Multi Comet |
| 63–68 | Pride 2015, Juggle, Palette, Colorwaves, BPM |
| 66, 88, 102 | Fire 2012, Candle, Candle Multi |
| 69–73, 75, 107, 109 | Noise variants, Lake |
| 76–100 | Meteor, Copy Segment, Railway, Ripple, Halloween Eyes, Patterns, Spots, Glitter, Sinelon×3, Drip, Plasma, Percent, Heartbeat |
| 101, 104–117 | Pacifica, Sunrise, Phased, Sine, Flow, Chunchun, Shadows, Blends, TV Simulator, Dynamic Smooth |
| 114, 118–127 | 2D-projected: Rotozoomer, Spaceships, Crazy Bees, Ghost Rider, Blobs, Scrolling Text, Drift Rose, Distortion Waves, Soap, Octopus, Waving Cell |
| 128–165 | Audio-reactive (1D + 2D projected): Pixels, Pixelwave, Juggles, Matripix, Gravimeter, Plasmoid, Puddles, GEQ, Waterfall, Midnoise, Noisemeter, Freqwave, Freqmatrix, Freqpixels, Binmap, Noisefire, Puddlepeak, Noisemove, Ripple Peak, Noise2D, Perlin Move, Firenoise, Squared Swirl, PacMan, DNA, Matrix, Metaballs, Freqmap, Gravcenter, Gravcentric, Gravfreq, DJ Light, Funky Plank, Shimmer, Pulser, Blurz, Drift, Waverly |
| 166–183 | 2D: Sun Radiation, Colored Bursts, Julia, Game of Life, Tartan, Polar Lights, Swirl, Lissajous, Frizzles, Plasma Ball, Flow Stripe, Hiphotic, Sindots, DNA Spiral, Black Hole |
| 184–203 | PS (Particle System): Fireworks 1D, Sparkler, Akemi, PS Volcano, PS Fire, PS Chase, PS Starburst, PS GEQ 1D, PS Fire 1D, PS Box, PS Attractor, PS Impact, PS Waterfall, PS Spray, PS GEQ 2D, PS GEQ Nova, PS Ghost Rider, PS Blobs, PS DripDrop, PS Pinball |
| 218 | SupaFire Visualizer (white comet on black with blue leading edge) |

---

## What Still Could Be Improved (Optional Future Work)

### Bucket B — Accessible via custom app but incomplete
- Segment editor — not in custom app (only single-segment editing via effect/color/palette)
- Nightlight mode selector — only duration + target bri (missing nl.mode 0–3 dropown)
- Transition timing — slider exists but not exposed in current UI flow

### Bucket C — Legacy-linked only (intentional)
- Full settings pages (WiFi, LED hardware, DMX, Pin mapping, etc.) → open legacy pages
- Security/OTA, File editor, Time/NTP, Usermod forms → legacy only

### Effects IDs 169–171 (if they exist in firmware)
- These fell between "2D effects" ranges in the EFFECTS array; verify if they need distinct simulations

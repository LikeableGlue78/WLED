# Precision Glow — Information Architecture

> Production information architecture for a premium LED control app built on the WLED backend. Every decision below is anchored to actual WLED API endpoints, state fields, and device capabilities documented in the frontend audit.

---

## Global App Model

### Persistent Controls — Always Visible Regardless of Page

These controls live in the **Global Header** (top) and **Action Bar** (bottom) and never scroll away.

| Control | Location | WLED State | Behavior |
|---------|----------|------------|----------|
| **Power toggle** | Header, left | `on` (boolean) | POST `{"on": !on}`. Glow icon when on, dim when off. Single tap. |
| **Master brightness** | Header, center-right | `bri` (0–255) | Compact horizontal precision slider. Drag or tap. Sends on release or 100ms debounce. |
| **Current state indicator** | Header, center | `seg[main].fx` name + `seg[main].col[0]` | Text: effect name. Dot: live color swatch. Tap → Effects page. |
| **Page navigation** | Action Bar, bottom | — | 5 visible tabs + overflow. Fixed position, always visible. |

**Why these four are global**: Power and brightness are the two most frequent interactions in any lighting app. Effect name + color dot give "what am I looking at" context on every page. Navigation is self-evident.

### Device/Group Context

- **Single-device mode** (default): The app controls whichever WLED device it's loaded from. Device name shown in header. All commands go to `/json/si`.
- **Multi-device context**: When viewing the Devices page, tapping another device card switches the active target. Header updates to show the new device name. All subsequent API calls route to that device's IP via `getURL()`.
- **Sync groups**: Configured on the Devices page. When sync-send is active (`udpn.send`), a small broadcast icon appears next to the device name in the header to indicate commands are being mirrored.

### Cross-Page State

These values are read once at launch and cached. They determine which controls appear across all pages:

| Flag | Source | Impact |
|------|--------|--------|
| `hasRGB` | `/json/info` → `leds.lc` bitmask | Show/hide color wheel, RGB sliders |
| `hasWhite` | `/json/info` → `leds.lc` bitmask | Show/hide white channel slider |
| `hasCCT` | `/json/info` → `leds.lc` bitmask | Show/hide color temperature slider |
| `has2D` / `isM` | `/json/info` → `leds.matrix` | Show/hide 2D segment controls, transpose, Y-axis fields |
| `AudioReactive` | `/json/info` → `AudioReactive.on` | Show/hide Audio page entirely |
| `maxSeg` | `/json/info` → `leds.maxseg` | Limit segment creation UI |
| `segCount` | state → `seg.length` | Show/hide segment tab on Color page |

---

## Primary Navigation Model

### Action Bar (Bottom Navigation)

5 visible icons + labels. 2 in overflow.

```
┌──────────────────────────────────────────┐
│  ⌂ Home  ·  ✦ Effects  ·  ◉ Color  ·  ♫ Presets  ·  ☰ More  │
└──────────────────────────────────────────┘
```

**Visible tabs**: Home, Effects, Color, Presets, More
**"More" menu** (slide-up pill list): Audio, Devices, Settings

**Why this split**:
- Home / Effects / Color / Presets are the 4 actions users perform in >90% of sessions.
- Audio is conditional (only relevant with AudioReactive firmware). Giving it a permanent tab wastes space for most users.
- Devices is consulted rarely after initial setup.
- Settings is inherently low-frequency.
- The "More" button avoids a cramped 7-icon bar on mobile while keeping everything ≤2 taps away.

**Active state**: Active tab icon uses `--accent-primary` color with subtle glow. Label visible. Inactive tabs use `--text-tertiary`, label hidden on mobile to save space (visible on tablet+).

### Navigation Behavior

| Gesture | Result |
|---------|--------|
| Tap tab | Instant page swap (no transition animation — feels immediate/app-like) |
| Tap "More" | Slide-up pill list with Audio / Devices / Settings options |
| Tap bottom sheet backdrop | Dismiss sheet, stay on current page |
| Swipe down on bottom sheet handle | Dismiss sheet (100px threshold) |
| Back (browser/gesture) | Dismiss bottom sheet if open → otherwise no-op (never navigates away from tab) |
| Long-press on effect/preset card | Context menu: Edit, Favorite, Delete |
| Swipe left on list item | Reveal destructive action (delete) with red background |
| Pull-to-refresh (Devices only) | Re-scan network nodes via `/json/nodes` |

### URL/Hash Routing (SPA)

```
#home        → Home
#effects     → Effects
#color       → Color
#audio       → Audio
#presets     → Presets
#devices     → Devices
#settings    → Settings
```

Hash-based routing (not path-based) because the ESP serves a single `shell.htm` file. Deep-linking into bottom sheets is not supported — sheets are ephemeral UI, not addressable states.

---

## Section 1: Home

### Primary User Goal
See what my lights are doing right now and make fast adjustments without navigating anywhere.

### Emotional Feel
**Calm command center.** Like glancing at a premium thermostat — you see the state, you adjust, you leave. No clutter, no decisions. The hero preview dominates. Everything else is a shortcut.

### Content Hierarchy

```
┌─────────────────────────────────────┐
│          HERO PREVIEW               │  ← Live LED strip/matrix visualization
│   (full-width, 200px, glow edge)    │     WebSocket binary frames → canvas
│                                     │     Auto-detects 1D vs 2D (isM flag)
├─────────────────────────────────────┤
│                                     │
│      ┌───────────────────┐          │
│      │  BRIGHTNESS DIAL  │          │  ← Ring control, 120px, center
│      │      75%          │          │     Maps to: bri (0–255)
│      └───────────────────┘          │     Sends: POST {"bri": value}
│                                     │
├─────────────────────────────────────┤
│  ┌─ACTIVE EFFECT──┐ ┌─ACTIVE COLOR─┐│  ← Two compact info cards, side by side
│  │ Rainbow Cycle   │ │ ████ #FF6B2C ││     Effect card tap → Effects page
│  │ Speed 128       │ │ Palette: Lava││     Color card tap → Color page
│  └────────────────┘ └──────────────┘│
├─────────────────────────────────────┤
│  FAVORITE PRESETS                    │  ← Horizontal scroll, max 6 cards
│  ┌──┐ ┌──┐ ┌──┐ ┌──┐ ┌──┐ ┌──┐    │     Filtered from pJson where ql exists
│  │P1│ │P2│ │P3│ │P4│ │P5│ │P6│    │     Tap → apply preset (POST {"ps": id})
│  └──┘ └──┘ └──┘ └──┘ └──┘ └──┘    │     Visual: color swatch + name
├─────────────────────────────────────┤
│  DEVICE STATUS                      │  ← Single row: name, IP, signal, LED count
│  Living Room  ·  192.168.1.42       │     Source: /json/info
│  ● Online  ·  150 LEDs  ·  ▂▅▇     │     Tap → Devices page
└─────────────────────────────────────┘
```

### Default Visible Controls

| Control | Component | WLED State | Interaction |
|---------|-----------|------------|-------------|
| Hero preview | Hero Preview Panel | WebSocket binary frames (`/json/live` fallback) | View only. Tap → expand to full-screen liveview |
| Brightness dial | Dial/Ring Control | `bri` (0–255) | Drag ring. Sends on release. |
| Active effect card | Control Card (compact) | `seg[main].fx` → effect name from `eJson` | Tap → navigate to Effects |
| Active color card | Control Card (compact) | `seg[main].col[0]` + `seg[main].pal` | Tap → navigate to Color |
| Favorite presets | Horizontal scroll of Preset Cards | `pJson` filtered by `ql` field | Tap → apply preset |
| Device status row | Status Indicator | `/json/info` (name, IP, wifi.signal, leds.count) | Tap → navigate to Devices |

### Advanced Controls (Hidden)

| Control | Access Method | WLED State |
|---------|--------------|------------|
| Night light (sleep timer) | Long-press power icon → bottom sheet | `nl.on`, `nl.dur`, `nl.tbri`, `nl.fade` |
| Transition time | Bottom sheet from effect card | `transition` (10ms units) |
| Live override mode | Not exposed on Home (Settings → Advanced) | `lor` (0–2) |
| UDP sync toggle | Device status row → tap → Devices page | `udpn.send` |

### Simplification vs Stock WLED

| Stock WLED | New App |
|-----------|---------|
| 8 icon buttons in top bar (power, timer, sync, peek, info, nodes, config, PC mode) | Power toggle + brightness slider in header. Everything else relocated to contextual pages. |
| Brightness as a raw range slider | Premium dial/ring control — the centerpiece |
| No live preview on main screen (separate liveview page) | Hero preview always visible, real-time via WebSocket |
| Preset list buried in tab #4 | Favorite presets promoted to horizontal scroll on Home |
| Device info in a modal popup | Clean status row at bottom of Home |

### Components Used
Hero Preview Panel, Dial/Ring Control, Control Card (compact variant), Preset Card (mini), Status Indicator

---

## Section 2: Effects

### Primary User Goal
Find an effect I like, apply it, and tune it — quickly.

### Emotional Feel
**Browsing a curated gallery.** Not scrolling a database dump. Each effect feels like a deliberate choice. Selecting one should feel immediate — the lights change and the controls appear, like opening a drawer.

### Content Hierarchy

```
┌─────────────────────────────────────┐
│          HERO PREVIEW               │  ← Shows selected effect running live
│                                     │     Updates immediately on effect change
├─────────────────────────────────────┤
│  ┌─ALL──┐ ┌─FAVORITES─┐ ┌─BY TYPE─┐│  ← Pill Toggle (3 segments)
│  │██████│ │            │ │         ││
│  └──────┘ └────────────┘ └─────────┘│
├─────────────────────────────────────┤
│  🔍 Search effects...               │  ← Collapsible search bar
├─────────────────────────────────────┤
│                                     │
│  EFFECT LIST (vertical scroll)      │
│  ┌─────────────────────────────────┐│
│  │ ★  Rainbow Cycle          ▸    ││  ← Effect Card: favorite toggle, name
│  ├─────────────────────────────────┤│     fxdata flags shown as subtle badges
│  │ ☆  Chase                  ▸    ││     (1D, 2D, 🔊 volume, 🎵 frequency)
│  ├─────────────────────────────────┤│
│  │ ★  Breathe                ▸    ││     Tap → applies effect + opens settings
│  ├─────────────────────────────────┤│     POST {"seg": [{"fx": effectId}]}
│  │    ...                         ││
│  └─────────────────────────────────┘│
│                                     │
├─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┤
│  BOTTOM SHEET: EFFECT SETTINGS      │  ← Slides up when effect is tapped
│  ┌─────────────────────────────────┐│
│  │ Speed  ───────────○──── 128    ││  ← Precision Slider → seg.sx (0–255)
│  │ Intensity ────○───────── 200   ││  ← Precision Slider → seg.ix (0–255)
│  │                                 ││
│  │ ▾ Advanced                      ││  ← Expandable section
│  │   Custom 1  ──────○────  128   ││     seg.c1 (0–255) — label from fxdata
│  │   Custom 2  ────○──────   64   ││     seg.c2 (0–255) — label from fxdata
│  │   Custom 3  ──○────────    8   ││     seg.c3 (0–31) — label from fxdata
│  │   ☐ Option 1  ☑ Option 2      ││     seg.o1, o2, o3 — labels from fxdata
│  │                                 ││
│  │ Palette ▸ [current palette]     ││  ← Tap → navigates to Color page
│  └─────────────────────────────────┘│
└─────────────────────────────────────┘
```

### Default Visible Controls

| Control | Component | WLED State | Source |
|---------|-----------|------------|--------|
| Effect list | Scrollable list of Control Cards (interactive) | `eJson` (effect names by index) | GET `/json/effects` |
| Pill toggle (All / Favorites / By Type) | Pill Toggle | Client-side filter (favorites stored in `localStorage`) | — |
| Search bar | Text input with icon | Client-side fuzzy match on effect names | — |
| Speed slider | Precision Slider | `seg[selected].sx` (0–255) | In bottom sheet |
| Intensity slider | Precision Slider | `seg[selected].ix` (0–255) | In bottom sheet |

### Advanced Controls (Bottom Sheet, Expandable)

| Control | WLED State | Visibility Rule |
|---------|------------|-----------------|
| Custom slider 1 (labeled from `fxdata`) | `seg.c1` (0–255) | Only if `fxdata[fx]` defines a c1 label |
| Custom slider 2 | `seg.c2` (0–255) | Only if `fxdata[fx]` defines a c2 label |
| Custom slider 3 | `seg.c3` (0–31) | Only if `fxdata[fx]` defines a c3 label |
| Option checkbox 1 | `seg.o1` (boolean) | Only if `fxdata[fx]` defines an o1 label |
| Option checkbox 2 | `seg.o2` (boolean) | Only if fxdata defines |
| Option checkbox 3 | `seg.o3` (boolean) | Only if fxdata defines |
| Palette shortcut | `seg.pal` | Always — links to Color page Palette tab |
| Transition time | `transition` | Always — but collapsed under "Advanced" |

### Effect Categories ("By Type" tab)

Map the `fxdata` flags into user-friendly groups:

| Category | Filter Rule | Example Effects |
|----------|-------------|-----------------|
| Solid & Static | `fx === 0` or no animation metadata | Solid, Static |
| Flow & Gradient | Name contains "gradient", "flow", "fade" | Gradient, Flow, Fade |
| Pulse & Breathe | Name contains "pulse", "breathe", "blink" | Breathe, Blink, Pulse |
| Chase & Scan | Name contains "chase", "scan", "wipe" | Chase, Scanner, Wipe |
| Rainbow & Color | Name contains "rainbow", "color" | Rainbow, Colorful, Color Waves |
| Twinkle & Sparkle | Name contains "twinkle", "sparkle", "fire" | Twinkle, Fireworks, Fire |
| Audio Reactive 🔊 | `fxdata` flags contain `v` or `f` | Volume, Frequency, DJ Light |
| 2D Matrix | `fxdata` flags contain `2` | Matrix, DNA, Drift |

Categories are **client-side** — no backend change required. Effect names and fxdata flags are the only inputs.

### Simplification vs Stock WLED

| Stock WLED | New App |
|-----------|---------|
| ~180 effects in a flat scrollable list, no categories | Categorized tabs + search + favorites |
| 4 filter checkboxes (1D, 2D, volume, frequency) | Clean pill toggle with "By Type" curated groups |
| Speed/intensity/custom sliders always visible inline | Speed + intensity in bottom sheet; custom params behind "Advanced" expand |
| Effect ID visible, no visual distinction between effects | Clean cards with capability badges |
| Selecting an effect doesn't show its parameters prominently | Tapping an effect immediately opens parameter bottom sheet |

### Components Used
Hero Preview Panel, Pill Toggle, Control Card (interactive), Precision Slider, Bottom Sheet

---

## Section 3: Color

### Primary User Goal
Choose a color for my lights — either a single solid color or a palette for effects to use.

### Emotional Feel
**Precision instrument.** The color wheel should feel like a physical dial — responsive, smooth, satisfying. Palette selection should feel like browsing fabric swatches. Segment editing is powerful but tucked away, revealed only when the user is ready.

### Content Hierarchy

```
┌─────────────────────────────────────┐
│          HERO PREVIEW               │  ← Shows current color state on strip
│                                     │     Live-color reflected in glow edge
├─────────────────────────────────────┤
│  ┌─SOLID─┐ ┌─PALETTE──┐ ┌SEGMENTS┐ │  ← Pill Toggle (2 or 3 tabs)
│  │███████│ │           │ │        │ │     Segments tab hidden if segCount ≤ 1
│  └───────┘ └───────────┘ └────────┘ │
├─────────────────────────────────────┤
│                                     │
│  SOLID TAB:                         │
│                                     │
│      ┌──────────────────┐           │
│      │   COLOR WHEEL    │           │  ← HSV picker (iro.js or custom)
│      │    (220px)       │           │     Maps to seg.col[csel] (RGBW)
│      │                  │           │     Touch → immediate color update
│      └──────────────────┘           │
│                                     │
│  Brightness ────────○──── 85%       │  ← Value slider (HSV V channel)
│                                     │
│  White ─────○────────────  30       │  ← Only if hasWhite; seg.col[csel][3]
│                                     │
│  RECENT COLORS                      │  ← Horizontal row, last 6 used
│  ┌──┐ ┌──┐ ┌──┐ ┌──┐ ┌──┐ ┌──┐   │     Stored in localStorage
│  │  │ │  │ │  │ │  │ │  │ │  │   │     Tap → apply color
│  └──┘ └──┘ └──┘ └──┘ └──┘ └──┘   │
│                                     │
├─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┤
│  PALETTE TAB:                       │
│                                     │
│  🔍 Search palettes...              │  ← Filter on palette names from lJson
│                                     │
│  PALETTE GRID (2-column)            │
│  ┌────────────┐ ┌────────────┐      │
│  │ ░░▓██▓░░░  │ │  ░▒▓█▓▒░  │      │  ← Visual gradient swatch per palette
│  │ Rainbow    │ │  Lava      │      │     Swatch data from /json/palx?page=N
│  └────────────┘ └────────────┘      │     Tap → apply: POST {"seg":[{"pal":id}]}
│  ┌────────────┐ ┌────────────┐      │     Active palette: accent border + glow
│  │  ████████  │ │  ░░░███░░  │      │
│  │ Ocean      │ │  Forest    │      │
│  └────────────┘ └────────────┘      │
│                                     │
├─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┤
│  SEGMENTS TAB (if segCount > 1):    │
│                                     │
│  ┌─────────────────────────────────┐│
│  │ Seg 0: LEDs 0–74    [On] [Bri]│ │  ← Compact segment card
│  │ ██████  Rainbow Cycle          │ │     Color swatch + effect name
│  │                            ▸   │ │     Tap ▸ → segment editor bottom sheet
│  ├─────────────────────────────────┤│
│  │ Seg 1: LEDs 75–149  [On] [Bri]│ │
│  │ ██████  Breathe                │ │
│  │                            ▸   │ │
│  └─────────────────────────────────┘│
│                                     │
│  ┌─ + Add Segment ─────────────────┐│  ← Only if segCount < maxSeg
│  └─────────────────────────────────┘│
└─────────────────────────────────────┘
```

### Default Visible Controls (Solid Tab)

| Control | Component | WLED State | Notes |
|---------|-----------|------------|-------|
| Color wheel | HSV picker (iro.js or custom) | `seg[sel].col[csel]` → RGB | 220px, touch-responsive |
| Value/brightness slider | Precision Slider | HSV V channel | Separate from master bri |
| White channel slider | Precision Slider | `seg[sel].col[csel][3]` | **Conditional**: only if `hasWhite` |
| Recent colors | Horizontal swatch row | `localStorage` | Last 6, tap to apply |

### Default Visible Controls (Palette Tab)

| Control | Component | WLED State | Notes |
|---------|-----------|------------|-------|
| Palette grid | 2-column card grid | `lJson` (palette names) + `palx` (swatch data) | Visual swatches, not text list |
| Search | Text input | Client-side filter | Filter on palette names |

### Default Visible Controls (Segments Tab)

| Control | Component | WLED State | Notes |
|---------|-----------|------------|-------|
| Segment card list | Control Card (compact, interactive) | `seg[]` | Shows range, power, brightness, color, effect |
| Add segment button | Card-style button | `makeSeg()` | Only if `segCount < maxSeg` |

### Advanced Controls (Bottom Sheets)

**Color Advanced** (long-press color wheel or tap "Advanced" button):

| Control | WLED State | Notes |
|---------|------------|-------|
| RGB sliders (R, G, B) | `seg.col[csel][0–2]` | 0–255 each |
| Hex input | same, parsed | Text input, RRGGBB or RRGGBBWW format |
| Kelvin/CCT slider | `seg.cct` (0–255) | **Conditional**: only if `hasCCT` |
| Color slot selector (slot 0/1/2) | `csel` (0–2) | 3 slots: effect color, background, custom |
| Hue slider | HSV H channel | 0–359 |
| Saturation slider | HSV S channel | 0–100 |

**Segment Editor** (tap ▸ on segment card):

| Control | WLED State | Notes |
|---------|------------|-------|
| Start LED | `seg.start` (0–65535) | Number input |
| Stop LED | `seg.stop` (1–65535) | Number input |
| Start Y / Stop Y | `seg.startY` / `seg.stopY` | **Conditional**: only if `has2D` |
| Grouping | `seg.grp` (1–255) | Number input |
| Spacing | `seg.spc` (0–255) | Number input |
| Offset | `seg.of` (0–255) | Number input |
| Reverse | `seg.rev` (boolean) | Toggle |
| Reverse Y | `seg.rY` (boolean) | **Conditional**: only if `has2D` |
| Mirror | `seg.mi` (boolean) | Toggle |
| Mirror Y | `seg.mY` (boolean) | **Conditional**: only if `has2D` |
| Transpose | `seg.tp` (boolean) | **Conditional**: only if `has2D` |
| 1D→2D mapping | `seg.m12` (0–4) | **Conditional**: only if `has2D` |
| Blend mode | `seg.bm` (0–15) | Select dropdown |
| Sound simulator | `seg.si` (0–3) | **Conditional**: only if no AudioReactive |
| Freeze | `seg.frz` (boolean) | Toggle |
| Delete segment | `delSeg()` | Confirmation required |

### Simplification vs Stock WLED

| Stock WLED | New App |
|-----------|---------|
| Color wheel + 5 sliders (H/S/V/K/W) + 9 quick colors + 3 slots + hex input all visible at once | Wheel + value slider + optional white. Everything else in "Advanced" bottom sheet |
| 9 hardcoded quick-color buttons | 6 recent-colors from actual usage (more useful) |
| Palette list as text names in a scrollable div | 2-column visual swatch grid with gradient previews |
| Segments as a full primary tab | Segments as a conditional sub-tab, only shown if >1 segment exists |
| All segment fields visible in an expanded inline form | Compact segment cards, full editor in bottom sheet |
| 3 color slots always shown | Color slots hidden in Advanced — most users never need slots 1 and 2 |

### Components Used
Hero Preview Panel, Pill Toggle, HSV Color Picker (custom or iro.js), Precision Slider, Control Card (compact), Bottom Sheet, Status Indicator

---

## Section 4: Audio

### Primary User Goal
Make my lights react to music or sound.

### Emotional Feel
**Live performance monitor.** Active, responsive, but not chaotic. The page should feel alive when audio is flowing — frequency bars pulsing, effects reacting — but never overwhelming. When audio is off, the page should clearly communicate "nothing happening" and invite the user to turn it on.

### Visibility Rule

**This entire page is conditional.** If `/json/info` does not report `AudioReactive` in the device info, the Audio tab is hidden from the "More" menu entirely, replaced with a graceful absence (no error, no disabled state — it simply doesn't exist for non-audio hardware).

### Content Hierarchy

```
┌─────────────────────────────────────┐
│          HERO PREVIEW               │  ← Live frequency visualization
│   ▁▂▃▅▇█▇▅▃▂▁▂▃▅▇█▇▅▃▂▁          │     Canvas-rendered bar graph
│                                     │     Data from WebSocket binary frames
├─────────────────────────────────────┤
│                                     │
│  Audio Source                       │
│  ┌──MIC──┐ ┌─LINE IN─┐ ┌──OFF──┐  │  ← Pill Toggle (3 segments)
│  │███████│ │          │ │       │  │     Maps to AudioReactive usermod config
│  └───────┘ └──────────┘ └───────┘  │
│                                     │
│  Gain ──────────────○──── 75%       │  ← Precision Slider
│                                     │     Maps to AudioReactive gain param
├─────────────────────────────────────┤
│  AUDIO-REACTIVE EFFECTS             │  ← Filtered subset of eJson
│  ┌─────────────────────────────────┐│     Filter: fxdata flags contain 'v' or 'f'
│  │ ★  DJ Light              🔊  ▸ ││     Badge: 🔊 volume, 🎵 frequency
│  ├─────────────────────────────────┤│
│  │ ☆  Pixels (audio)        🎵  ▸ ││     Tap → applies effect + opens settings
│  ├─────────────────────────────────┤│     Same bottom sheet as Effects page
│  │ ☆  Waterfall              🔊  ▸ ││
│  └─────────────────────────────────┘│
│                                     │
└─────────────────────────────────────┘
```

### Default Visible Controls

| Control | Component | WLED State | Notes |
|---------|-----------|------------|-------|
| Frequency visualization | Hero Preview Panel (audio variant) | WebSocket frames | Canvas bar graph |
| Audio source toggle | Pill Toggle | AudioReactive usermod params | Microphone / Line-In / Off |
| Gain slider | Precision Slider | AudioReactive usermod gain | 0–255 |
| Audio-reactive effect list | Scrollable list of Control Cards | `eJson` filtered by `fxdata` flags `v`/`f` | Subset of full effect list |

### Advanced Controls (Bottom Sheet)

| Control | WLED State | Notes |
|---------|------------|-------|
| Noise gate threshold | AudioReactive usermod | Slider |
| AGC (auto gain control) mode | AudioReactive usermod | Toggle / select |
| Frequency range (low/high cut) | AudioReactive usermod | Dual slider |
| Sound simulator index | `seg.si` (0–3) | For testing without mic |
| Input calibration | AudioReactive usermod | Guided flow |

### Simplification vs Stock WLED

| Stock WLED | New App |
|-----------|---------|
| Audio-reactive effects mixed into main ~180 effect list with a filter checkbox | Dedicated Audio page with only audio effects pre-filtered |
| No dedicated audio source or gain controls on main UI (buried in usermod settings) | Audio source + gain front-and-center |
| No frequency visualization on main screen | Hero preview becomes frequency visualizer |
| Audio settings scattered across usermod config page | Consolidated audio controls with advanced bottom sheet |

### Components Used
Hero Preview Panel (audio variant), Pill Toggle, Precision Slider, Control Card (interactive), Bottom Sheet

---

## Section 5: Presets

### Primary User Goal
Save my favorite lighting setups and recall them instantly. Create automated sequences.

### Emotional Feel
**Personal collection.** Like a gallery of saved looks. Each preset should be visually identifiable by its color swatch — the user should never have to read a name to find the preset they want. Creating a preset should feel like "saving a photo" — one tap, done.

### Content Hierarchy

```
┌─────────────────────────────────────┐
│          HERO PREVIEW               │  ← Shows colors of selected/active preset
│                                     │     Or current state if no preset active
├─────────────────────────────────────┤
│  ┌─MY PRESETS──┐ ┌──PLAYLISTS──┐   │  ← Pill Toggle (2 tabs)
│  │█████████████│ │              │   │
│  └─────────────┘ └──────────────┘   │
├─────────────────────────────────────┤
│                                     │
│  MY PRESETS TAB (card grid):        │
│                                     │
│  ┌────────────┐ ┌────────────┐      │  ← 2-column card grid
│  │ ░░▓██▓░░░  │ │  █████████ │      │     Each card: color swatch + name
│  │ Evening    │ │  Party     │      │     Active preset: accent border + glow
│  │         ★  │ │         ★  │      │     Tap → apply: POST {"ps": id}
│  └────────────┘ └────────────┘      │     Long-press → context menu
│  ┌────────────┐ ┌────────────┐      │
│  │  ████████  │ │  ░▒▓█▓▒░  │      │     Swatch generated from preset's
│  │ Reading    │ │  Movie     │      │     seg.col values stored in pJson
│  └────────────┘ └────────────┘      │
│                                     │
│  ┌─ + Save Current State ──────────┐│  ← Primary action card
│  └─────────────────────────────────┘│     Opens save bottom sheet
│                                     │
├─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┤
│  PLAYLISTS TAB:                     │
│                                     │
│  ┌─────────────────────────────────┐│
│  │ Weekend Vibes  ·  5 presets     ││  ← Playlist card: name, count, duration
│  │ 45 min total   ·  ▶ Play       ││     Tap Play → apply playlist
│  │                            ▸   ││     Tap ▸ → edit bottom sheet
│  ├─────────────────────────────────┤│
│  │ Chill Night  ·  3 presets       ││
│  │ 30 min total   ·  ▶ Play       ││
│  └─────────────────────────────────┘│
│                                     │
│  ┌─ + Create Playlist ─────────────┐│
│  └─────────────────────────────────┘│
└─────────────────────────────────────┘
```

### Default Visible Controls

| Control | Component | WLED State | Notes |
|---------|-----------|------------|-------|
| Preset card grid | Card grid of Preset Cards | `pJson` — all presets from `/presets.json` | Swatches from stored `seg.col` values |
| Save current state | Card-style button | `psave` parameter in POST to `/json/si` | Opens name-entry bottom sheet |
| Playlist cards | Control Card (compact) | `pJson` entries where `.playlist` exists | Play + edit actions |
| Create playlist button | Card-style button | — | Opens playlist editor bottom sheet |

### Advanced Controls (Bottom Sheets)

**Save Preset Bottom Sheet**:

| Control | WLED State | Notes |
|---------|------------|-------|
| Preset name | `n` field in preset | Text input |
| Quick-load label | `ql` field | 1–2 character shortcut |
| Include brightness | `ib` flag | Toggle — save current bri or not |
| Save segment bounds | `sb` flag | Toggle |
| Checked segments only | `sc` flag | Toggle |

**Playlist Editor Bottom Sheet**:

| Control | WLED State | Notes |
|---------|------------|-------|
| Preset sequence | `playlist.ps` array | Drag-to-reorder list of presets |
| Duration per preset | `playlist.dur` array | Per-item duration input (seconds) |
| Transition per preset | `playlist.transition` array | Per-item transition time |
| Shuffle | `playlist.r` (boolean) | Toggle |
| Repeat count | `playlist.repeat` (0=infinite) | Number input |
| End behavior | `playlist.end` (0/255/preset_id) | Select: stop / restore / specific preset |

**Preset Context Menu** (long-press):

| Action | API |
|--------|-----|
| Apply | POST `{"ps": id}` |
| Edit name | Rename via preset save |
| Set as favorite (quick-load) | Set `ql` field |
| Set as boot preset | POST setting `bootps` |
| Delete | POST `{"pdel": id}` |

### Simplification vs Stock WLED

| Stock WLED | New App |
|-----------|---------|
| Presets as a text list in tab #4 with inline edit/delete buttons | Visual card grid with color swatches, long-press for actions |
| Playlist editor inline with complex add/remove/duration rows | Clean playlist editor in a bottom sheet |
| Preset creation form with checkboxes always visible | "Save Current State" button → name-entry bottom sheet |
| Quick-load buttons as a separate row above presets | Quick-load = favorites, shown on Home page |
| No visual distinction between presets — just names | Color swatch per preset generated from stored segment colors |

### Components Used
Hero Preview Panel, Pill Toggle, Preset Card (with swatch), Control Card (compact), Bottom Sheet, Card Grid

---

## Section 6: Devices

### Primary User Goal
See my device, check its health, and configure multi-device sync.

### Emotional Feel
**Control room overview.** Clean, informational, slightly technical. This is the one page where showing network details and firmware versions is appropriate. It should feel like a well-designed "About this device" screen — organized, readable, no noise.

### Content Hierarchy

```
┌─────────────────────────────────────┐
│  THIS DEVICE                        │  ← Primary device card (highlighted)
│  ┌─────────────────────────────────┐│
│  │ ● Online                        ││
│  │ Living Room Strip               ││  ← name from /json/info
│  │ 192.168.1.42  ·  150 LEDs      ││  ← leds.count
│  │ Signal: ▂▅▇ 85%  ·  32°C       ││  ← wifi.signal
│  │ v0.15.0 (Kuuhaku)               ││  ← ver, cn
│  │                                  ││
│  │ ┌Identify┐  ┌Restart┐          ││  ← Quick actions
│  └─────────────────────────────────┘│
├─────────────────────────────────────┤
│  SYNC                               │
│  ┌─────────────────────────────────┐│
│  │ Send ○─────────── ☑             ││  ← udpn.send toggle
│  │ Receive ○───────── ☑            ││  ← udpn.recv toggle
│  │                                  ││
│  │ ▾ Advanced Sync                  ││  ← Expandable
│  │   Broadcast IP: 255.255.255.255 ││     From settings_sync.htm fields
│  │   UDP Port: 21324               ││
│  │   Sync groups...                 ││
│  └─────────────────────────────────┘│
├─────────────────────────────────────┤
│  OTHER DEVICES ON NETWORK           │  ← From /json/nodes
│  ┌─────────────────────────────────┐│
│  │ ● Kitchen Accent                 ││  ← Device cards with live status
│  │   192.168.1.43 · 60 LEDs       ││     Each shows: name, IP, LED count, status
│  │   v0.15.0  ██████               ││     Mini color swatch from node state
│  ├─────────────────────────────────┤│
│  │ ○ Bedroom (offline)             ││     Offline: dimmed, --text-tertiary
│  │   192.168.1.44 · 30 LEDs       ││
│  └─────────────────────────────────┘│
│                                     │
│  Pull down to re-scan network ↓     │
├─────────────────────────────────────┤
│  DEVICE DETAILS                     │  ← Expandable info section
│  ┌─────────────────────────────────┐│
│  │ Uptime: 3d 14h 22m             ││  ← getRuntimeStr(info.uptime)
│  │ Free heap: 42 KB               ││  ← info.freeheap
│  │ Flash: 4 MB                    ││  ← info.flash
│  │ Architecture: esp32            ││  ← info.arch
│  │ MAC: AA:BB:CC:DD:EE:FF         ││  ← info.mac
│  │ CPU: 240 MHz                   ││  ← info.clock
│  │ Filesystem: 1.2/3.0 MB         ││  ← info.fs.u / info.fs.t
│  └─────────────────────────────────┘│
└─────────────────────────────────────┘
```

### Default Visible Controls

| Control | Component | WLED State | Notes |
|---------|-----------|------------|-------|
| This Device card | Device Card (highlighted variant) | `/json/info` | Name, IP, LEDs, signal, version |
| Sync toggles | Toggle switches | `udpn.send`, `udpn.recv` | POST `{"udpn": {"send": bool}}` |
| Other Device list | Device Card (standard) | `/json/nodes` | Pull-to-refresh to re-scan |
| Identify button | Action button | Flashes LEDs briefly | POST `{"seg": [{"fx": 0, "col": [[255,255,255]]}]}` then restore |
| Restart button | Action button | Firmware restart | Confirmation dialog required |

### Advanced Controls (Expandable)

| Control | Source | Notes |
|---------|--------|-------|
| Advanced sync settings | `settings_sync.htm` fields | Broadcast IP, UDP port, groups |
| Device details | `/json/info` | Uptime, heap, flash, arch, MAC, CPU, filesystem |
| OTA update shortcut | Links to Settings → About → Update | Not inline — just a link |

### Simplification vs Stock WLED

| Stock WLED | New App |
|-----------|---------|
| Nodes in a popup modal triggered by top-bar icon | Dedicated Devices page with organized sections |
| Device info in a separate popup modal | Integrated into "This Device" card + expandable details |
| Sync toggle as a single icon in top bar | Clear send/receive toggles with labels |
| Settings_sync.htm as separate form page | Inline expandable section on Devices page |
| No device identification feature | "Identify" button to flash LEDs |

### Components Used
Device Card (highlighted + standard variants), Control Card, Toggle Switch, Status Indicator, Bottom Sheet (for advanced sync)

---

## Section 7: Settings

### Primary User Goal
Configure my device hardware and network — then leave and never come back (until firmware update day).

### Emotional Feel
**Organized toolbox.** Not exciting, but deeply competent. Clear groupings, readable labels, no surprises. The one place where density is acceptable — but organized density, not a wall of inputs.

### Content Hierarchy

```
┌─────────────────────────────────────┐
│  SETTINGS                           │
├─────────────────────────────────────┤
│                                     │
│  ┌─ Network ─────────────────── ▸ ┐│  ← Settings Group Card
│  │  WiFi, hostname, AP mode       ││     Tap → bottom sheet with form
│  └─────────────────────────────────┘│     Backend: settings_wifi.htm fields
│                                     │     POST to /settings (same field names)
│  ┌─ LED Hardware ────────────── ▸ ┐│
│  │  Type, count, pins, power      ││     Backend: settings_leds.htm fields
│  └─────────────────────────────────┘│     Largest/most complex settings page
│                                     │
│  ┌─ Appearance ──────────────── ▸ ┐│
│  │  Theme, UI preferences         ││     Backend: settings_ui.htm fields
│  └─────────────────────────────────┘│
│                                     │
│  ┌─ Time & Automation ──────── ▸ ┐│
│  │  NTP, timezone, macros, alarms ││     Backend: settings_time.htm fields
│  └─────────────────────────────────┘│
│                                     │
│  ┌─ Security ────────────────── ▸ ┐│
│  │  Password, OTA lock, CORS      ││     Backend: settings_sec.htm fields
│  └─────────────────────────────────┘│
│                                     │
│  ┌─ Advanced ────────────────── ▸ ┐│  ← Collapsed by default
│  │  Pins, 2D matrix, DMX, usermods││     Conditional sub-items:
│  └─────────────────────────────────┘│     - 2D only if has2D
│                                     │     - DMX only if compiled in
│  ┌─ About ──────────────────── ▸ ┐│     - Usermods only if present
│  │  Firmware, update, factory reset││
│  └─────────────────────────────────┘│
│                                     │
└─────────────────────────────────────┘
```

### Settings Groups → Backend Mapping

| Group | Bottom Sheet Contains | Backend Source | Form POST Target |
|-------|----------------------|----------------|-----------------|
| **Network** | SSID, password, static IP, gateway, subnet, DNS, AP SSID, AP password, AP channel, mDNS hostname | `settings_wifi.htm` | POST `/settings` with wifi form fields |
| **LED Hardware** | LED count, data pin, clock pin, LED type (WS2812B/SK6812/etc), color order (GRB/RGB/BGR), brightness limit, current limit (mA), auto-brightness | `settings_leds.htm` | POST `/settings` with LED form fields |
| **Appearance** | Theme (dark/light), brand color, show labels, server description | `settings_ui.htm` | POST `/settings` with UI form fields |
| **Time & Automation** | NTP server, timezone, UTC offset, macro 0–16 (button/boot/timer actions), countdown, sunrise/sunset | `settings_time.htm` | POST `/settings` with time form fields |
| **Security** | Device password, OTA enable/disable, OTA password, lock settings, factory reset | `settings_sec.htm` | POST `/settings` with sec form fields |
| **Advanced → Pins** | GPIO assignments for data, clock, button, relay, IR, sensor | `settings_pin.htm` | Via `/settings/s.js?p=` servlet |
| **Advanced → 2D Matrix** | Width, height, serpentine, panel type, rotation | `settings_2D.htm` | POST `/settings` with 2D form fields |
| **Advanced → DMX** | DMX channels, fixture mapping, universe | `settings_dmx.htm` | POST `/settings` with DMX form fields |
| **Advanced → Extensions** | Usermod configuration (dynamic forms) | `settings_um.htm` | POST `/settings` with UM form fields |
| **About** | Firmware version, build date, hardware type, free memory, filesystem usage, **Update Firmware** button (OTA upload), **Factory Reset** button (with confirmation) | `/json/info` + `update.htm` | OTA: POST to `/update`; Reset: POST specific reset command |

### Critical Implementation Note

**Settings form fields must use the exact same `name` attributes as the current WLED settings pages.** The firmware C++ code parses URL-encoded form data by field name. The new UI wraps the same fields in better visual containers, but the POST payload is identical.

| Approach | Risk |
|----------|------|
| ✅ Wrap existing form fields in new card/bottom-sheet layout | Low — same POST, same field names |
| ❌ Rebuild form handling with new field names | **Breaks firmware** — firmware won't parse unknown fields |
| ✅ Load field values from `/settings/s.js?p=N` servlet | Compatible — same data source |
| ❌ Try to read settings from `/json/info` | Incomplete — info endpoint doesn't expose all settings |

### Simplification vs Stock WLED

| Stock WLED | New App |
|-----------|---------|
| 11 separate pages, each a full-page navigation | Single scrollable page with grouped cards → bottom sheet forms |
| Settings hub is a grid of 11 buttons | Clean grouped list with descriptive subtitles |
| All settings pages look identical (table forms) | Each group opens a focused bottom sheet |
| Pin config, 2D, DMX, Usermods always visible | Under "Advanced" — conditional on hardware |
| Factory reset on security page, easy to hit | Under About, behind confirmation dialog |
| OTA update is a separate page | Under About, inline with firmware info |

### Components Used
Control Card (settings group variant), Bottom Sheet (form-containing), Toggle Switch, Precision Slider (for numeric inputs), Status Indicator

---

## Why This Architecture Is Stronger Than Stock WLED

### 1. Progressive Disclosure Replaces Flat Exposure

Stock WLED exposes **everything at once**: 4 tabs × full control surfaces + 8 top-bar buttons + 11 settings pages = ~23 distinct surfaces reachable in 1–2 taps. A new user sees maximum complexity on their first interaction.

The new architecture uses **3 layers of depth**:
- **Layer 1** (always visible): Power, brightness, current state, page navigation
- **Layer 2** (primary page content): Effect list, color wheel, preset grid, device status
- **Layer 3** (bottom sheets): Effect parameters, advanced color, segment editing, playlist editor, settings forms

Most users live in layers 1 and 2. Power users discover layer 3 naturally. Nobody is overwhelmed.

### 2. Every Page Has a Single Clear Purpose

| Page | Stock WLED Role | New App Role |
|------|----------------|--------------|
| Home | Doesn't exist — Colors tab is the default | Calm command center: see state, adjust brightness, recall favorites |
| Effects | Browse + configure in a flat list | Browse (list) then configure (bottom sheet) — two distinct modes |
| Color | Color + palette + segments crammed into one tabbed view | Color picking (Solid) vs palette browsing (Palette) vs segment editing (Segments) — clear sub-modes |
| Presets | Save/load/playlist in an inline form | Visual gallery + save flow + playlist editor — each in its own space |

Stock WLED conflates browsing and editing. The new architecture separates **selection** (main surface) from **configuration** (bottom sheet).

### 3. Global Context Eliminates Modal Overload

Stock WLED puts device info, network nodes, and live preview behind top-bar icon modals. The user must remember which icon does what (they're all abstract glyphs).

The new architecture puts:
- Device info → Devices page (permanent, scrollable, complete)
- Network nodes → Devices page (alongside sync controls)
- Live preview → Hero Preview Panel (always visible on every page)
- Power + brightness → Global header (always accessible)

Nothing requires a modal to see. Every piece of information lives in a spatial location the user can navigate to.

### 4. Conditional UI Reduces Noise

Stock WLED shows all controls regardless of hardware capability. White channel sliders appear even on RGB-only strips. 2D controls appear even on 1D. Audio filter buttons appear even without a microphone.

The new architecture uses `/json/info` capability flags to:
- Show/hide the white channel slider (`hasWhite`)
- Show/hide CCT control (`hasCCT`)
- Show/hide 2D segment fields (`has2D`)
- Show/hide the entire Audio page (`AudioReactive`)
- Show/hide the Segments tab (`segCount > 1`)
- Show/hide DMX and 2D in Advanced settings (compile flags)

The UI adapts to the hardware. Users only see controls that do something on their device.

### 5. The Home Page Gives Agency Without Decisions

Stock WLED drops the user into the Colors tab — a color wheel with 5 sliders and 9 buttons. The first interaction demands a decision: "what color?"

The new Home page shows **what's happening now** (hero preview, effect name, color swatch) and offers **the most common action** (brightness dial). The user can adjust brightness and leave in 2 seconds. Or they can tap through to Effects/Color/Presets for deeper control. The home page serves both the "quick glance" user and the "I want to explore" user without forcing either path.

### 6. Flash Budget Is Respected

By removing sub-apps (182 KB), consolidating CSS (eliminate dual style systems), and using a token-based design system instead of a monolithic stylesheet, the new architecture targets **< 170 KB gzipped** — fitting comfortably within ESP32 flash constraints while delivering a richer, more polished experience.

---

## Content Priority Map

| Priority | Content | Location |
|----------|---------|----------|
| **P0 — Always visible** | Power toggle, master brightness, current state indicator, page navigation | Global header + action bar |
| **P1 — Primary surface** | Hero preview, brightness dial, effect cards, color wheel, preset grid | Page content area |
| **P2 — One tap away** | Effect parameters (speed/intensity), palette search, segment list, playlist list | Sub-tabs or first-level bottom sheets |
| **P3 — On demand** | Custom effect params, RGB/hex input, segment editor, playlist editor, sync config | Expandable sections or second-level bottom sheets |
| **P4 — Rarely needed** | Settings forms, pin config, 2D matrix setup, DMX, factory reset, OTA update | Settings page → group → bottom sheet |

### Hero Preview Content per Page

| Page | Canvas Content | Glow Color Source | Data Source |
|------|---------------|-------------------|-------------|
| Home | Full LED strip/matrix, live state | `seg[0].col[0]` | WebSocket binary frames |
| Effects | Selected effect running in real-time | `seg[main].col[0]` | WebSocket binary frames |
| Color | Current solid color or palette gradient | Picked color / palette gradient | WebSocket binary frames |
| Audio | Frequency bar graph visualization | Average frequency color | WebSocket binary + audio data |
| Presets | Colors of selected/active preset | Preset's stored `seg.col` values | WebSocket binary frames |
| Devices | — (no hero) | — | — |
| Settings | — (no hero) | — | — |

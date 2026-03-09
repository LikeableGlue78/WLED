# WLED Frontend Audit — Production Conversion Analysis

> Audit of the WLED fork at `wled00/data/` for conversion into a premium consumer LED control app under the "Precision Glow" visual direction.

---

## 1. Frontend Architecture Overview

### File Inventory

WLED's frontend is **631 KB uncompressed** across **50 files** in `wled00/data/`. The build pipeline (`tools/cdata.js`) minifies, gzips, and embeds everything into **10 C header files** (`wled00/html_*.h`) served from ESP32/ESP8266 flash memory.

| Category | Files | Size (KB) | Key Files |
|----------|-------|-----------|-----------|
| **Main UI** | 3 | 163.5 | `index.htm` (19), `index.js` (113.5), `index.css` (31) |
| **Settings pages** | 13 | 134.7 | `settings.htm` + 11 `settings_*.htm` + `style.css` + `common.js` |
| **Libraries** | 2 | 32.0 | `iro.js` (27.6), `rangetouch.js` (4.4) |
| **Sub-apps** | 3 dirs | 181.0 | `pixart/` (59), `pixelforge/` (70), `pxmagic/` (53) |
| **Icon system** | 1 dir | 46.0 | `icons-ui/` (fonts, demo, metadata) |
| **Utility pages** | 9 | 74.0 | `liveview`, `edit`, `cpal`, `welcome`, `update`, `404`, `msg`, `dmxmap`, `usermod` |

### Architecture Pattern

- **Monolithic vanilla JS** — no framework, no modules, no build-time transpilation
- **WebSocket-first** real-time communication with HTTP polling fallback
- **Single-page app** for the main UI (`index.htm`); multi-page for settings
- **State**: 45+ global variables in `index.js` (3,163 lines, 160+ functions)
- **Styling**: CSS custom properties (42 vars), icon font (WOFF), no preprocessor
- **Build**: Node.js pipeline → minify → gzip → hex → C headers

### Backend Communication Contract

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/json/si` | Full device state (on/off, brightness, segments, effect, color) |
| GET | `/json/info` | Device info (firmware, LED count, features, uptime, memory) |
| GET | `/json/effects` | Effect name list |
| GET | `/json/palettes` | Palette name list |
| GET | `/json/fxdata` | Effect parameter metadata (slider counts, ranges, names) |
| GET | `/json/palx?page=N` | Palette color preview data (paginated) |
| GET | `/json/nodes` | Other WLED instances on network |
| GET | `/json/live` | Real-time pixel data (HTTP polling) |
| GET | `/presets.json` | User-saved presets |
| POST | `/json/si` | Send control commands (brightness, effect, color, segments) |
| POST | `/upload` | Upload presets/config files |
| POST | `/settings` | Settings form submission (traditional form POST) |
| WS | `ws://host/ws` | Real-time bidirectional state sync + binary liveview frames |

**Critical rule**: All of these endpoints must remain intact. The new frontend is a client-side replacement only.

---

## 2. Primary User-Facing Screens and Their Current Roles

### Main UI — `index.htm` + `index.js` + `index.css`

The main UI is a **4-tab sliding carousel** inside a single HTML file:

| Tab | Purpose | Content |
|-----|---------|---------|
| **Colors** | Color selection + palette browsing | iro.js color wheel (260px HSV), 5 sliders (H/S/V/Kelvin/White), 9 quick-color buttons, 3 color slot selectors, hex input, palette search + list with gradient previews |
| **Effects** | Effect browsing + parameter control | Search bar, 4 filter buttons (2D, audio-reactive, palette-specific), vertical effect list (~180 items), speed/intensity/custom sliders (dynamic per effect) |
| **Segments** | LED segment management | Segment creation/deletion, start/stop LED range, grouping/spacing, blend mode, mirror/reverse toggles, per-segment power/brightness |
| **Presets** | Preset save/load + playlists | Preset list with load/edit/delete, preset creation form, inline playlist editor |

**Top bar**: Power toggle, timer, sync, peek (preview), info, nodes, config, PC mode toggle
**Brightness**: Single master slider below top bar
**Bottom nav**: 4 tab buttons

**Modal overlays**: Device info panel, network nodes, 2D liveview canvas, live input override

### Settings Hub — `settings.htm`

Navigation grid with 11 buttons → each opens a separate `settings_*.htm` page:

| Page | Lines | Purpose |
|------|-------|---------|
| `settings_wifi.htm` | 304 | SSID, password, static IP, AP mode, DNS |
| `settings_leds.htm` | 1,153 | LED type, pin, count, color order, power limit — **largest settings page** |
| `settings_pin.htm` | 25 | GPIO pin allocation (stub — populated server-side) |
| `settings_pininfo.htm` | 99 | Pin reference table (read-only) |
| `settings_2D.htm` | 281 | Matrix width/height, serpentine, rotation, panel mapping |
| `settings_ui.htm` | 274 | Theme, brand color, component visibility toggles |
| `settings_sync.htm` | 269 | UDP/Artnet/E1.31 sync, broadcast IP, port, universe |
| `settings_time.htm` | 232 | NTP server, timezone, DST, macros, alarms |
| `settings_sec.htm` | 94 | Password, OTA enable, hostname, CORS |
| `settings_um.htm` | 309 | Usermod configuration (dynamic forms) |
| `settings_dmx.htm` | 71 | DMX channel mapping (conditional compile flag) |

**Backend coupling is tightest here** — form fields are partially populated by a server-side JS servlet (`/settings/s.js?p=N`), and form submission is a traditional POST with page refresh. No AJAX save pattern.

### Utility Pages

| Page | Role | Production Relevance |
|------|------|---------------------|
| `welcome.htm` (63 lines) | First-run splash | Keep — redesign for brand |
| `update.htm` (85 lines) | OTA firmware update | Keep — critical function |
| `edit.htm` (554 lines) | Config file editor (ace.js) | Hide — power-user/dev tool |
| `liveview.htm` (90 lines) | 1D LED strip visualization | Merge → into hero preview |
| `liveviewws2D.htm` (74 lines) | 2D matrix visualization | Merge → into hero preview |
| `cpal/cpal.htm` (818 lines) | Custom palette editor | Redesign → color page bottom sheet |
| `dmxmap.htm` (24 lines) | DMX channel map | Hide → advanced settings |
| `msg.htm` (19 lines) | Generic message template | Keep as-is |
| `404.htm` (46 lines) | Error page | Keep — restyle |
| `usermod.htm` (4 lines) | Usermod stub | Keep as-is |

### Sub-Applications

| App | Size | Role | Verdict |
|-----|------|------|---------|
| `pixart/` (7 files, 59 KB) | Pixel art drawing tool for LED grids | **Remove** from production app. Niche tool, large footprint, independent codebase. Offer as optional add-on. |
| `pixelforge/` (2 files, 70 KB) | GIF animation editor with omggif.js codec | **Remove** from production app. Specialized tool, 32 KB library alone. Optional add-on. |
| `pxmagic/` (1 file, 53 KB) | Pattern generator (experimental) | **Remove**. Undocumented, large single file. |

**Removing sub-apps saves 182 KB** (29% of total frontend), freeing significant flash space for a richer core UI.

---

## 3. Repeated Controls/Components Already Present

WLED already has implicit component patterns that repeat across the codebase. These are candidates for extraction into a formal component system.

| Pattern | Where Used | Current Implementation |
|---------|-----------|----------------------|
| **Range slider** | Brightness, speed, intensity, custom params, color channels, gain | `<input type="range">` + RangeTouch.js + inline `oninput` handlers |
| **Toggle/checkbox** | Power, sync, nightlight, reverse, mirror, freeze | `<input type="checkbox">` with varied styling |
| **Scrollable list** | Effects list, palette list, preset list, segment list, node list | `<div>` with `overflow-y: auto`, `<li class="lstI">` items |
| **Search/filter** | Effects search, palette search | `<input>` with `oninput` handler calling `search()` |
| **Color picker** | Main color wheel, palette editor, quick-color buttons | iro.js (HSV wheel, 260px) |
| **Modal/overlay** | Info panel, nodes panel, 2D liveview, live override | `<div>` with z-index stacking, toggle via `display: none/block` |
| **Toast notification** | Save confirmation, errors, connection status | `showToast(text, error)` → fixed-position banner |
| **Form group** | All settings pages | `<table>` with label cells + input cells |
| **Icon button** | Top bar (8 buttons), bottom nav, preset actions | `<i class="icons">&#xNNNN;</i>` in `<button>` |
| **Tab navigation** | Main 4-tab carousel, settings hub grid | CSS transform carousel (main), button grid (settings) |

**Missing primitives** that a premium app needs:
- Card container with consistent elevation/padding
- Segmented control / pill toggle (current tabs are raw buttons)
- Dial/ring control (no rotary/circular input exists)
- Bottom sheet (modals are just toggled divs, not sheet-style)
- Sticky action bar (current bottom nav is functional but unstyled)
- Hero preview panel (liveview exists but is a separate page, not integrated)
- Device card with status indicators

---

## 4. Main Usability and Visual Design Problems

### Product Perception Issues

1. **Hobbyist density** — Every parameter is exposed on the primary surface. Speed, intensity, grouping, spacing, blend mode, mirror X/Y, segment start/stop — all visible by default. This is a control panel for tinkerers, not a product for consumers.

2. **No visual hierarchy** — The color picker, effect list, segment editor, and preset list all receive equal visual weight. There's no hero element, no focal point, no "what am I looking at right now" moment.

3. **Information overload on launch** — First-time users see: a brightness slider, a color wheel with 5 additional sliders, 9 quick-color buttons, 3 color slots, a hex input, and a scrollable palette list. Before they've done anything.

4. **Settings leaking into main UI** — Segment management (start LED, stop LED, grouping, spacing, blend mode) is a core tab alongside Color and Effects. For a consumer product, segment editing is an advanced feature that belongs in a bottom sheet or settings page, not a primary tab.

5. **Flat navigation** — 4 main tabs + 8 top-bar icon buttons + 11 settings pages. No progressive disclosure. The user can access ~23 distinct surfaces from two taps.

6. **No live preview integration** — The liveview (actual LED visualization) is a separate page you must navigate to. The main UI has no visual feedback showing what your LEDs actually look like right now.

7. **Effect list is overwhelming** — ~180 effects in a flat scrollable list. No categories, no visual previews, no curated favorites. Finding the right effect requires scrolling and guessing by name.

8. **Settings pages feel like a different app** — Different CSS (`style.css` vs `index.css`), different loading pattern (server-rendered forms vs client-side SPA), different navigation (back button vs bottom tabs). The visual and interaction language is completely disconnected.

9. **No brand presence** — The UI is functional but generic. There's nothing visually distinctive that says "this is a specific product." Dark theme with blue accents is default ESP/Arduino dashboard territory.

10. **Mobile experience is a compromise** — The swipe-carousel for tabs works but feels like a mobile web hack. Touch targets are adequate but not generous. The color picker at 260px dominates the viewport with little room for context.

### Technical UX Problems

11. **No error recovery paths** — Network disconnection shows a toast, then nothing. No reconnection indicator, no offline state, no graceful degradation.

12. **Accessibility gaps** — Icon-only buttons with no labels or ARIA attributes. Custom sliders lack proper role/value announcements. Color picker has no non-visual alternative.

13. **XSS exposure** — User-created preset and segment names are inserted into DOM via template literal concatenation without sanitization.

14. **Performance on slider drag** — Every slider `oninput` fires an API call with no throttling or debouncing. On slow networks or busy devices, this creates a command queue that lags behind the user's finger.

---

## 5. Areas That Must Remain Operationally Intact

These are **non-negotiable backend contracts** the frontend redesign cannot break:

| Area | Why |
|------|-----|
| **WebSocket connection** (`ws://host/ws`) | Primary real-time communication. Binary frames for liveview, JSON for state. Must maintain same message format. |
| **JSON state API** (`/json/si` GET/POST) | All control commands flow through this. State object structure is defined by firmware. |
| **Device info** (`/json/info`) | Reports capabilities (RGB, White, CCT, 2D, sound reactive). Frontend must adapt UI based on these flags. |
| **Effect/palette lists** (`/json/effects`, `/json/palettes`, `/json/fxdata`) | Effect IDs are firmware-defined. Frontend sends numeric IDs, not names. |
| **Preset system** (`/presets.json`, psave/ps commands) | Presets are saved on device flash. The save/load protocol is fixed. |
| **Settings form POSTs** (`/settings`) | Firmware expects specific form field names. Settings pages must POST the exact same fields. |
| **OTA update** (`/update`) | Firmware update mechanism. Must preserve file upload flow. |
| **Segment model** | Segments have start, stop, grouping, spacing, offset, color slots (3 colors), effect, palette, speed, intensity. This structure is firmware-level. |
| **Color model** | 3 color slots × RGBW channels. White channel presence depends on hardware (`hasWhite`, `hasCCT` flags from `/json/info`). |

---

## 6. Areas Safe to Simplify, Hide, Merge, or Remove

### Safe to Remove (from production build)

| Item | Rationale | Size Saved |
|------|-----------|------------|
| `pixart/` sub-app | Niche pixel art tool, not core to LED control | 59 KB |
| `pixelforge/` sub-app | GIF animation editor, specialized use case | 70 KB |
| `pxmagic/` sub-app | Undocumented experimental tool | 53 KB |
| `icons-ui/demo.html` + demo files | Development reference only | 21 KB |
| `icons-ui/Read Me.txt` | Development artifact | 0.7 KB |
| `edit.htm` | Config file editor — dev/power-user tool, not consumer feature | 17.5 KB |
| `dmxmap.htm` | DMX mapping — niche pro feature | 1.5 KB |
| Version telemetry to `usage.wled.me` | Privacy concern, not needed in branded product | — |

**Total removable: ~223 KB** (35% of frontend)

### Safe to Hide (move behind advanced/power-user toggle)

| Item | Current Location | Where to Hide |
|------|-----------------|---------------|
| Segment editor (start/stop/grouping/spacing/blend) | Main tab #3 | Bottom sheet from Color page |
| Nightlight timer | Top bar icon | Settings → Automation |
| Sync toggle details | Top bar icon | Devices page |
| Nodes discovery | Top bar modal | Devices page |
| 2D matrix configuration | Settings page | Settings → LED Hardware (only if matrix detected) |
| DMX settings | Settings page | Settings → Advanced (conditional) |
| Usermod settings | Settings page | Settings → Extensions |
| Per-effect custom parameters (3rd/4th sliders) | Effects tab, always visible | Bottom sheet, expandable |
| Hex color input | Colors tab, always visible | Bottom sheet or long-press on color preview |

### Safe to Merge

| Items to Merge | Into |
|----------------|------|
| `liveview.htm` + `liveviewws2D.htm` | Hero Preview Panel (integrated into every page) |
| Settings hub (11 separate pages) | Single Settings page with grouped sections |
| `style.css` (settings) + `index.css` (main) | Unified design token system |
| `common.js` + shared parts of `index.js` | Shared `api.js` module |
| Palette search + effect search | Unified search pattern primitive |

### Safe to Redesign

| Item | Current State | Target State |
|------|--------------|--------------|
| Color picker (iro.js wheel + 5 sliders) | Complex, overloaded | Focused HSV wheel + contextual sliders |
| Effect list (~180 flat items) | Unorganized scroll | Categorized, searchable, with visual previews |
| Preset management | Inline form in tab | Card grid with visual swatches |
| Top navigation bar (8 icon buttons) | Dense, cryptic icons | Clean sticky action bar + contextual actions |
| Bottom navigation (4 tabs) | Raw buttons + swipe carousel | Pill-style tab bar with smooth transitions |
| Settings forms (table layouts) | Legacy form tables | Grouped list with card-style sections |

---

## 7. Technical Constraints That Affect Redesign

### Hardware Memory Budget

| Constraint | Value | Impact |
|-----------|-------|--------|
| ESP8266 flash for web UI | ~1 MB | Entire frontend (HTML + CSS + JS + icons) must fit gzipped |
| ESP32 flash for web UI | ~1-4 MB | More headroom, but shared with firmware |
| Typical gzip ratio | 50-70% reduction | 200 KB source → ~70-100 KB gzipped |
| Current total (with sub-apps) | 631 KB source | ~200 KB gzipped (estimated) |
| Target (without sub-apps) | ~350 KB source | ~120 KB gzipped |
| **Goal** | **< 170 KB gzipped** | Room for a richer UI within same flash budget |

### Build Pipeline Constraints

- `tools/cdata.js` processes files from `wled00/data/` into `wled00/html_*.h`
- CSS files linked in HTML are **inlined** during build (no separate requests at runtime)
- JS files are minified but **not transpiled** — no ES modules, no import/export, no JSX
- Each output header is one gzipped blob served by the ESP HTTP server
- **No lazy loading** at the HTTP level — each "page" is a complete document served from a single header
- File names map to specific header names in `cdata.js` — adding new files requires updating the build config

### Browser Compatibility

- Must work on mobile Chrome, Safari, Firefox (primary interaction is phone → ESP)
- No polyfill budget — stick to well-supported APIs (CSS Grid, Flexbox, fetch, WebSocket)
- Touch-first — all controls must work with finger input
- No external CDN dependencies — everything self-contained on device flash

### Settings Page Coupling

The settings pages have the **tightest backend coupling** in the entire frontend:
- Server-side JS (`/settings/s.js?p=N`) populates form fields with current values
- Form field `name` attributes must match exactly what the firmware C++ code parses
- Submission is a raw form POST, not JSON — firmware parses URL-encoded form data
- Some fields have firmware-side validation constraints (pin numbers, LED counts)
- **Strategy**: For Phase 7 (Settings), the safest approach is to wrap existing form logic in new card-style containers rather than rebuilding form handling from scratch. The field names and POST mechanics stay identical.

---

## 8. Recommended Migration Strategy

### Approach: Parallel Shell, Incremental Page Replacement

Do NOT try to modify `index.htm`/`index.js` in place. The monolith is too fragile and interconnected. Instead:

1. **Build a new app shell** (`wled00/data/app/shell.htm`) alongside the existing UI
2. **Create a shared API layer** (`wled00/data/skin/api.js`) that wraps the existing WebSocket and JSON API calls
3. **Build design tokens first** (`wled00/data/skin/tokens.css`) — this is zero-risk, purely additive
4. **Convert one page at a time** — each new page uses the shared API layer and design tokens
5. **Keep `index.htm` as fallback** — accessible at `/index.htm` for users who need classic UI
6. **Update `cdata.js`** to include the new `skin/` and `app/` directories in the build pipeline
7. **Switch default route** to new shell only when all 7 pages are functional

### Phase Sequence

| Phase | Deliverable | Risk | Dependencies |
|-------|------------|------|--------------|
| **0. Foundation** | `skin/tokens.css`, `skin/base.css`, `skin/primitives.css`, `skin/primitives.js`, `skin/api.js` | None | None |
| **1. Shell + Home** | App shell with bottom nav + Home page (brightness dial, power, status) | Low | Phase 0, WebSocket connection |
| **2. Effects** | Effect browsing, search, selection, parameter control | Low | Phase 1, `/json/effects`, `/json/fxdata` |
| **3. Color** | Color picker, palette selector, segment editor (bottom sheet) | Medium | Phase 1, iro.js decision (replace or wrap) |
| **4. Presets** | Preset cards, save/load, playlist editor | Low | Phase 1, `/presets.json` |
| **5. Audio** | Audio-reactive config (conditional on hardware capability) | Low | Phase 1, sound reactive firmware flags |
| **6. Devices** | Device info, network discovery, sync controls | Low | Phase 1, `/json/nodes`, `/json/info` |
| **7. Settings** | Grouped settings with preserved form POST mechanics | High | All phases, exact field-name mapping |
| **8. Polish** | Motion, accessibility, performance, flash size optimization, cutover | Medium | All phases complete |

### First Implementation Step

**Start with Phase 0** — create these 5 files (estimated ~15 KB total before compression):

| File | Purpose | What to Build |
|------|---------|---------------|
| `wled00/data/skin/tokens.css` | Design tokens | All CSS custom properties from design-system.md |
| `wled00/data/skin/base.css` | CSS reset + typography | Box-sizing reset, system font stack, type scale, body defaults |
| `wled00/data/skin/primitives.css` | Component styles | Card, slider, toggle, bottom sheet, action bar, status dot (CSS only) |
| `wled00/data/skin/primitives.js` | Component behavior | Bottom sheet drag-to-dismiss, dial touch handling, slider value display |
| `wled00/data/skin/api.js` | Backend wrapper | WebSocket connect/reconnect, state GET/POST, effect/palette list fetch, event emitter for state changes |

Then **update `tools/cdata.js`** to include `skin/` files in the build pipeline.

---

## 9. Keep / Merge / Hide / Redesign / Remove — Complete Surface Table

| Surface | File(s) | Classification | Target in New App | Notes |
|---------|---------|---------------|-------------------|-------|
| Master brightness slider | `index.htm` | **REDESIGN** | Home → Dial/Ring control | Upgrade from range input to premium dial |
| Power toggle | `index.htm` (top bar) | **REDESIGN** | Action Bar → always visible | Icon button → prominent toggle with glow state |
| Color picker (iro.js wheel) | `index.htm` + `iro.js` | **REDESIGN** | Color page → hero interaction | Evaluate: keep iro.js (27 KB) or build minimal HSV picker |
| H/S/V sliders | `index.htm` | **KEEP** | Color page → precision sliders | Restyle with design tokens |
| Kelvin/CCT slider | `index.htm` | **HIDE** | Color page → bottom sheet (conditional on CCT hardware) | Only show when `hasCCT` flag is true |
| White channel slider | `index.htm` | **HIDE** | Color page → visible only if `hasWhite` | Conditional rendering |
| 9 quick-color buttons | `index.htm` | **REDESIGN** | Color page → "Recent Colors" row | Reduce to 6, show actual recent colors not hardcoded |
| 3 color slot selectors | `index.htm` | **HIDE** | Color page → bottom sheet "Advanced Color" | Multi-slot is power-user feature |
| Hex color input | `index.htm` | **HIDE** | Color page → bottom sheet or long-press | Not primary interaction |
| Palette list with previews | `index.htm` | **REDESIGN** | Color page → Palette tab (pill toggle) | Visual swatch grid instead of text list |
| Effect list (~180 items) | `index.htm` + `index.js` | **REDESIGN** | Effects page → categorized cards | Add categories, favorites, mini-previews |
| Effect search | `index.htm` | **KEEP** | Effects page → search bar | Restyle |
| Effect filter buttons (2D, audio) | `index.htm` | **MERGE** | Effects page → pill toggle (All / Favorites / Categories) | Consolidate 4 filters into tab system |
| Speed/Intensity sliders | `index.htm` | **KEEP** | Effects page → bottom sheet on effect select | Restyle as precision sliders |
| Custom effect parameters | `index.htm` + `index.js` | **HIDE** | Effects page → bottom sheet "Advanced" section | Dynamic count per effect, not always visible |
| Segment list | `index.htm` | **HIDE** | Color page → Segments tab (pill toggle) → bottom sheet per segment | Remove from main nav tabs |
| Segment creation form | `index.htm` | **HIDE** | Color page → "Add Segment" bottom sheet | Power-user feature |
| Segment controls (group/space/blend/mirror) | `index.htm` | **HIDE** | Segment editor bottom sheet only | Too specialized for primary surface |
| Preset list | `index.htm` | **REDESIGN** | Presets page → card grid with visual swatches | Major upgrade from text list |
| Preset creation form | `index.htm` | **REDESIGN** | Presets page → "Save Current" bottom sheet | Cleaner flow |
| Playlist editor | `index.htm` | **HIDE** | Presets page → Playlists tab (pill toggle) → bottom sheet | Advanced feature |
| Top bar — Timer button | `index.htm` | **HIDE** | Settings → Automation | Not primary action |
| Top bar — Sync button | `index.htm` | **MERGE** | Devices page → sync config section | Move to contextual location |
| Top bar — Peek/preview button | `index.htm` | **MERGE** | Hero Preview Panel (always visible) | No longer needs a toggle |
| Top bar — Info button | `index.htm` | **MERGE** | Settings → About / Devices → This Device | Device info not a primary action |
| Top bar — Nodes button | `index.htm` | **MERGE** | Devices page | Already where users expect it |
| Top bar — Config button | `index.htm` | **KEEP** | Action Bar → Settings icon | Direct link to Settings page |
| Top bar — PC Mode toggle | `index.htm` | **REMOVE** | N/A | Responsive design handles this automatically |
| Bottom tabs (4-tab carousel) | `index.htm` + `index.css` | **REDESIGN** | Sticky Action Bar (7 sections) | New nav architecture |
| Info modal | `index.htm` | **MERGE** | Devices page → This Device card | No separate modal |
| Nodes modal | `index.htm` | **MERGE** | Devices page → device list | No separate modal |
| 2D liveview modal | `index.htm` | **MERGE** | Hero Preview Panel (auto-detects 1D vs 2D) | Integrated preview |
| Live override modal | `index.htm` | **HIDE** | Settings → Advanced | Niche feature |
| Settings hub (11 buttons) | `settings.htm` | **REDESIGN** | Settings page → grouped list | Single scrollable page |
| WiFi settings | `settings_wifi.htm` | **REDESIGN** | Settings → Network section | Card-style, same form fields |
| LED hardware settings | `settings_leds.htm` | **REDESIGN** | Settings → LED Hardware section | Most complex — careful field mapping |
| Pin settings | `settings_pin.htm` | **HIDE** | Settings → Advanced → Hardware Pins | Power-user only |
| Pin info reference | `settings_pininfo.htm` | **HIDE** | Settings → Advanced → Pin Reference | Developer reference |
| 2D matrix settings | `settings_2D.htm` | **HIDE** | Settings → LED Hardware (conditional on matrix) | Only if 2D hardware detected |
| UI settings | `settings_ui.htm` | **REDESIGN** | Settings → Appearance section | Simplified — theme toggle, defaults |
| Sync settings | `settings_sync.htm` | **MERGE** | Devices page → Sync section | Contextual placement |
| Time settings | `settings_time.htm` | **REDESIGN** | Settings → Time & Automation | Card-style |
| Security settings | `settings_sec.htm` | **REDESIGN** | Settings → Security section | Card-style |
| Usermod settings | `settings_um.htm` | **HIDE** | Settings → Extensions | Dynamic, power-user |
| DMX settings | `settings_dmx.htm` | **HIDE** | Settings → Advanced (conditional on DMX compile flag) | Niche pro feature |
| Welcome page | `welcome.htm` | **REDESIGN** | First-run experience with brand identity | Premium onboarding |
| OTA update page | `update.htm` | **REDESIGN** | Settings → About → Update Firmware | Card-style with progress |
| Config file editor | `edit.htm` | **REMOVE** | N/A (or `/edit` URL for power users) | Dev tool, not consumer feature |
| 1D liveview | `liveview.htm` | **MERGE** | Hero Preview Panel | Integrated |
| 2D liveview | `liveviewws2D.htm` | **MERGE** | Hero Preview Panel | Integrated |
| Custom palette editor | `cpal/cpal.htm` | **REDESIGN** | Color page → Custom Palette bottom sheet | Reduce from 818 lines to focused editor |
| DMX channel map | `dmxmap.htm` | **REMOVE** | N/A | Niche, conditional feature |
| Message template | `msg.htm` | **KEEP** | Toast/alert system | Restyle |
| 404 page | `404.htm` | **REDESIGN** | Brand-styled error page | Quick restyle |
| Usermod stub | `usermod.htm` | **KEEP** | As-is | 4 lines, no change needed |
| Pixart sub-app | `pixart/` | **REMOVE** | N/A | Optional add-on, not core product |
| PixelForge sub-app | `pixelforge/` | **REMOVE** | N/A | Optional add-on, not core product |
| PxMagic sub-app | `pxmagic/` | **REMOVE** | N/A | Undocumented experimental tool |
| Icon font system | `icons-ui/` | **REDESIGN** | Inline SVG icons (no font file) | Smaller, sharper, individually loadable |
| iro.js library | `iro.js` | **REDESIGN** | Evaluate: custom minimal HSV picker vs. keep iro.js | 27.6 KB — significant for flash budget |
| RangeTouch library | `rangetouch.js` | **KEEP** | Wrap or replace with precision slider primitive | 4.4 KB — good touch slider enhancement |
| `common.js` utilities | `common.js` | **MERGE** | `skin/api.js` — unified utility layer | Good foundation to build on |
| `style.css` (settings) | `style.css` | **MERGE** | Unified `skin/tokens.css` + `skin/primitives.css` | Eliminate dual style systems |
| `index.css` (main UI) | `index.css` | **REDESIGN** | Unified `skin/tokens.css` + `skin/primitives.css` | Replace with design token system |

### Classification Summary

| Classification | Count | Action |
|---------------|-------|--------|
| **KEEP** | 8 | Preserve logic, restyle with tokens |
| **MERGE** | 13 | Combine related surfaces into single locations |
| **HIDE** | 15 | Move behind progressive disclosure (bottom sheets, advanced sections, conditional rendering) |
| **REDESIGN** | 18 | Rebuild with Precision Glow primitives while preserving backend contracts |
| **REMOVE** | 7 | Drop from production build (saves ~223 KB) |

---

## 10. Next Step

Read the companion references to begin implementation:
- **design-system.md** — Token definitions, motion system, interaction states
- **component-library.md** — 9 primitive component specifications with HTML/CSS/behavior
- **information-architecture.md** — 7-page structure with content hierarchy per page
- **conversion-roadmap.md** — 9-phase plan with validation criteria and size budget

**Phase 0 (Foundation)** is the immediate next step: create `wled00/data/skin/` with design tokens, base styles, component primitives, and the API wrapper — all additive, zero disruption to existing WLED functionality.

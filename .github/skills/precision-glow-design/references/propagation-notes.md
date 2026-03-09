# Propagation Notes — Home Pattern → Remaining Pages

How the patterns established by the Home screen implementation should be applied when building Effects, Color, Audio, Presets, Devices, and Settings pages.

---

## 1. Architecture Overview

```
wled00/data/
  app/
    shell.htm          ← Single SPA shell (all pages live here)
  skin/
    tokens.css         ← Design tokens (CSS custom properties)
    base.css           ← Reset, typography, utilities
    primitives.css     ← Shared component styles (BEM)
    api.js             ← PG.* API wrapper (state, WebSocket, data)
    primitives.js      ← Component logic (router, dial, bottom sheet, canvas)

tools/
  cdata.js             ← Build script (inlines CSS/JS → gzipped C array)

wled00/
  html_shell.h         ← Generated PROGMEM data (DO NOT EDIT)
  wled_server.cpp      ← Route: GET /shell → PAGE_shell
```

**Single entry point.** All 7 pages (Home, Effects, Color, Presets, Audio, Devices, Settings) live inside `shell.htm` as `<section class="page" id="page-{name}">` containers. The hash router in `primitives.js` toggles `page--active` class and fires `pg:navigate` custom events.

---

## 2. Adding a New Page

### Step-by-step:

1. **Replace the placeholder** in `shell.htm`. Each future page currently has:
   ```html
   <section class="page" id="page-effects">
     <div class="home-content" style="...">
       <p>Effects page — coming soon</p>
     </div>
   </section>
   ```
   Replace the inner content with the page's production markup.

2. **Add page-specific CSS** to `primitives.css` under a section comment:
   ```css
   /* ===== Effects Page ===== */
   .effects-search { ... }
   .effects-grid { ... }
   ```
   Only add classes that are unique to that page. Reuse existing primitives (`.control-card`, `.precision-slider`, `.pill-toggle`, etc.) whenever possible.

3. **Add page-specific JS** in two possible locations:
   - **Shared logic** (used by 2+ pages) → Add to `primitives.js` under a new IIFE section
   - **Page-only logic** → Add to the inline `<script>` block in `shell.htm`

4. **Listen for page activation** via the `pg:navigate` custom event:
   ```js
   document.addEventListener("pg:navigate", function(e) {
     if (e.detail === "effects") {
       // Initialize or refresh page content
     }
   });
   ```

5. **No build system changes needed.** The router, CSS, and JS are all within the existing `shell.htm` + `skin/` files that are already processed by `cdata.js`.

---

## 3. Shared Shell Components (Already Built)

These wrap every page and must not be duplicated:

| Component | Location | Purpose |
|-----------|----------|---------|
| `app-header` | Top of `shell.htm` | Power toggle, device name, brightness slider |
| `action-bar` | Bottom of `shell.htm` | 5-button navigation (Home, Effects, Color, Presets, More) |
| `conn-indicator` | Top bar in `shell.htm` | Red bar when WebSocket disconnects |
| `bottom-sheet` (More) | `#sheet-more` | Audio, Devices, Settings, Classic UI links |
| `bottom-sheet` (Night Light) | `#sheet-nightlight` | Duration + target brightness sliders |

Every page inherits these automatically — they are outside the `<section class="page">` containers.

---

## 4. Component Reuse Patterns

### Already available in `primitives.css` / `primitives.js`:

| Primitive | CSS Class | JS API | Used On |
|-----------|-----------|--------|---------|
| Card | `.control-card` (with `--compact`, `--interactive`, `--highlighted`) | — | Home, Effects, Presets, Audio |
| Slider | `.precision-slider` | — | Home (night light), Color, Effects (params), Audio (gain) |
| Dial | `.dial-control` | `PG.initDial(el, opts)` | Home (brightness), Color (hue wheel variant) |
| Toggle | `.pill-toggle` | — | Effects (filters), Color (RGB/HSV/Kelvin), Settings |
| Bottom Sheet | `.bottom-sheet` | `PG.openSheet(el)` / `PG.closeSheet(el)` | Home (more, night light), Effects (details), Settings |
| Status Dot | `.status-dot` (with `--online`, `--warning`, `--error`) | — | Home, Devices |
| Hero Preview | `.hero-preview` | `PG.initHeroCanvas(canvas)` | Home, optionally Effects/Color (shared canvas) |
| Signal Bars | `.home-device__signal` | `PG.renderSignalBars(container, rssi)` | Home, Devices |

### When to create a new primitive vs. inline styles:

- **New primitive**: If the pattern repeats on 2+ pages or has interactive behavior
- **Modifier class**: If an existing primitive needs a slight variation for one page (e.g., `.control-card--effects-item`)
- **Inline in page section**: If it's a one-off layout composition specific to that page

---

## 5. API Usage Patterns

### State & Info Flow

```
PG.init()
  → detectLoc() (file:// / localhost → prompt for IP)
  → loadLists() (fetch /json/eff, /json/pal, /presets.json)
  → makeWS()    (connect WebSocket)

WebSocket message → PG.parseState() / PG.parseInfo()
  → callbacks fire: PG.onState(fn), PG.onInfo(fn)
  → Every page updating its own elements
```

**Key rule**: Each page registers its own `PG.onState()` and `PG.onInfo()` callbacks. The callbacks fire for ALL pages, but only the active page's elements are visible. DOM updates to hidden pages are cheap (no layout/paint).

### Sending Commands

```js
// All state changes go through requestJson
PG.requestJson({ v: true, bri: 200 });              // brightness
PG.requestJson({ v: true, seg: [{fx: 42}] });        // change effect
PG.requestJson({ v: true, seg: [{col: [[r,g,b]]}] });// change color
PG.requestJson({ v: true, ps: 5 });                  // activate preset
PG.requestJson({ v: true, on: false });               // power off
```

The `{v: true}` flag ensures the response includes the full state for confirmation.

### Data Accessors

```js
PG.effects()     // [{id: 0, name: "Solid"}, {id: 1, name: "Blink"}, ...]
PG.palettes()    // [{id: 0, name: "Default"}, ...]
PG.presets()     // {1: {n: "My Preset", ql: "1", seg: [...]}, ...}
PG.state         // {on, bri, transition, seg, ps, pl, nl}
PG.info          // {name, ver, leds, wifi, arch, ip, mac, ...}
```

### Capability Checks

```js
PG.hasAudio()    // AudioReactive usermod present
PG.hasRGB()      // LED supports RGB
PG.hasWhite()    // LED has white channel
PG.hasCCT()      // LED has CCT (correlated color temp)
PG.has2D()       // 2D matrix configured
```

Use these to conditionally show/hide page sections. Already demonstrated on Home (audio card visibility).

---

## 6. Page-by-Page Propagation Guide

### Effects Page (`#page-effects`)

- **Primary data**: `PG.effects()` array, `PG.state.seg[0].fx` active effect
- **Key components**: Search/filter bar (new), scrollable effect list (new), effect detail bottom sheet (existing primitive)
- **Reusable**: `.control-card--interactive` for each effect item, `.pill-toggle` for category filters, `.bottom-sheet` for effect parameter editing
- **New CSS needed**: `.effects-search`, `.effects-list`, `.effects-item` (or use `.control-card` modifier)
- **State callback**: Update active/highlighted state when `seg[0].fx` changes

### Color Page (`#page-color`)

- **Primary data**: `PG.state.seg[0].col` (primary/secondary/tertiary colors), `PG.state.seg[0].pal` palette
- **Key components**: Color wheel/picker (new), RGB/HSV/Kelvin sliders (new using `.precision-slider`), palette selector
- **Reusable**: `.precision-slider` for R/G/B/H/S/V sliders, `.pill-toggle` for picker mode switching, `.control-card` for palette items
- **New CSS needed**: `.color-wheel`, `.color-sliders`, `.palette-grid`
- **Capability-driven**: Show white slider if `PG.hasWhite()`, CCT slider if `PG.hasCCT()`

### Presets Page (`#page-presets`)

- **Primary data**: `PG.presets()` object, `PG.state.ps` active preset
- **Key components**: Preset grid (card layout), create/edit bottom sheet (new)
- **Reusable**: `.preset-card` from Home (promote to shared), `.bottom-sheet` for create/edit, `.control-card` for preset items
- **State callback**: Highlight active preset when `state.ps` changes

### Audio Page (`#page-audio`)

- **Primary data**: AudioReactive usermod state via `PG.info.u.AudioReactive`
- **Conditional**: Entire page hidden when `!PG.hasAudio()`
- **Key components**: Gain/squelch sliders (`.precision-slider`), frequency display
- **Reusable**: `.precision-slider`, `.control-card`, `.pill-toggle` (input source)

### Devices Page (`#page-devices`)

- **Primary data**: WLED sync/discovery, `PG.info` for current device
- **Key components**: Current device detail card, discovered device list
- **Reusable**: `.control-card`, `.status-dot`, signal bars (`PG.renderSignalBars`)

### Settings Page (`#page-settings`)

- **Primary data**: Settings fetched from `/settings/s.htm?p=x` endpoints
- **Key components**: Section cards linking to sub-settings, form controls
- **Reusable**: `.control-card`, `.precision-slider`, `.pill-toggle`
- **Pattern**: May use bottom sheets or inline expansion rather than navigating to legacy settings HTML pages

---

## 7. CSS Architecture Rules

1. **All visual values from tokens.** Never hardcode `#F5C842` — use `var(--accent-primary)`. Never hardcode `12px` — use `var(--space-3)`.

2. **BEM naming.** Block: `.effect-list`, Element: `.effect-list__item`, Modifier: `.effect-list__item--active`.

3. **Mobile-first.** Base styles target 360px. Use `@media (min-width: 600px)` for tablet adjustments only where needed.

4. **85-90% neutral.** Saturated color only in live preview, active states, and control feedback elements. The rest uses `--surface-*` and `--text-*` token families.

5. **Motion tokens.** All transitions use `var(--motion-duration-*)` and `var(--motion-ease-*)`. No custom easing values.

6. **No `!important`.** Specificity is managed through modifier classes.

---

## 8. JavaScript Architecture Rules

1. **PG namespace.** All shared code lives on the `PG` global object. No other globals.

2. **IIFE pattern.** Each logical module wrapped in `(function(){ ... })();` to avoid polluting scope.

3. **No ES modules.** WLED's build system doesn't support them. Use script concatenation order (api.js before primitives.js before inline script).

4. **DOM caching.** Query elements once at init, store in local variables. Never re-query in callbacks.

5. **Debounced commands.** Slider/dial inputs debounce API calls (100ms) to avoid flooding the WebSocket.

6. **Event delegation.** For dynamic lists (presets, effects), attach one listener to the parent container and use `e.target.closest(".class")` to find the clicked item. See preset scroll handler in shell.htm for the pattern.

7. **HTML escaping.** Always escape user-supplied text (preset names, device names) using the `escHtml()` pattern (create temp div, set textContent, read innerHTML).

---

## 9. Build & Deploy Checklist

When adding a new page:

- [ ] Replace placeholder `<section>` in `shell.htm`
- [ ] Add page-specific CSS to `primitives.css` (or a new CSS file if large)
- [ ] Add page-specific JS (inline in `shell.htm` or new JS file in `skin/`)
- [ ] If adding new CSS/JS files: update `<link>`/`<script>` tags in `shell.htm` (web-resource-inliner handles resolution)
- [ ] Run `npm run build` — verify gzipped size stays under budget (170KB total)
- [ ] Run `npm test` — all 16+ tests must pass
- [ ] Run `pio run -e esp32dev` — firmware must compile (flash < 1,572,864 bytes)
- [ ] Test in browser: `cd wled00/data/app && python -m http.server 8080` → `http://localhost:8080/shell.htm`

---

## 10. Flash Budget Tracking

| Component | Gzipped Size | Notes |
|-----------|-------------|-------|
| shell.htm (Home + skeleton) | 10,462 bytes | CSS/JS inlined by build |
| Original index.htm | ~47,000 bytes | Remains available at `/` |
| **Budget remaining** | ~112,000 bytes | For 6 remaining pages |
| Target per page | ~15-19 KB | With shared CSS/JS already included |

The shared foundation (tokens.css, base.css, primitives.css, api.js, primitives.js) is already inlined into `shell.htm`. Adding page content adds only the additional HTML markup and page-specific JS, so subsequent pages should be significantly cheaper than the initial shell cost.

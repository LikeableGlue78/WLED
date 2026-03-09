# Precision Glow — Conversion Roadmap

## Prerequisites

Before starting any conversion work:

1. **Fork and clone WLED** from `https://github.com/Aircoookie/WLED`
2. **Build and flash** the unmodified fork to confirm a working baseline
3. **Run the WLED web UI** and document every page, control, and interaction
4. **Map the API surface** — all JSON endpoints, WebSocket messages, and state variables the frontend consumes

---

## WLED Frontend File Map (Expected)

The WLED frontend lives in `wled00/data/`:

```
wled00/data/
├── index.htm          # Main SPA shell — all UI loaded here
├── simple.htm         # Simplified mobile UI
├── edit.htm           # File editor
├── cpal.htm           # Custom palette editor
├── liveview.htm       # Live LED visualization
├── liveviewws.htm     # WebSocket-based live view
├── liveviewws2D.htm   # 2D matrix live view
├── settings.htm       # Settings hub
├── settings_leds.htm  # LED hardware settings
├── settings_wifi.htm  # Wi-Fi settings
├── settings_ui.htm    # UI settings
├── settings_sync.htm  # Sync settings
├── settings_time.htm  # Time/NTP settings
├── settings_sec.htm   # Security settings
├── settings_um.htm    # Usermod settings
├── settings_2D.htm    # 2D matrix settings
├── update.htm         # OTA firmware update
├── welcome.htm        # First-run wizard
├── iro.js             # Color picker library
├── rangetouch.js      # Touch-friendly range inputs
└── style.css          # Global styles
```

### Key Backend Dependencies

| Frontend Action | Backend Interaction |
|----------------|---------------------|
| Power on/off | `POST /json/state` `{"on": true/false}` |
| Set brightness | `POST /json/state` `{"bri": 0-255}` |
| Change effect | `POST /json/state` `{"seg": [{"fx": id}]}` |
| Change color | `POST /json/state` `{"seg": [{"col": [[r,g,b]]}]}` |
| Change palette | `POST /json/state` `{"seg": [{"pal": id}]}` |
| Get full state | `GET /json/state` |
| Get info | `GET /json/info` |
| Get effects list | `GET /json/eff` |
| Get palettes list | `GET /json/pal` |
| Live data | WebSocket at `ws://<ip>/ws` |
| Save preset | `POST /json/state` with `psave` parameter |
| Load preset | `POST /json/state` `{"ps": id}` |
| Settings pages | `GET/POST /settings` with form data |

---

## Phase 0: Foundation (Do First)

**Goal**: Establish the design system without modifying existing UI.

### Tasks:
1. Create `wled00/data/skin/tokens.css` with all design tokens from [design-system.md](./design-system.md)
2. Create `wled00/data/skin/base.css` with CSS reset, typography, and base element styles
3. Create `wled00/data/skin/primitives.css` with component styles from [component-library.md](./component-library.md)
4. Create `wled00/data/skin/primitives.js` with shared component logic (bottom sheet, dial, slider)
5. Create `wled00/data/skin/api.js` — thin wrapper around WLED JSON API and WebSocket

### Validation:
- All tokens render correctly in a standalone test page
- API wrapper can connect, read state, and send commands
- No existing WLED functionality is broken

### Estimated files: 5 new, 0 modified

---

## Phase 1: App Shell + Home Page

**Goal**: Replace the main entry point with the new app shell and Home page.

### Tasks:
1. Create `wled00/data/app/shell.htm` — new SPA shell with:
   - HTML5 doctype, viewport meta
   - Token + base + primitives CSS imports
   - Sticky Action Bar (bottom nav)
   - Page container with router logic
2. Create `wled00/data/app/home.htm` — Home page with:
   - Hero Preview Panel (live LED state)
   - Master Brightness Dial
   - Quick actions (power, effect name, palette)
   - Favorite presets (horizontal scroll)
   - Device status summary
3. Wire Home page to WLED API via `api.js`
4. Modify `wled00/data/index.htm` to redirect or iframe the new shell (preserve original as fallback)

### Validation:
- Home page loads, shows real LED state
- Brightness dial controls actual brightness
- Power toggle works
- Bottom nav is visible and styled

### Estimated files: 2 new, 1 modified

---

## Phase 2: Effects Page

**Goal**: Browsable, searchable effect selection with live preview.

### Tasks:
1. Create `wled00/data/app/effects.htm`
2. Fetch effect list from `/json/eff`
3. Render as Effect Cards in vertical list
4. Implement search/filter
5. Implement pill toggle (All / Favorites / Categories)
6. On select: apply effect + open settings bottom sheet
7. Bottom sheet: speed slider, intensity slider, per-effect params

### Validation:
- All WLED effects appear and are selectable
- Selecting an effect changes the actual LED output
- Speed and intensity sliders work in real-time

### Estimated files: 1 new, 0 modified

---

## Phase 3: Color Page

**Goal**: Color picker, palette selector, and segment editor.

### Tasks:
1. Create `wled00/data/app/color.htm`
2. Implement color wheel (replace iro.js or wrap it)
3. RGB sliders + hex input
4. White channel slider (conditional on RGBW)
5. Palette grid with visual previews
6. Segment list + segment editor bottom sheet

### Validation:
- Color changes reflect on LEDs immediately
- Palette selection works
- Segment creation/editing matches WLED capabilities

### Estimated files: 1 new, 0 modified

---

## Phase 4: Presets Page

**Goal**: Visual preset management with playlists.

### Tasks:
1. Create `wled00/data/app/presets.htm`
2. Fetch presets from `/json/state` (presets object)
3. Render as Preset Cards with color swatches
4. Save current state as new preset
5. Playlist creation/editing (bottom sheet)
6. Long-press context menu for edit/delete

### Validation:
- Presets load, display, and apply correctly
- New presets can be saved
- Presets can be deleted

### Estimated files: 1 new, 0 modified

---

## Phase 5: Audio Page

**Goal**: Audio-reactive configuration and visualization.

### Tasks:
1. Create `wled00/data/app/audio.htm`
2. Audio source toggle
3. Gain/sensitivity slider
4. Compact frequency visualization
5. Audio-reactive effect filter
6. Advanced settings bottom sheet

### Validation:
- Audio mode activates correctly
- Gain changes reflect in reactivity
- Graceful fallback when audio hardware unavailable

### Estimated files: 1 new, 0 modified

---

## Phase 6: Devices Page

**Goal**: Multi-device management and sync.

### Tasks:
1. Create `wled00/data/app/devices.htm`
2. Show "this device" card with full info
3. Discover other devices (mDNS/scan)
4. Sync configuration controls
5. Pull-to-refresh for discovery

### Validation:
- Current device info displays correctly
- Other devices discoverable (if on network)
- Sync controls functional

### Estimated files: 1 new, 0 modified

---

## Phase 7: Settings Pages

**Goal**: Structured settings with grouped navigation.

### Tasks:
1. Create `wled00/data/app/settings.htm` — settings hub/list
2. Group all settings categories
3. Each group opens a detail view (bottom sheet or sub-page)
4. Map to existing WLED settings endpoints (form POSTs)
5. Add OTA update flow
6. Add factory reset with confirmation

### Validation:
- Every existing WLED setting is accessible
- Settings save correctly to the device
- OTA update works
- No settings are lost vs original UI

### Estimated files: 1 new, 0 modified

---

## Phase 8: Polish & Cutover

**Goal**: Final refinements and removal of legacy UI.

### Tasks:
1. Motion/transition pass — ensure all animations match spec
2. Accessibility audit — keyboard nav, screen reader, ARIA
3. Performance audit — minimize JS, lazy-load pages
4. Bundle optimization — inline critical CSS, compress assets
5. Test on actual ESP32/ESP8266 hardware (memory constraints!)
6. Update `index.htm` to serve the new app as default
7. Keep `simple.htm` as legacy fallback (accessible via `/simple`)
8. Remove or archive unused legacy assets

### Critical constraint:
WLED runs on ESP8266/ESP32 with very limited flash and RAM. All frontend assets are served from device flash. Total compressed size target: **< 200KB gzipped**.

### Validation:
- Full app fits within flash constraints
- All pages load and function on real hardware
- No regressions in WLED backend functionality
- Responsive on mobile, tablet, desktop

---

## Size Budget

| Asset | Budget (gzipped) |
|-------|-------------------|
| HTML (all pages) | < 30KB |
| CSS (all styles) | < 25KB |
| JS (all scripts) | < 100KB |
| Icons/assets | < 15KB |
| **Total** | **< 170KB** |

Use inline SVG for icons. No icon fonts. No external CDN dependencies. Everything must be self-contained on the ESP flash.

---

## Risk Register

| Risk | Mitigation |
|------|------------|
| Flash size exceeded | Aggressive minification, lazy-loading, HTML template compression |
| Color picker too heavy | Build minimal custom HSV picker instead of iro.js (12KB) |
| WebSocket instability | Reconnect logic with exponential backoff in api.js |
| Settings form compatibility | Map new UI to exact same form field names WLED expects |
| 2D matrix support | Defer 2D-specific features to Phase 9 |
| Browser compat on old phones | Stick to CSS Grid/Flexbox, avoid cutting-edge APIs |

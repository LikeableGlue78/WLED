# Precision Glow — Component Library

## Component Hierarchy

```
Design Tokens (CSS vars)
  └── Base Primitives (single-purpose elements)
       └── Composite Components (assembled from primitives)
            └── Page Layouts (assembled from composites)
```

Every component is built exclusively from design tokens. No hardcoded values.

---

## Base Primitives

### 1. Hero Preview Panel

**Purpose**: Full-width visual preview of the current LED state. The emotional centerpiece of each page.

**Structure**:
```html
<section class="hero-preview" role="status" aria-label="LED Preview">
  <div class="hero-preview__canvas">
    <!-- Rendered LED strip/matrix preview -->
  </div>
  <div class="hero-preview__info">
    <span class="hero-preview__label"><!-- e.g. "Rainbow Cycle" --></span>
    <span class="hero-preview__meta"><!-- e.g. "Speed 128 · Intensity 200" --></span>
  </div>
  <div class="hero-preview__glow" aria-hidden="true"></div>
</section>
```

**Visual spec**:
- Height: 180–240px on mobile, 280px on tablet+
- Background: `--surface-0` with `--gradient-glow` overlay
- Bottom edge bleeds soft glow from `--live-color`
- Content overlays are `--text-primary` with a subtle text-shadow
- The `__glow` div is an absolutely positioned radial gradient reflecting `--live-color`

**Behavior**:
- Updates in real-time via WebSocket color data
- On idle: subtle, barely perceptible glow oscillation
- On interaction: glow intensifies briefly, then settles

---

### 2. Control Card

**Purpose**: Modular container for a group of related controls. The primary layout unit.

**Structure**:
```html
<article class="control-card">
  <header class="control-card__header">
    <h3 class="control-card__title">Title</h3>
    <div class="control-card__actions"><!-- optional icon buttons --></div>
  </header>
  <div class="control-card__body">
    <!-- Controls go here -->
  </div>
</article>
```

**Visual spec**:
- Background: `--surface-1`
- Border: 1px `--border-subtle`
- Radius: `--radius-lg`
- Padding: `--space-5` horizontal, `--space-4` vertical
- Shadow: `--shadow-sm`
- When active/selected: top-edge glow via `--gradient-card-active`

**Variants**:
- `control-card--compact`: Reduced padding for dense layouts
- `control-card--interactive`: Entire card is tappable (adds hover/active states)
- `control-card--highlighted`: Active/selected card with accent border

---

### 3. Pill Toggle / Segmented Tab

**Purpose**: Binary or multi-option selector for views, modes, or filter states.

**Structure**:
```html
<div class="pill-toggle" role="tablist">
  <button class="pill-toggle__option pill-toggle__option--active" role="tab" aria-selected="true">
    Option A
  </button>
  <button class="pill-toggle__option" role="tab" aria-selected="false">
    Option B
  </button>
</div>
```

**Visual spec**:
- Container: `--surface-2`, `--radius-full`, padding `--space-1`
- Option (default): transparent, `--text-secondary`
- Option (active): `--surface-4` background, `--text-primary`, `--shadow-sm`
- Active indicator slides between options using `--ease-out`, `--duration-fast`
- Height: 36px on mobile, 40px on desktop

---

### 4. Precision Slider

**Purpose**: Continuous value control with visual feedback. Used for brightness, speed, intensity, color channels.

**Structure**:
```html
<div class="precision-slider">
  <label class="precision-slider__label">
    <span class="precision-slider__name">Brightness</span>
    <span class="precision-slider__value">75%</span>
  </label>
  <div class="precision-slider__track">
    <div class="precision-slider__fill" style="width: 75%"></div>
    <div class="precision-slider__thumb" role="slider" aria-valuenow="75" aria-valuemin="0" aria-valuemax="100"></div>
  </div>
</div>
```

**Visual spec**:
- Track: `--surface-3`, height 6px, `--radius-full`
- Fill: gradient from `--accent-primary` (or `--live-color` when reflecting LED state)
- Thumb: 20px circle, `--surface-1`, `--border-default`, `--shadow-md`
- Thumb active: scale(1.15), `--shadow-glow`
- Label and value: `--text-sm`, `--weight-medium`
- Value updates live during drag

**Behavior**:
- Touch: enlarge thumb, show value tooltip above
- Snap points: optional, with subtle haptic-feel detent (CSS step + transition)
- Debounce API calls: send value on release or after 100ms idle during drag

---

### 5. Dial / Ring Control

**Purpose**: Circular control for key parameters (master brightness, hue). Creates a premium, hardware-like feel.

**Structure**:
```html
<div class="dial-control">
  <svg class="dial-control__ring" viewBox="0 0 120 120">
    <circle class="dial-control__track" cx="60" cy="60" r="52" />
    <circle class="dial-control__fill" cx="60" cy="60" r="52"
            stroke-dasharray="327" stroke-dashoffset="82" />
  </svg>
  <div class="dial-control__center">
    <span class="dial-control__value">75%</span>
    <span class="dial-control__label">Brightness</span>
  </div>
</div>
```

**Visual spec**:
- Track: `--surface-3`, stroke-width 8px
- Fill: `--accent-primary` or `--live-color`, stroke-width 8px, round linecap
- Glow: filter drop-shadow matching fill color
- Center: `--text-2xl` value, `--text-xs` label
- Size: 120px default, scales to container

**Behavior**:
- Drag around ring to change value
- Fill animates with `--ease-out`, `--duration-normal`
- Touch start: ring thickens slightly (10px)

---

### 6. Bottom Sheet / Modal Editor

**Purpose**: Overlay for deep settings, color pickers, advanced configuration. Hides complexity until invoked.

**Structure**:
```html
<div class="bottom-sheet" role="dialog" aria-modal="true">
  <div class="bottom-sheet__backdrop"></div>
  <div class="bottom-sheet__panel">
    <div class="bottom-sheet__handle" aria-hidden="true"></div>
    <header class="bottom-sheet__header">
      <h2 class="bottom-sheet__title">Edit Effect</h2>
      <button class="bottom-sheet__close" aria-label="Close">×</button>
    </header>
    <div class="bottom-sheet__content">
      <!-- Deep controls -->
    </div>
  </div>
</div>
```

**Visual spec**:
- Backdrop: black at 50% opacity
- Panel: `--surface-1`, top `--radius-xl`, max-height 85vh
- Handle: 36px × 4px pill, `--surface-4`, centered
- Shadow: `--shadow-xl`
- Entry: slide up from bottom, `--ease-out`, `--duration-slow`
- Drag-to-dismiss: swipe down threshold 100px

---

### 7. Sticky Action Bar

**Purpose**: Persistent bottom bar for primary actions (power, save, apply, sync). Always accessible.

**Structure**:
```html
<nav class="action-bar" role="toolbar">
  <button class="action-bar__item action-bar__item--power" aria-label="Power">
    <span class="action-bar__icon">⏻</span>
  </button>
  <button class="action-bar__item action-bar__item--active" aria-label="Home">
    <span class="action-bar__icon">⌂</span>
    <span class="action-bar__label">Home</span>
  </button>
  <!-- ... more items -->
</nav>
```

**Visual spec**:
- Background: `--surface-1` with backdrop-filter blur(16px) and 80% opacity
- Border-top: 1px `--border-subtle`
- Height: 56px + safe area inset
- Active item: `--accent-primary` icon, `--text-accent` label
- Inactive: `--text-tertiary`
- Position: fixed bottom, full width, `--z-sticky`

---

### 8. Device Card

**Purpose**: Represents a single WLED device with connection status and key info.

**Structure**:
```html
<article class="device-card control-card control-card--interactive">
  <div class="device-card__status">
    <span class="status-dot status-dot--online"></span>
  </div>
  <div class="device-card__info">
    <h3 class="device-card__name">Living Room Strip</h3>
    <span class="device-card__meta">192.168.1.42 · 150 LEDs</span>
  </div>
  <div class="device-card__preview">
    <!-- Miniature LED preview -->
  </div>
</article>
```

**Visual spec**:
- Extends `control-card--interactive`
- Status dot: 8px circle, `--status-online` / `--status-offline`
- Preview: small color bar reflecting current device state

---

### 9. Status Indicator

**Purpose**: Small visual signal for connection, sync, or processing state.

**Variants**:
- `status-dot`: 8px filled circle
- `status-badge`: Dot + text label
- `status-pulse`: Animated ring for connecting/syncing

```css
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--status-offline);
}
.status-dot--online  { background: var(--status-online); }
.status-dot--warning { background: var(--status-warning); }
.status-dot--error   { background: var(--status-error); }
.status-dot--pulse {
  animation: status-pulse 1.5s var(--ease-in-out) infinite;
}
```

---

## Composition Patterns

### Card Grid

Cards stack vertically on mobile (single column), 2-column on tablet, 3-column on desktop.

```css
.card-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: var(--space-4);
  padding: var(--space-4);
}
@media (min-width: 768px) {
  .card-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (min-width: 1024px) {
  .card-grid { grid-template-columns: repeat(3, 1fr); }
}
```

### Page Layout

Every page follows this structure:

```
┌─────────────────────────────┐
│       Hero Preview          │  (contextual per page)
├─────────────────────────────┤
│  [Pill Toggle / Filter]     │  (optional)
├─────────────────────────────┤
│                             │
│      Card Grid / Content    │  (scrollable)
│                             │
├─────────────────────────────┤
│     Sticky Action Bar       │  (fixed)
└─────────────────────────────┘
```

### Naming Convention

BEM methodology:
- Block: `hero-preview`, `control-card`, `precision-slider`
- Element: `__header`, `__body`, `__thumb`
- Modifier: `--active`, `--compact`, `--highlighted`

All class names use lowercase kebab-case. No abbreviations.

# Precision Glow — Design System

## Color Tokens

### Surface Colors (Graphite System)

```css
:root {
  /* Base surfaces — dark graphite palette */
  --surface-bg:        #0D0D0F;     /* App background */
  --surface-0:         #131316;     /* Page/canvas */
  --surface-1:         #1A1A1F;     /* Card/panel base */
  --surface-2:         #222228;     /* Elevated card, modal */
  --surface-3:         #2A2A32;     /* Hover state, raised element */
  --surface-4:         #33333D;     /* Active/pressed surface */

  /* Border/separator */
  --border-subtle:     rgba(255, 255, 255, 0.06);
  --border-default:    rgba(255, 255, 255, 0.10);
  --border-strong:     rgba(255, 255, 255, 0.16);
  --border-accent:     var(--accent-primary);
}
```

### Text Colors

```css
:root {
  --text-primary:      rgba(255, 255, 255, 0.92);
  --text-secondary:    rgba(255, 255, 255, 0.56);
  --text-tertiary:     rgba(255, 255, 255, 0.32);
  --text-disabled:     rgba(255, 255, 255, 0.18);
  --text-on-accent:    #0D0D0F;
  --text-accent:       var(--accent-primary);
}
```

### Accent / Luminous Colors

These are the "glow" — used sparingly for active states, previews, and key moments.

```css
:root {
  /* Primary accent: warm amber-white glow */
  --accent-primary:    #F5C842;
  --accent-primary-dim: rgba(245, 200, 66, 0.16);
  --accent-primary-glow: rgba(245, 200, 66, 0.24);

  /* Secondary accent: cool blue for info/connectivity */
  --accent-secondary:  #4A9EF5;
  --accent-secondary-dim: rgba(74, 158, 245, 0.16);

  /* Status colors */
  --status-online:     #34D399;
  --status-offline:    rgba(255, 255, 255, 0.24);
  --status-warning:    #FBBF24;
  --status-error:      #F87171;

  /* Live color — dynamically set from current LED state */
  --live-color:        var(--accent-primary);   /* Updated via JS */
  --live-color-dim:    rgba(var(--live-color-rgb), 0.12);
  --live-color-glow:   rgba(var(--live-color-rgb), 0.30);
}
```

### Gradient Tokens

```css
:root {
  /* Luminous gradient for hero preview backgrounds */
  --gradient-glow:     radial-gradient(ellipse at 50% 80%, var(--live-color-glow) 0%, transparent 70%);
  --gradient-surface:  linear-gradient(180deg, var(--surface-1) 0%, var(--surface-0) 100%);

  /* Card highlight — subtle top-edge glow on active cards */
  --gradient-card-active: linear-gradient(180deg, var(--accent-primary-dim) 0%, transparent 40%);
}
```

## Spacing Scale

4px base unit. Use multiples consistently.

```css
:root {
  --space-0:   0px;
  --space-1:   4px;
  --space-2:   8px;
  --space-3:   12px;
  --space-4:   16px;
  --space-5:   20px;
  --space-6:   24px;
  --space-8:   32px;
  --space-10:  40px;
  --space-12:  48px;
  --space-16:  64px;
  --space-20:  80px;
}
```

## Typography

System font stack — no custom fonts to load. Weight and size create hierarchy.

```css
:root {
  --font-family:       -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  --font-mono:         'SF Mono', 'Cascadia Code', 'Fira Code', 'Consolas', monospace;

  /* Size scale */
  --text-xs:     11px;
  --text-sm:     13px;
  --text-base:   15px;
  --text-md:     17px;
  --text-lg:     20px;
  --text-xl:     24px;
  --text-2xl:    32px;
  --text-3xl:    40px;

  /* Weight scale */
  --weight-regular:  400;
  --weight-medium:   500;
  --weight-semibold: 600;
  --weight-bold:     700;

  /* Line height */
  --leading-tight:   1.2;
  --leading-normal:  1.5;
  --leading-relaxed: 1.7;

  /* Letter spacing */
  --tracking-tight:  -0.02em;
  --tracking-normal: 0;
  --tracking-wide:   0.04em;
  --tracking-caps:   0.08em;
}
```

### Type Compositions

| Role | Size | Weight | Tracking | Usage |
|------|------|--------|----------|-------|
| Display | `--text-3xl` | `--weight-bold` | `--tracking-tight` | Hero numbers, large preview values |
| Heading 1 | `--text-2xl` | `--weight-semibold` | `--tracking-tight` | Page titles |
| Heading 2 | `--text-xl` | `--weight-semibold` | `--tracking-normal` | Section titles |
| Heading 3 | `--text-lg` | `--weight-medium` | `--tracking-normal` | Card titles |
| Body | `--text-base` | `--weight-regular` | `--tracking-normal` | Default text |
| Label | `--text-sm` | `--weight-medium` | `--tracking-wide` | Control labels, metadata |
| Caption | `--text-xs` | `--weight-regular` | `--tracking-wide` | Hints, secondary info |
| Overline | `--text-xs` | `--weight-semibold` | `--tracking-caps` | Section overlines, categories |

## Elevation / Shadows

Subtle layered shadows — never harsh drop shadows.

```css
:root {
  --shadow-sm:    0 1px 2px rgba(0, 0, 0, 0.3), 0 0 1px rgba(0, 0, 0, 0.2);
  --shadow-md:    0 2px 8px rgba(0, 0, 0, 0.4), 0 0 1px rgba(0, 0, 0, 0.2);
  --shadow-lg:    0 8px 24px rgba(0, 0, 0, 0.5), 0 0 1px rgba(0, 0, 0, 0.2);
  --shadow-xl:    0 16px 48px rgba(0, 0, 0, 0.6), 0 0 1px rgba(0, 0, 0, 0.2);

  /* Glow shadow — for active/selected accent elements */
  --shadow-glow:  0 0 20px var(--accent-primary-glow), 0 0 4px var(--accent-primary-dim);
  --shadow-live:  0 0 24px var(--live-color-glow), 0 0 6px var(--live-color-dim);
}
```

## Corner Radius

```css
:root {
  --radius-sm:    6px;
  --radius-md:    10px;
  --radius-lg:    16px;
  --radius-xl:    24px;
  --radius-full:  9999px;  /* Pills, circles */
}
```

## Motion / Timing

All motion should feel **damped and physical** — like a precision instrument settling into place.

```css
:root {
  /* Timing functions */
  --ease-out:      cubic-bezier(0.16, 1, 0.3, 1);      /* Primary — sharp start, gentle settle */
  --ease-in-out:   cubic-bezier(0.45, 0, 0.15, 1);     /* For symmetric transitions */
  --ease-spring:   cubic-bezier(0.34, 1.56, 0.64, 1);  /* Subtle overshoot — use sparingly */
  --ease-damped:   cubic-bezier(0.22, 0.68, 0, 1);     /* Heavy/weighted feel */

  /* Duration scale */
  --duration-instant:  80ms;     /* Hover, focus ring */
  --duration-fast:     150ms;    /* Toggle, small state change */
  --duration-normal:   250ms;    /* Card transition, slide */
  --duration-slow:     400ms;    /* Modal, page transition */
  --duration-gentle:   600ms;    /* Hero preview morph, glow pulse */
}
```

### Motion Principles

1. **Idle = still.** No ambient animations. No pulsing loaders unless actively loading.
2. **Touch = immediate response.** Hover/press feedback within `--duration-instant`.
3. **Transition = settle.** Use `--ease-out` for most transitions. Element should feel like it's decelerating into position.
4. **Glow = breathe.** Live color glow may use slow, subtle opacity oscillation (800ms+ cycle, <15% opacity delta).
5. **Entry = slide + fade.** New content enters with slight vertical offset (8–12px) and opacity fade. Use `--duration-normal`.
6. **Exit = fade only.** Removing content should simply fade out. No slide-away unless swiping.

## Z-Index Scale

```css
:root {
  --z-base:       0;
  --z-card:       10;
  --z-sticky:     100;
  --z-nav:        200;
  --z-modal:      500;
  --z-overlay:    600;
  --z-toast:      700;
  --z-tooltip:    800;
}
```

## Interaction States

All interactive elements must follow this state pattern:

| State | Treatment |
|-------|-----------|
| Default | `--surface-1`, `--border-subtle` |
| Hover | `--surface-3`, `--border-default` |
| Active/Pressed | `--surface-4`, scale(0.98) |
| Focus | `--border-accent`, 2px outline offset 2px |
| Selected | `--accent-primary-dim` bg, `--border-accent` |
| Disabled | 40% opacity, no pointer events |

## Responsive Breakpoints

```css
/* Mobile-first approach */
--bp-sm:   480px;   /* Large phone landscape */
--bp-md:   768px;   /* Tablet portrait */
--bp-lg:   1024px;  /* Tablet landscape / small desktop */
--bp-xl:   1280px;  /* Desktop */
```

Primary target: mobile (portrait). The app should be fully functional without hitting a breakpoint.

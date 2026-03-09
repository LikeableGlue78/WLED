---
name: precision-glow-design
description: "Premium WLED frontend redesign workflow. Use when: auditing WLED UI, designing components, implementing frontend changes, creating design tokens, building premium LED control UI, converting WLED pages, designing effects/color/audio/presets/devices/settings views. Produces: audit reports, design system specs, component implementations, phased conversion plans."
argument-hint: "Describe the design or implementation task (e.g., 'audit effects page', 'implement hero preview panel', 'create color picker component')"
---

# Precision Glow — WLED Frontend Redesign Skill

## Purpose

Transform a WLED fork into a premium, production-grade LED control application. This skill encodes the complete design methodology, visual language, component system, and phased conversion plan for the SupaFire project.

## When to Use

- Auditing existing WLED frontend pages or components
- Designing new UI components or views
- Implementing frontend changes to any WLED page
- Creating or updating design tokens and CSS variables
- Building reusable UI primitives (cards, sliders, dials, toggles)
- Converting a WLED page to the Precision Glow design system
- Reviewing frontend code for design consistency

## Design Identity: Precision Glow

**Core philosophy**: Light treated as a material, not decoration. The app should feel like a premium hardware companion — calm when idle, alive when touched.

**Visual balance rule**: 85–90% neutral/quiet surfaces. Saturated color concentrated only in:
- Live previews and active data
- Selected/active states
- Key interaction moments
- Control feedback

**What it is NOT**: Not gamer UI. Not generic SaaS dashboard. Not neon overload. Not a lightly themed WLED fork.

## Behavior Rules

1. **Audit before designing.** Never redesign in isolation. Study the existing page, its backend dependencies, API calls, and WebSocket interactions first.
2. **Inventory before proposing.** Create a feature/control inventory for each surface. For every element ask: keep, merge, hide, redesign, or remove?
3. **Preserve backend compatibility.** All WLED backend operations, API endpoints, and WebSocket protocols must remain functional unless explicitly told otherwise.
4. **Design with tokens.** Use CSS custom properties (design tokens) for all visual values. Never hardcode colors, spacing, or typography.
5. **Build with primitives.** Reuse the shared component library. A new component must justify why existing primitives don't cover it.
6. **Progressive disclosure.** Hide complexity until needed. Power-user depth accessible but not default-visible.
7. **Motion is physical.** Animations use damped spring or ease-out curves. No bouncy, no linear. Transitions feel precise and weighted.

## Procedure

### Phase 1: Audit (for any page or component)

1. **Identify the target** — which WLED page/file/component to audit
2. **Read the source files** — HTML structure, JS logic, CSS styling
3. **Map backend dependencies** — API calls, WebSocket messages, state management
4. **Inventory every UI element** — controls, displays, navigation, actions
5. **Classify each element**:
   - `KEEP` — essential, well-implemented
   - `MERGE` — combine with related elements
   - `HIDE` — move to advanced/settings
   - `REDESIGN` — replace with Precision Glow primitive
   - `REMOVE` — unnecessary for production app
6. **Document findings** using the audit template below

#### Audit Output Template

```
## [Page Name] Audit

### Files
- HTML: [path]
- JS: [path]
- CSS: [path]

### Backend Dependencies
- API endpoints: [list]
- WebSocket messages: [list]
- State variables: [list]

### Element Inventory
| Element | Current Implementation | Classification | Notes |
|---------|----------------------|----------------|-------|
| ... | ... | KEEP/MERGE/HIDE/REDESIGN/REMOVE | ... |

### Recommended Conversion Approach
[Summary of how to convert this page]
```

### Phase 2: Design (for any component or view)

1. **Select the appropriate primitive** from [component library](./references/component-library.md)
2. **Apply design tokens** from [design system](./references/design-system.md)
3. **Follow the information architecture** from [IA spec](./references/information-architecture.md)
4. **Implement with semantic HTML** — accessibility-first structure
5. **Add motion** — use CSS transitions with the defined timing functions
6. **Validate against principles**:
   - Is 85–90% of the surface neutral?
   - Is color only in active/preview states?
   - Does it feel calm when idle?
   - Does interaction feel precise and weighted?
   - Is complexity hidden until needed?

### Phase 3: Implement

1. Follow the [conversion roadmap](./references/conversion-roadmap.md) for sequencing
2. Start with design tokens and base styles
3. Build primitives bottom-up (tokens → primitives → compositions → pages)
4. Convert one page at a time, maintaining backend compatibility
5. Test each conversion against WLED API responses

## Frontend Audit

See [Design System.md](./references/Design%20System.md) for the complete WLED frontend audit with:
- Architecture overview (631 KB across 50 files, monolithic vanilla JS)
- All 13 user-facing pages inventoried
- Backend API contract (13 endpoints + WebSocket)
- 10 existing component patterns identified
- 14 usability/perception problems documented
- Keep/Merge/Hide/Redesign/Remove table for all 61 surfaces

## Quick Reference — Design Tokens

See [design-system.md](./references/design-system.md) for complete token definitions.

Key categories:
- **Colors**: Graphite surfaces, neutral text, luminous accents
- **Spacing**: 4px base unit scale
- **Typography**: System font stack, weight/size scale
- **Elevation**: Subtle layered shadows
- **Motion**: Damped timing functions, duration scale
- **Radius**: Consistent corner radius scale

## Quick Reference — Component Primitives

See [component-library.md](./references/component-library.md) for specifications.

Core primitives:
- Hero Preview Panel
- Control Card
- Pill Toggle / Segmented Tab
- Precision Slider
- Dial/Ring Control
- Bottom Sheet / Modal Editor
- Sticky Action Bar
- Device Card
- Status Indicator

## File Organization

When implementing, place files as follows:
```
wled00/
├── data/
│   ├── skin/                    # New design system
│   │   ├── tokens.css           # Design tokens
│   │   ├── base.css             # Reset + typography
│   │   ├── primitives.css       # Shared component styles
│   │   └── primitives.js        # Shared component logic
│   ├── app/                     # Redesigned pages
│   │   ├── home.htm
│   │   ├── effects.htm
│   │   ├── color.htm
│   │   ├── audio.htm
│   │   ├── presets.htm
│   │   ├── devices.htm
│   │   └── settings.htm
│   └── index.htm                # Existing WLED entry (preserve)
```

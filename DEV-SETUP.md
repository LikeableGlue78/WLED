# WLED Development Environment

Local development server with a realistic WLED device simulator.  
Zero external dependencies — uses only Node.js built-ins.

## Quick Start

```bash
npm run dev:start
```

Or double-click **dev-start.cmd** on Windows.

This starts the WLED simulator + file watcher together, opens your browser, and
prints your LAN IP so you can test on your phone.

For a minimal session (no watcher, no browser):
```bash
npm run dev:serve
```

## What It Does

**Single process** that:

1. **Serves raw files** from `wled00/data/` — edit a file, refresh the browser, see changes instantly. No build step needed during development.
2. **Simulates a WLED device** — all API endpoints return realistic data (218 effects, 72 palettes, 8 presets, full state machine).
3. **WebSocket** — real-time state push to all connected clients, same protocol as real hardware.
4. **Persists state** — brightness, effect, colors, segments, presets all survive server restarts (saved to `tools/.dev-state.json`).
5. **Live update loop** — 10 Hz tick updates FPS, power, night-light countdown, and optionally audio/liveview data.
6. **Multi-segment support** — create, modify, and delete segments; commands target by segment ID.
7. **Preset lifecycle** — load, save (`psave`), and delete (`pdel`) presets with persistence.
8. **Night-light simulation** — real countdown timer with auto-off/dim at expiry.
9. **Audio-reactive simulation** (opt-in) — fake volume envelope, 16-bin FFT, and beat detection at 10 Hz.
10. **Liveview binary frames** (opt-in) — simulated LED pixel data for canvas rendering.

## Testing on Your Phone

1. Run `npm run dev:serve`
2. Note the **Network** URL printed in the terminal (e.g. `http://192.168.1.42:8080/app/shell.htm`)
3. Open that URL on your phone — your phone and computer must be on the same WiFi network

## Switching to a Real WLED Device

The app already supports connecting to a real device:

1. Open the app in your browser
2. Open DevTools console
3. Run: `localStorage.setItem('PG_host', '192.168.1.X')` (replace with your device's IP)
4. Reload the page

To switch back to the simulator:
```js
localStorage.removeItem('PG_host')
```

## Configuration

| Variable    | Default | Description |
|-------------|---------|-------------|
| `PORT`      | `8080`  | Server port. `PORT=3000 npm run dev:serve` |
| `LED_COUNT` | `60`    | Simulated LED strip length. `LED_COUNT=144 npm run dev:serve` |
| `AUDIO`     | off     | Enable audio-reactive simulation. `AUDIO=1 npm run dev:serve` |
| `LIVEVIEW`  | off     | Enable liveview binary frames. `LIVEVIEW=1 npm run dev:serve` |

| `OPEN_BROWSER` | off     | Auto-open browser on startup. `OPEN_BROWSER=1 npm run dev:serve` |

On Windows (PowerShell):
```powershell
$env:PORT=3000; $env:LED_COUNT=144; $env:AUDIO=1; npm run dev:serve
```

## API Endpoints

All endpoints match the real WLED HTTP API:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/json/si` | GET | Combined state + info |
| `/json/si` | POST | Send commands (brightness, effect, color, etc.) |
| `/json/state` | GET | State only |
| `/json/info` | GET | Device info only |
| `/json/eff` | GET | Effect names array (218 entries) |
| `/json/pal` | GET | Palette names array (72 entries) |
| `/json/fxdata` | GET | Effect parameter metadata with slider labels + flags |
| `/presets.json` | GET | Saved presets |
| `/json` | POST | Generic command endpoint |
| `/json/live` | GET | Liveview pixel data (when `LIVEVIEW=1`) |
| `/ws` | WebSocket | Real-time state + audio push |

### Command Reference

Commands are sent via `POST /json/si` or as WebSocket text frames:

```jsonc
// Power & brightness
{ "v": true, "on": true, "bri": 200 }

// Change effect on segment 0
{ "v": true, "seg": { "fx": 9 } }

// Change effect on a specific segment
{ "v": true, "seg": { "id": 2, "fx": 38, "sx": 80 } }

// Set colors on segment
{ "v": true, "seg": { "col": [[255,0,0],[0,255,0],[0,0,255]] } }

// Load preset
{ "v": true, "ps": 1 }

// Save current state as preset
{ "v": true, "psave": 10, "n": "My Preset", "ql": "Mine" }

// Delete preset
{ "v": true, "pdel": 10 }

// Night light
{ "v": true, "nl": { "on": true, "dur": 30, "tbri": 0 } }

// Transition speed
{ "v": true, "transition": 15 }
```

### WebSocket Messages

The simulator sends these message types over `/ws`:

| Type | Direction | Format | Description |
|------|-----------|--------|-------------|
| State update | Server→Client | `{ state, info }` | Full state push on connect and after each command |
| Audio frame | Server→Client | `{ audio: { vol, fft, beat } }` | 10 Hz audio simulation (when `AUDIO=1`) |
| Liveview | Server→Client | Binary `[2, countHi, countLo, R, G, B, ...]` | LED pixel data (when `LIVEVIEW=1`) |
| Command | Client→Server | `{ v: true, ... }` | Same format as POST body |

### State Shape

The simulator produces the same state shape as real WLED firmware:

```jsonc
{
  "state": {
    "on": true, "bri": 128, "transition": 7,
    "ps": -1, "pl": -1,
    "nl": { "on": false, "dur": 60, "mode": 1, "tbri": 0, "rem": -1 },
    "seg": [{
      "id": 0, "start": 0, "stop": 60, "len": 60,
      "on": true, "bri": 255, "col": [[255,160,0],[0,0,0],[0,0,0]],
      "fx": 0, "sx": 128, "ix": 128, "pal": 0,
      "c1": 128, "c2": 128, "c3": 16,
      "o1": false, "o2": false, "o3": false
    }]
  },
  "info": {
    "name": "WLED-Simulator", "ver": "0.15.0-b6",
    "leds": { "count": 60, "fps": 42, "pwr": 420, "maxseg": 32, "lc": 1 },
    "wifi": { "signal": 78, "bssid": "AA:BB:CC:DD:EE:FF" },
    "arch": "esp32", "freeheap": 137216, "uptime": 0,
    "mac": "aabbccddeeff", "ip": "192.168.1.x",
    "u": { "AudioReactive": { "on": true } }  // only when AUDIO=1
  }
}
```

## Extending the Simulator

The codebase is a single file (`tools/dev-server.js`) designed for easy extension.
Search for `EXTENSION:` comments to find the designated hook points:

### Adding a New API Endpoint

Add a new `if (p === '/json/yourpath')` block in `handleAPI()`:

```js
if (p === '/json/cfg' && req.method === 'GET') {
  res.writeHead(200);
  res.end(JSON.stringify({ /* your data */ }));
  log('GET', p, 200);
  return;
}
```

### Adding a New Command Key

Add handling in `applyCommand()`:

```js
if ('myKey' in cmd) {
  s.myKey = cmd.myKey;
  // Do something with it
}
```

### Adding More Presets

Add entries to `DEFAULT_PRESETS`. Include `ql` for quick-load bar visibility:

```js
"9": { n: "Cool Blue", ql: "Cool", on: true, bri: 180,
  seg: [{ col: [[0,100,255],[0,0,0],[0,0,0]], fx: 0, sx: 128, ix: 128, pal: 0 }] },
```

### Changing Device Capabilities

Modify `getDefaultState()` → `info` to change:
- `info.leds.lc` — Set bit flags: `1` = RGB, `2` = White, `4` = CCT
- `info.leds.count` — LED count (or use `LED_COUNT` env var)
- `info.u.AudioReactive` — Audio usermod presence (or use `AUDIO` env var)

### Adding Periodic Simulation

Add logic inside the `startLiveLoop()` interval:

```js
// Inside the setInterval callback:
if (someCondition) {
  // Your periodic logic here
  wsBroadcast(JSON.stringify({ yourCustomData: {} }));
}
```

### Customizing Effect Metadata

Override entries in `FXDATA_OVERRIDES` keyed by effect index:

```js
const FXDATA_OVERRIDES = {
  66: '!,Sparking;!;!;1',   // Fire 2012: rename Intensity to "Sparking"
  // ...
};
```

## Files

| File | Purpose |
|------|---------|
| `tools/dev-server.js` | Dev server + full WLED simulator (~600 lines) |
| `tools/dev-start.js` | Combined launcher — runs server + file watcher together |
| `tools/.dev-state.json` | Persisted state & presets (auto-generated, gitignored) |
| `dev-start.cmd` | Windows double-click launcher (opens browser) |
| `dev.cmd` | Minimal Windows launcher (server only, no browser) |

## Workflow

### One-command start (recommended)

```bash
npm run dev:start          # server + watcher + browser open
```

Or with options:
```bash
OPEN_BROWSER=1 npm run dev:start           # auto-open browser
npm run dev:start -- --no-watch             # skip .h file watcher
```

### Separate terminals (if you prefer)

```
Terminal 1:  npm run dev:serve     # serves files + simulator
Terminal 2:  npm run dev           # (optional) auto-rebuilds .h files on save
```

### Windows desktop launcher

Double-click **dev-start.cmd** in the project root. It:
1. Starts the WLED simulator (API + static files + WebSocket)
2. Starts the file watcher (auto-rebuilds `.h` headers on source changes)
3. Opens `http://localhost:8080/app/shell.htm` in your default browser
4. Prints the LAN URL for phone testing

To customise, edit the `set` lines at the top of `dev-start.cmd`.

Edit files in `wled00/data/`, refresh browser to see changes.  
The auto-rebuild watcher is only needed if you want to keep the `.h` files up to date for firmware builds.
| Port in use | `PORT=3001 npm run dev:serve` |
| Stale state | Delete `tools/.dev-state.json` and restart |
| Audio not working | Set `AUDIO=1` before starting |
| WebSocket not connecting | Check browser console; ensure `PG_host` is not set in localStorage |
| Need more LEDs | `LED_COUNT=300 npm run dev:serve` |

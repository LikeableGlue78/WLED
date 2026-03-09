#!/usr/bin/env node
/**
 * WLED Device Simulator + Development Server
 *
 * A realistic WLED device emulator that lets you develop the Precision Glow
 * frontend without hardware. Single process, zero external dependencies.
 *
 * Features:
 *   - Full WLED JSON API surface (GET + POST endpoints)
 *   - WebSocket real-time state push (text frames, same protocol as firmware)
 *   - Multi-segment support with per-segment command targeting
 *   - Preset save/load/delete lifecycle
 *   - Night-light countdown simulation
 *   - Audio-reactive simulation (fake envelope, FFT bins, beat detection)
 *   - Live update loop (FPS, power, audio envelope push at 10 Hz)
 *   - Liveview binary frames (LED pixel data for canvas rendering)
 *   - Stable JSON persistence across restarts
 *   - LAN-accessible for phone testing (binds 0.0.0.0)
 *   - Static file serving from wled00/data/ with no build step
 *
 * Usage:
 *   node tools/dev-server.js              # default port 8080
 *   PORT=3000 node tools/dev-server.js    # custom port
 *   npm run dev:serve                     # via npm script
 *
 * Environment variables:
 *   PORT          Server port (default: 8080)
 *   LED_COUNT     Simulated LED count (default: 60)
 *   AUDIO         Enable audio simulation: "1" or "true" (default: off)
 *   LIVEVIEW      Enable liveview binary frames: "1" or "true" (default: off)
 *
 * Extension points are marked with "EXTENSION:" comments throughout.
 */
'use strict';

const http   = require('http');
const fs     = require('fs');
const path   = require('path');
const os     = require('os');
const crypto = require('crypto');

const dgram  = require('dgram');

// ============================================================================
// Configuration
// ============================================================================
const PORT         = parseInt(process.env.PORT, 10) || 8080;
const LED_COUNT    = parseInt(process.env.LED_COUNT, 10) || 60;
const AUDIO_ON     = process.env.AUDIO === '1' || process.env.AUDIO === 'true';
const LIVEVIEW_ON  = process.env.LIVEVIEW !== '0'; // ON by default; set LIVEVIEW=0 to disable
const OPEN_BROWSER = process.env.OPEN_BROWSER === '1' || process.env.OPEN_BROWSER === 'true';
const STATIC_ROOT  = path.resolve(__dirname, '..', 'wled00', 'data');
const STATE_FILE   = path.join(__dirname, '.dev-state.json');
const SAVE_INTERVAL_MS = 2000;   // debounced persistence interval
const LIVE_TICK_MS     = 100;    // 10 Hz live-loop interval
const startTime    = Date.now();

// ============================================================================
// MIME types
// ============================================================================
const MIME = {
  '.htm': 'text/html', '.html': 'text/html', '.css': 'text/css',
  '.js': 'application/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.woff': 'font/woff', '.woff2': 'font/woff2',
};

// ============================================================================
// Effect names  (218 entries, indices 0-217 — matches WLED v0.15/16-alpha)
// ============================================================================
const EFFECTS = [
  "Solid","Blink","Breathe","Wipe","Wipe Random","Random Colors","Sweep","Dynamic",
  "Colorloop","Rainbow","Scan","Scan Dual","Fade","Theater","Theater Rainbow","Running",
  "Saw","Twinkle","Dissolve","Dissolve Rnd","Sparkle","Sparkle Dark","Sparkle+","Strobe",
  "Strobe Rainbow","Strobe Mega","Blink Rainbow","Android","Chase","Chase Random",
  "Chase Rainbow","Chase Flash","Chase Flash Rnd","Rainbow Runner","Colorful","Traffic Light",
  "Sweep Random","Chase 2","Aurora","Stream","Scanner","Lighthouse","Fireworks","Rain",
  "Tetrix","Fire Flicker","Gradient","Loading","Rolling Balls","Fairy","Two Dots",
  "Fairytwinkle","Running Dual","Image","Chase 3","Tri Wipe","Tri Fade","Lightning",
  "ICU","Multi Comet","Scanner Dual","Stream 2","Oscillate","Pride 2015","Juggle",
  "Palette","Fire 2012","Colorwaves","Bpm","Fill Noise","Noise 1","Noise 2","Noise 3",
  "Noise 4","Colortwinkles","Lake","Meteor","Copy Segment","Railway","Ripple",
  "Twinklefox","Twinklecat","Halloween Eyes","Solid Pattern","Solid Pattern Tri","Spots",
  "Spots Fade","Glitter","Candle","Fireworks Starburst","Fireworks 1D","Bouncing Balls",
  "Sinelon","Sinelon Dual","Sinelon Rainbow","Popcorn","Drip","Plasma","Percent",
  "Ripple Rainbow","Heartbeat","Pacifica","Candle Multi","Solid Glitter","Sunrise",
  "Phased","Twinkleup","Noise Pal","Sine","Phased Noise","Flow","Chunchun",
  "Dancing Shadows","Washing Machine",
  "Rotozoomer","Blends","TV Simulator","Dynamic Smooth",
  "Spaceships","Crazy Bees","Ghost Rider","Blobs","Scrolling Text","Drift Rose",
  "Distortion Waves","Soap","Octopus","Waving Cell",
  "Pixels","Pixelwave","Juggles","Matripix","Gravimeter","Plasmoid","Puddles",
  "Midnoise","Noisemeter","Freqwave","Freqmatrix","GEQ","Waterfall","Freqpixels",
  "Binmap","Noisefire","Puddlepeak","Noisemove","Noise2D","Perlin Move","Ripple Peak",
  "Firenoise","Squared Swirl","PacMan","DNA","Matrix","Metaballs","Freqmap",
  "Gravcenter","Gravcentric","Gravfreq","DJ Light","Funky Plank","Shimmer","Pulser",
  "Blurz","Drift","Waverly","Sun Radiation","Colored Bursts","Julia",
  "","","",
  "Game Of Life","Tartan","Polar Lights","Swirl","Lissajous","Frizzles","Plasma Ball",
  "Flow Stripe","Hiphotic","Sindots","DNA Spiral","Black Hole","Wavesins","Rocktaves",
  "Akemi",
  "PS Volcano","PS Fire","PS Fireworks","PS Vortex","PS Fuzzy Noise","PS Ballpit",
  "PS Box","PS Attractor","PS Impact","PS Waterfall","PS Spray","PS GEQ 2D",
  "PS GEQ Nova","PS Ghost Rider","PS Blobs","PS DripDrop","PS Pinball",
  "PS Dancing Shadows","PS Fireworks 1D","PS Sparkler","PS Hourglass","PS Spray 1D",
  "PS 1D Balance","PS Chase","PS Starburst","PS GEQ 1D","PS Fire 1D",
  "PS Sonic Stream","PS Sonic Boom","PS Springy","PS Galaxy",
  // ── SupaFire Enhanced Effects ──────────────────────────────────────────────
  "SupaFire Visualizer",
];

// ============================================================================
// Palette names  (72 entries, indices 0-71)
// ============================================================================
const PALETTES = [
  "Default","* Random Cycle","* Color 1","* Colors 1&2","* Color Gradient","* Colors Only",
  "Party","Cloud","Lava","Ocean","Forest","Rainbow","Rainbow Bands","Sunset","Rivendell",
  "Breeze","Red & Blue","Yellowout","Analogous","Splash","Pastel","Sunset 2","Beach",
  "Vintage","Departure","Landscape","Beech","Sherbet","Hult","Hult 64","Drywet","Jul",
  "Grintage","Rewhi","Tertiary","Fire","Icefire","Cyane","Light Pink","Autumn","Magenta",
  "Magred","Yelmag","Yelblu","Orange & Teal","Tiamat","April Night","Orangery","C9",
  "Sakura","Aurora","Atlantica","C9 2","C9 New","Temperature","Aurora 2","Retro Clown",
  "Candy","Toxy Reaf","Fairy Reaf","Semi Blue","Pink Candy","Red Reaf","Aqua Flash",
  "Yelblu Hot","Lite Light","Red Flash","Blink Red","Red Shift","Red Tide","Candy2",
  "Traffic Light",
];

// ============================================================================
// Palette gradient stop data for /json/palx
// Format per entry: [pos,r,g,b, pos,r,g,b, ...] — pos in 0-255 range.
// Palettes 0-5 are "special" (use Color 1/2/3); shown here with WLED defaults.
// Remaining entries approximate real WLED FastLED palette definitions.
// ============================================================================
const PALX_DATA = {
  0:  [0,255,160,0, 128,0,0,0, 255,0,0,0],                               // Default (Color 1→2→3)
  1:  [0,255,0,0, 43,255,255,0, 85,0,255,0, 128,0,255,255, 170,0,0,255, 212,255,0,255, 255,255,0,0], // * Random Cycle
  2:  [0,255,160,0, 255,255,160,0],                                        // * Color 1
  3:  [0,255,160,0, 128,0,0,0, 255,0,0,0],                                // * Colors 1&2
  4:  [0,255,160,0, 128,128,80,0, 255,0,0,0],                             // * Color Gradient
  5:  [0,255,160,0, 85,0,0,0, 170,0,0,0, 255,0,0,0],                     // * Colors Only
  6:  [0,85,0,255, 42,255,0,0, 85,0,0,200, 127,0,0,0, 170,85,0,255, 212,200,0,0, 255,85,0,255], // Party
  7:  [0,255,255,255, 64,150,200,255, 128,100,170,255, 192,150,200,255, 255,255,255,255], // Cloud
  8:  [0,0,0,0, 64,128,0,0, 128,255,50,0, 192,255,200,100, 255,255,255,255], // Lava
  9:  [0,0,5,128, 64,0,50,180, 128,0,150,220, 192,50,200,255, 255,50,220,255], // Ocean
  10: [0,0,50,0, 64,0,100,0, 128,0,180,0, 192,100,200,50, 255,200,255,200],   // Forest
  11: [0,255,0,0, 32,255,180,0, 64,0,255,0, 96,0,255,200, 128,0,0,255, 160,100,0,255, 192,255,0,100, 255,255,0,0], // Rainbow
  12: [0,255,0,0, 21,255,0,0, 22,0,0,0, 42,0,0,0, 43,255,150,0, 63,255,150,0, 64,0,0,0, 84,0,0,0, 85,0,255,0, 105,0,255,0, 106,0,0,0, 126,0,0,0, 127,0,200,255, 147,0,200,255, 148,0,0,0, 168,0,0,0, 169,0,0,255, 189,0,0,255, 190,0,0,0, 210,0,0,0, 211,200,0,255, 231,200,0,255, 232,0,0,0, 255,0,0,0], // Rainbow Bands
  13: [0,255,80,0, 64,255,30,0, 128,200,0,80, 192,100,0,150, 255,0,0,80],    // Sunset
  14: [0,1,14,5, 85,16,36,14, 170,56,68,30, 255,150,156,99],               // Rivendell
  15: [0,1,6,7, 64,1,99,111, 128,1,6,7, 192,1,99,111, 255,1,6,7],         // Breeze
  16: [0,255,0,0, 127,255,0,0, 128,0,0,0, 129,0,0,255, 255,0,0,255],      // Red & Blue
  17: [0,255,255,0, 128,255,200,0, 255,255,255,100],                        // Yellowout
  18: [0,255,0,0, 85,255,180,0, 170,255,80,0, 255,255,0,50],               // Analogous
  19: [0,0,150,255, 64,0,0,255, 128,255,255,255, 192,0,255,150, 255,0,0,255], // Splash
  20: [0,255,200,200, 64,200,255,200, 128,200,200,255, 192,255,255,200, 255,255,200,255], // Pastel
  21: [0,175,50,0, 64,255,100,0, 128,255,0,100, 192,100,0,180, 255,30,0,100], // Sunset 2
  22: [0,255,220,100, 64,100,200,255, 128,0,100,200, 192,0,50,100, 255,200,180,100], // Beach
  23: [0,180,20,0, 85,140,80,0, 170,100,60,0, 255,200,100,0],              // Vintage
  24: [0,8,3,0, 64,50,30,0, 128,150,100,10, 192,200,150,50, 255,255,200,100], // Departure
  25: [0,0,200,0, 64,50,150,0, 128,200,200,100, 192,200,200,150, 255,100,100,200], // Landscape
  26: [0,255,240,180, 64,255,180,100, 128,200,100,50, 192,100,50,0, 255,50,20,0], // Beech
  27: [0,255,170,100, 64,255,100,50, 128,255,50,200, 192,200,100,255, 255,100,200,255], // Sherbet
  28: [0,255,80,255, 64,200,0,200, 128,100,0,100, 192,200,0,200, 255,255,80,255], // Hult
  29: [0,252,0,0, 64,0,0,252, 128,0,252,0, 192,252,0,252, 255,252,0,0],   // Hult 64
  30: [0,47,30,2, 85,213,147,24, 170,1,176,207, 255,239,255,253],          // Drywet
  31: [0,194,1,20, 85,1,29,18, 170,255,166,33, 255,1,10,7],               // Jul
  32: [0,1,115,2, 64,1,180,2, 128,100,200,50, 192,50,150,1, 255,1,100,1], // Grintage
  33: [0,255,245,0, 85,220,180,0, 170,255,255,100, 255,255,245,0],         // Rewhi
  34: [0,255,0,0, 85,0,0,255, 170,0,255,0, 255,255,0,0],                   // Tertiary
  35: [0,0,0,0, 64,255,0,0, 128,255,120,0, 192,255,255,0, 255,255,255,255], // Fire
  36: [0,0,0,0, 64,0,0,200, 128,0,150,255, 192,200,255,255, 255,255,255,255], // Icefire
  37: [0,0,200,200, 64,0,255,255, 128,0,150,200, 192,0,255,255, 255,0,200,200], // Cyane
  38: [0,255,180,200, 64,255,150,180, 128,255,200,220, 192,255,150,200, 255,255,180,200], // Light Pink
  39: [0,255,80,0, 64,255,40,0, 128,200,20,0, 192,150,0,0, 255,100,0,0],  // Autumn
  40: [0,255,0,255, 64,200,0,200, 128,255,50,255, 192,150,0,150, 255,255,0,255], // Magenta
  41: [0,200,0,100, 64,255,0,0, 128,200,0,50, 192,255,50,0, 255,200,0,100], // Magred
  42: [0,255,255,0, 85,255,0,150, 170,200,0,100, 255,255,255,0],           // Yelmag
  43: [0,255,255,0, 85,0,100,200, 170,0,0,255, 255,255,255,0],             // Yelblu
  44: [0,255,80,0, 128,0,150,150, 255,255,80,0],                           // Orange & Teal
  45: [0,1,2,14, 64,2,5,35, 128,13,135,92, 192,43,255,193, 255,169,255,187], // Tiamat
  46: [0,1,8,25, 64,4,18,70, 128,1,200,100, 192,140,255,200, 255,80,200,255], // April Night
  47: [0,255,120,0, 64,255,80,0, 128,200,50,0, 192,255,100,0, 255,255,150,50], // Orangery
  48: [0,184,4,0, 64,144,44,2, 128,4,96,2, 192,7,7,88, 255,72,0,90],      // C9
  49: [0,196,19,10, 64,255,182,185, 128,255,255,220, 192,255,182,185, 255,196,19,10], // Sakura
  50: [0,1,5,45, 64,0,200,50, 128,1,150,30, 192,0,200,50, 255,1,5,45],   // Aurora
  51: [0,0,28,112, 64,32,96,255, 128,0,200,200, 192,0,150,200, 255,0,28,112], // Atlantica
  52: [0,6,126,2, 64,4,30,114, 128,4,98,4, 192,114,1,2, 255,6,126,2],    // C9 2
  53: [0,255,200,0, 64,240,40,0, 128,5,160,5, 192,0,40,200, 255,255,200,0], // C9 New
  54: [0,1,27,105, 64,100,150,255, 128,100,250,100, 192,255,200,0, 255,255,0,0], // Temperature
  55: [0,0,200,100, 64,50,255,100, 128,150,255,50, 192,50,255,100, 255,0,200,100], // Aurora 2
  56: [0,227,101,3, 64,184,22,103, 128,137,47,143, 192,203,107,215, 255,255,198,203], // Retro Clown
  57: [0,255,0,120, 64,180,200,255, 128,255,0,120, 192,100,255,200, 255,255,0,120], // Candy
  58: [0,1,221,53, 64,73,106,2, 128,1,221,53, 192,73,106,2, 255,1,221,53], // Toxy Reaf
  59: [0,184,1,128, 64,1,193,182, 128,153,227,190, 192,1,193,182, 255,184,1,128], // Fairy Reaf
  60: [0,0,0,50, 64,0,50,200, 128,0,100,255, 192,0,50,200, 255,0,0,50],  // Semi Blue
  61: [0,255,180,200, 64,255,100,140, 128,200,50,100, 192,255,100,140, 255,255,180,200], // Pink Candy
  62: [0,128,0,0, 64,200,50,0, 128,255,100,0, 192,200,50,0, 255,128,0,0], // Red Reaf
  63: [0,0,200,255, 64,0,255,200, 128,0,150,255, 192,0,255,200, 255,0,200,255], // Aqua Flash
  64: [0,255,255,0, 85,150,180,255, 170,0,50,255, 255,255,255,0],         // Yelblu Hot
  65: [0,200,200,200, 64,220,220,200, 128,255,255,255, 192,220,220,200, 255,200,200,200], // Lite Light
  66: [0,0,0,0, 64,200,0,0, 128,255,50,0, 192,200,0,0, 255,0,0,0],       // Red Flash
  67: [0,255,0,0, 127,255,0,0, 128,0,0,0, 255,0,0,0],                     // Blink Red
  68: [0,230,0,0, 64,200,30,0, 128,150,60,0, 192,100,30,0, 255,230,0,0], // Red Shift
  69: [0,200,0,0, 64,255,50,0, 128,255,100,0, 192,255,50,0, 255,200,0,0], // Red Tide
  70: [0,255,0,100, 64,100,0,255, 128,0,255,100, 192,100,0,255, 255,255,0,100], // Candy2
  71: [0,255,0,0, 85,255,180,0, 170,0,200,0, 255,255,0,0],                // Traffic Light
};

// ============================================================================
// fxdata — realistic slider labels + dimension/audio flags per effect
//
// Format: "slider0,slider1,slider2,...;colorLabel0,...;paletteLabel;flags"
//   Position 0 = Speed, 1 = Intensity, 2-4 = custom (c1/c2/c3), 5-7 = checkboxes
//   flags: '0'=0D, '1'=1D, '2'=2D, 'v'=volume, 'f'=frequency
//   '!' = use default label, '' = hide
//
// EXTENSION: To add more accurate per-effect fxdata, override entries in
// FXDATA_OVERRIDES keyed by effect index. Unknown indices get generic labels.
// ============================================================================
const FXDATA_OVERRIDES = {
  0:   ';!;',                                                           // Solid
  1:   '!,Duty cycle;!;!;1',                                           // Blink
  2:   '!,!;!;!;1',                                                    // Breathe
  3:   '!,!;!;!;1',                                                    // Wipe
  8:   '!,Saturation;!;!;1',                                           // Colorloop
  9:   '!,!;!;!;1',                                                    // Rainbow
  38:  '!,!;!;!;1',                                                    // Aurora
  45:  '!,!;!;!;1',                                                    // Fire Flicker
  65:  '!,!;!;!;1',                                                    // Palette
  66:  '!,Sparking;!;!;1',                                             // Fire 2012
  67:  '!,!;!;!;1',                                                    // Colorwaves
  68:  '!,!;!;!;1',                                                    // Bpm
  88:  'Flicker rate,Flicker intensity;!;!;1',                          // Candle
  101: '!,!;!;!;1',                                                    // Pacifica
  104: '!,Width;!;!;1',                                                // Sunrise
  116: '!,!;!;!;1',                                                    // TV Simulator
  122: '!,Y Offset,Trail,Font size,Rotate,,;!;!;2',                    // Scrolling Text
  139: 'Ripple decay,# of pointed bands,pointed tip,,pointed tip,,;!;!;2v', // GEQ
  153: '!,Scan speed;!;!;2',                                           // Matrix
  160: '!,# pointed bands;!;!;2v',                                     // Funky Plank
  218: '!,Trail Length;!;!;1e',                                        // SupaFire Visualizer
};

function effectFlags(i) {
  if (i === 0) return '';
  if (i >= 169 && i <= 171) return '';
  if (i === 114) return '2';
  if (i >= 118 && i <= 127) return '2';
  if (i === 146) return '2';
  if (i >= 149 && i <= 154) return '2';
  if (i === 162) return '2';
  if (i >= 164 && i <= 168) return '2';
  if (i >= 172 && i <= 178) return '2';
  if (i >= 180 && i <= 183) return '2';
  if (i === 186) return '2';
  if (i >= 187 && i <= 201) return '2';
  if (i === 217) return '2';
  if (i === 139) return '2v';
  if (i === 160) return '2v';
  if (i >= 198 && i <= 199) return '2v';
  if (i >= 128 && i <= 136) return '1v';
  if (i === 137 || i === 138) return '1f';
  if (i === 140) return '1v';
  if (i === 141) return '1f';
  if (i === 142) return '1v';
  if (i === 143) return '1f';
  if (i === 144 || i === 145) return '1v';
  if (i === 148) return '1v';
  if (i === 155) return '1f';
  if (i >= 156 && i <= 159) return '1v';
  if (i === 161 || i === 163) return '1v';
  if (i === 184) return '1v';
  if (i === 185) return '1f';
  if (i === 212) return '1v';
  return '1';
}

function buildFxdata() {
  return EFFECTS.map((name, i) => {
    if (i in FXDATA_OVERRIDES) return FXDATA_OVERRIDES[i];
    if (!name) return '';
    return '!,!;!;!;' + effectFlags(i);
  });
}

const FXDATA = buildFxdata();

// ============================================================================
// Default presets
// EXTENSION: Add more presets here. Keys are string IDs. Include `ql` for
// quick-load label (shown in preset bar). Omit `ql` for presets that only
// appear in the full preset list.
// ============================================================================
const DEFAULT_PRESETS = {
  "1": { n: "Warm White", ql: "Warm", on: true, bri: 255,
    seg: [{ col: [[255,180,100],[0,0,0],[0,0,0]], fx: 0, sx: 128, ix: 128, pal: 0 }] },
  "2": { n: "Party Mode", ql: "Party", on: true, bri: 200,
    seg: [{ col: [[255,0,100],[0,255,50],[0,0,255]], fx: 68, sx: 200, ix: 200, pal: 6 }] },
  "3": { n: "Chill Aurora", ql: "Chill", on: true, bri: 150,
    seg: [{ col: [[0,255,200],[80,0,255],[0,0,0]], fx: 38, sx: 80, ix: 180, pal: 50 }] },
  "4": { n: "Fire", on: true, bri: 220,
    seg: [{ col: [[255,80,0],[255,30,0],[0,0,0]], fx: 66, sx: 160, ix: 200, pal: 35 }] },
  "5": { n: "Ocean Breeze", on: true, bri: 180,
    seg: [{ col: [[0,100,255],[0,200,180],[0,0,0]], fx: 101, sx: 100, ix: 128, pal: 9 }] },
  "6": { n: "Rainbow Cycle", ql: "Rainbow", on: true, bri: 200,
    seg: [{ col: [[255,0,0],[0,255,0],[0,0,255]], fx: 9, sx: 128, ix: 128, pal: 11 }] },
  "7": { n: "Candle Light", on: true, bri: 160,
    seg: [{ col: [[255,147,41],[0,0,0],[0,0,0]], fx: 88, sx: 96, ix: 224, pal: 0 }] },
  "8": { n: "Night Light", on: true, bri: 40,
    seg: [{ col: [[255,120,0],[0,0,0],[0,0,0]], fx: 0, sx: 128, ix: 128, pal: 0 }] },
};

// ============================================================================
// Segment factory — creates a well-formed segment object
// EXTENSION: Adjust default segment properties here when adding new
// segment-level features (e.g. grouping, spacing, mirror).
// ============================================================================
function createSegment(id, start, stop) {
  return {
    id, start, stop, len: stop - start, grp: 1, spc: 0, of: 0,
    on: true, frz: false, bri: 255, cct: 127, set: 0,
    col: [[255,160,0],[0,0,0],[0,0,0]],
    fx: 0, sx: 128, ix: 128, pal: 0,
    c1: 128, c2: 128, c3: 16,
    sel: true, rev: false, mi: false,
    o1: false, o2: false, o3: false,
    si: 0, m12: 0,
  };
}

// ============================================================================
// State management
// ============================================================================
function getDefaultState() {
  return {
    state: {
      on: true, bri: 128, transition: 7, ps: -1, pl: -1,
      nl: { on: false, dur: 60, mode: 1, tbri: 0, rem: -1 },
      udpn: { send: false, recv: true, sgrp: 1, rgrp: 1, pxl: false },
      lor: 0, mainseg: 0,
      seg: [createSegment(0, 0, LED_COUNT)],
    },
    info: {
      ver: "0.15.0-b6", vid: 2407260,
      leds: {
        count: LED_COUNT, pwr: 0, fps: 42, maxpwr: 850, maxseg: 32,
        seglc: [1], lc: 1, rgbw: false, wv: 0, cct: 0,
        pin: [2], matrix: null,
      },
      str: false, name: "WLED-Simulator", udpport: 21324,
      live: false, liveseg: -1, lm: "", lip: "",
      ws: 0, fxcount: EFFECTS.length, palcount: PALETTES.length,
      cpal: {}, maps: [],
      wifi: { bssid: "AA:BB:CC:DD:EE:FF", rssi: -45, signal: 78, channel: 6 },
      fs: { u: 16384, t: 65536, pmt: 0 },
      ndc: 0, arch: "esp32", core: "v4.4.7", lwip: 0,
      freeheap: 137216, uptime: 0, time: "12:00",
      opt: 119, brand: "WLED", product: "FOSS",
      mac: "aabbccddeeff", ip: "0.0.0.0",
      // AudioReactive usermod — present when AUDIO=1
      ...(AUDIO_ON ? { u: { AudioReactive: { on: true } } } : {}),
    },
  };
}

let deviceState;
let presets;
let savePending = false;
let saveTimer   = null;

function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const saved = JSON.parse(raw);
    deviceState = saved.deviceState || getDefaultState();
    presets     = saved.presets     || { ...DEFAULT_PRESETS };
    // Ensure LED count matches config
    deviceState.info.leds.count = LED_COUNT;
    // Ensure AudioReactive usermod presence matches config
    if (AUDIO_ON) {
      deviceState.info.u = deviceState.info.u || {};
      deviceState.info.u.AudioReactive = { on: true };
    } else {
      if (deviceState.info.u) delete deviceState.info.u.AudioReactive;
    }
  } catch {
    deviceState = getDefaultState();
    presets     = { ...DEFAULT_PRESETS };
  }
}

function saveState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify({ deviceState, presets }, null, 2));
  } catch { /* best-effort */ }
}

// Debounced save — coalesces rapid state changes into a single write
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveState();
  }, SAVE_INTERVAL_MS);
}

function refreshInfo() {
  const info = deviceState.info;
  info.uptime = Math.floor((Date.now() - startTime) / 1000);
  info.time = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });
  info.freeheap = 120000 + Math.floor(Math.random() * 30000);
  info.ws = wsClients.size;
  // LED power estimate across all segments
  const bri = deviceState.state.on ? deviceState.state.bri : 0;
  let totalLeds = 0;
  for (const seg of deviceState.state.seg) {
    if (seg.on) totalLeds += (seg.stop - seg.start);
  }
  info.leds.pwr = Math.floor(bri * totalLeds * 0.06);
  info.leds.fps = 30 + Math.floor(Math.random() * 20);
  info.leds.seglc = deviceState.state.seg.map(() => 1);
}

// ============================================================================
// Audio Reactive simulation
//
// Generates fake but believable audio data: a volume envelope, 16-bin FFT,
// and a beat flag. Runs only when AUDIO=1.
//
// EXTENSION: Replace generateAudioFrame() to feed real audio data from a
// microphone or audio file via Web Audio API on the client, or pipe PCM
// data into the server via stdin.
// ============================================================================
let audioFrame = { vol: 0, fft: new Array(16).fill(0), beat: false };
let audioPhase = 0;

function generateAudioFrame() {
  audioPhase += 0.07;
  // Envelope: slow sine modulated by faster noise
  const envelope = Math.max(0, Math.sin(audioPhase * 0.3) * 0.6 + 0.4);
  const noise    = () => Math.random() * 0.3;
  audioFrame.vol  = Math.min(255, Math.floor((envelope + noise()) * 255));
  // FFT: 16 bins, bass-heavy curve with envelope modulation
  for (let i = 0; i < 16; i++) {
    const bassCurve = Math.max(0, 1 - i * 0.06);
    const bin = envelope * bassCurve * (0.5 + Math.random() * 0.5);
    audioFrame.fft[i] = Math.min(255, Math.floor(bin * 255));
  }
  // Beat: trigger on envelope peaks
  audioFrame.beat = envelope > 0.85 && Math.random() > 0.6;
}

// ============================================================================
// Night-light countdown
// ============================================================================
let nlStartTime = 0;

function tickNightLight() {
  const nl = deviceState.state.nl;
  if (!nl.on) { nl.rem = -1; return; }
  if (nlStartTime === 0) nlStartTime = Date.now();
  const elapsedMin = (Date.now() - nlStartTime) / 60000;
  nl.rem = Math.max(0, Math.round(nl.dur - elapsedMin));
  if (nl.rem <= 0) {
    // Night-light expired: apply target brightness, turn off NL
    nl.on  = false;
    nl.rem = -1;
    nlStartTime = 0;
    deviceState.state.bri = nl.tbri;
    if (nl.tbri === 0) deviceState.state.on = false;
    wsBroadcast(JSON.stringify({ state: deviceState.state, info: deviceState.info }));
  }
}

// ============================================================================
// Command processing (POST /json/si or WebSocket text frames)
//
// Handles: on, bri, transition, ps, psave, pdel, pl, nl, seg (multi-segment)
//
// EXTENSION: To support new command keys, add a handler in the conditional
// chain below. Follow the pattern: read from `cmd`, mutate `deviceState.state`,
// then the broadcast at the end pushes the change to all WS clients.
// ============================================================================
function applyCommand(cmd) {
  const s = deviceState.state;

  if ('on'  in cmd) s.on  = !!cmd.on;
  if ('bri' in cmd) s.bri = Math.max(0, Math.min(255, cmd.bri));
  if ('transition' in cmd) s.transition = Math.max(0, Math.min(255, cmd.transition));

  // Preset load
  if ('ps' in cmd) {
    s.ps = cmd.ps;
    const p = presets[String(cmd.ps)];
    if (p) applyPreset(p);
  }

  // Preset save
  if ('psave' in cmd) {
    const id = String(cmd.psave);
    const name = cmd.n || ('Preset ' + id);
    presets[id] = {
      n: name,
      ...(cmd.ql ? { ql: cmd.ql } : {}),
      on: s.on, bri: s.bri, transition: s.transition,
      seg: s.seg.map(seg => ({
        col: seg.col.map(c => [...c]),
        fx: seg.fx, sx: seg.sx, ix: seg.ix, pal: seg.pal,
        c1: seg.c1, c2: seg.c2, c3: seg.c3,
        o1: seg.o1, o2: seg.o2, o3: seg.o3,
      })),
    };
  }

  // Preset delete
  if ('pdel' in cmd) {
    delete presets[String(cmd.pdel)];
  }

  // Playlist
  if ('pl' in cmd) s.pl = cmd.pl;

  // Night-light
  if (cmd.nl && typeof cmd.nl === 'object') {
    const wasOn = s.nl.on;
    for (const k of Object.keys(cmd.nl)) s.nl[k] = cmd.nl[k];
    // Reset countdown when toggled on
    if (s.nl.on && !wasOn) nlStartTime = Date.now();
    if (!s.nl.on) { nlStartTime = 0; s.nl.rem = -1; }
  }

  // UDP sync
  if (cmd.udpn && typeof cmd.udpn === 'object') {
    for (const k of Object.keys(cmd.udpn)) s.udpn[k] = cmd.udpn[k];
  }

  // Segment commands — supports array of segments or single object
  if (cmd.seg) {
    const incoming = Array.isArray(cmd.seg) ? cmd.seg : [cmd.seg];
    for (const segCmd of incoming) {
      // Find target segment by id, default to first
      const targetId = ('id' in segCmd) ? segCmd.id : 0;
      let target = s.seg.find(seg => seg.id === targetId);
      if (!target) {
        // Create new segment if id doesn't exist and start/stop provided
        if ('start' in segCmd && 'stop' in segCmd) {
          target = createSegment(targetId, segCmd.start, segCmd.stop);
          s.seg.push(target);
        } else {
          target = s.seg[0]; // fallback
        }
      }
      for (const k of Object.keys(segCmd)) {
        if (k === 'id') continue;
        if (k === 'col' && Array.isArray(segCmd.col)) {
          // Empty array means "no change" for that slot (WLED protocol)
          segCmd.col.forEach((c, i) => { if (Array.isArray(c) && c.length > 0) target.col[i] = [...c]; });
        } else {
          target[k] = segCmd[k];
        }
      }
      // Keep len in sync
      target.len = target.stop - target.start;
    }

    // Remove segments where stop <= start (deleted)
    s.seg = s.seg.filter(seg => seg.stop > seg.start);
    if (s.seg.length === 0) s.seg = [createSegment(0, 0, LED_COUNT)];
  }

  scheduleSave();
  refreshInfo();
  wsBroadcast(JSON.stringify({ state: deviceState.state, info: deviceState.info }));
  udpNotify();
}

function applyPreset(p) {
  const s = deviceState.state;
  if ('on'  in p) s.on  = p.on;
  if ('bri' in p) s.bri = p.bri;
  if ('transition' in p) s.transition = p.transition;
  if (p.seg) {
    p.seg.forEach((src, i) => {
      const tgt = s.seg[i] || createSegment(i, 0, LED_COUNT);
      if (!s.seg[i]) s.seg[i] = tgt;
      for (const k of Object.keys(src)) {
        if (k === 'col' && Array.isArray(src.col)) {
          src.col.forEach((c, ci) => { if (Array.isArray(c) && c.length > 0) tgt.col[ci] = [...c]; });
        } else {
          tgt[k] = src[k];
        }
      }
    });
  }
}

// ============================================================================
// HTTP request body reader (with 64 KB size limit)
// ============================================================================
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 65536) { req.destroy(); reject(new Error('Body too large')); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString()));
    req.on('error', reject);
  });
}

// ============================================================================
// API route handler
//
// EXTENSION: Add new routes by inserting a new `if (p === '/json/...')` block.
// Follow the existing pattern: parse, respond, log.
// ============================================================================
async function handleAPI(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  // GET /json/si — combined state + info
  if (p === '/json/si' && req.method === 'GET') {
    refreshInfo();
    const body = { state: deviceState.state, info: deviceState.info };
    res.writeHead(200);
    res.end(JSON.stringify(body));
    log('GET', p, 200);
    return;
  }

  // POST /json/si — apply command, return updated state
  if (p === '/json/si' && req.method === 'POST') {
    const raw = await readBody(req);
    try { applyCommand(JSON.parse(raw)); } catch { /* ignore malformed */ }
    const body = { state: deviceState.state, info: deviceState.info };
    res.writeHead(200);
    res.end(JSON.stringify(body));
    log('POST', p, 200);
    return;
  }

  // POST /json/state — apply command, return updated state
  if (p === '/json/state' && req.method === 'POST') {
    const raw = await readBody(req);
    try { applyCommand(JSON.parse(raw)); } catch { /* ignore malformed */ }
    res.writeHead(200);
    res.end(JSON.stringify(deviceState.state));
    log('POST', p, 200);
    return;
  }

  // GET /json/state
  if (p === '/json/state') {
    res.writeHead(200);
    res.end(JSON.stringify(deviceState.state));
    log('GET', p, 200);
    return;
  }

  // GET /json/info
  if (p === '/json/info') {
    refreshInfo();
    res.writeHead(200);
    res.end(JSON.stringify(deviceState.info));
    log('GET', p, 200);
    return;
  }

  // GET /json/eff (alias: /json/effects)
  if (p === '/json/eff' || p === '/json/effects') {
    res.writeHead(200);
    res.end(JSON.stringify(EFFECTS));
    log('GET', p, 200);
    return;
  }

  // GET /json/pal (alias: /json/palettes)
  if (p === '/json/pal' || p === '/json/palettes') {
    res.writeHead(200);
    res.end(JSON.stringify(PALETTES));
    log('GET', p, 200);
    return;
  }

  // GET /json/fxdata
  if (p === '/json/fxdata') {
    res.writeHead(200);
    res.end(JSON.stringify(FXDATA));
    log('GET', p, 200);
    return;
  }

  // GET /presets.json
  if (p === '/presets.json') {
    res.writeHead(200);
    res.end(JSON.stringify(presets));
    log('GET', p, 200);
    return;
  }

  // GET /json/palx — palette color data for gradient previews
  // Palettes 2-5 are derived from current segment colors (Color 1/2/3).
  if (p === '/json/palx') {
    const seg0 = deviceState.state.seg && deviceState.state.seg[0];
    const cols = (seg0 && seg0.col) ? seg0.col : [];
    const c0 = (cols[0] && cols[0].length >= 3) ? cols[0] : [255, 160, 0];
    const c1 = (cols[1] && cols[1].length >= 3) ? cols[1] : [0, 0, 0];
    const c2 = (cols[2] && cols[2].length >= 3) ? cols[2] : [0, 0, 0];
    const dynPalx = Object.assign({}, PALX_DATA, {
      2: [0, c0[0],c0[1],c0[2], 255, c0[0],c0[1],c0[2]],                                                   // * Color 1: solid
      3: [0, c0[0],c0[1],c0[2], 128, c1[0],c1[1],c1[2], 255, c1[0],c1[1],c1[2]],                           // * Colors 1&2
      4: [0, c0[0],c0[1],c0[2], 128, c1[0],c1[1],c1[2], 255, c2[0],c2[1],c2[2]],                           // * Color Gradient
      5: [0, c0[0],c0[1],c0[2], 85,  c1[0],c1[1],c1[2], 170, c2[0],c2[1],c2[2], 255, c1[0],c1[1],c1[2]],  // * Colors Only
    });
    res.writeHead(200);
    res.end(JSON.stringify({ p: dynPalx }));
    log('GET', p, 200);
    return;
  }

  // GET /json/net — network info (stub)
  if (p === '/json/net') {
    res.writeHead(200);
    res.end(JSON.stringify({ if: deviceState.info.ip }));
    log('GET', p, 200);
    return;
  }

  // GET /json/nodes — real network node discovery
  if (p === '/json/nodes') {
    pruneNodes();
    const selfIP = deviceState.info.ip || '127.0.0.1';
    const nodeList = [
      { name: deviceState.info.name || 'WLED', ip: selfIP, type: 32, vid: 2500000 },
      ...Array.from(discoveredNodes.values()),
    ];
    res.writeHead(200);
    res.end(JSON.stringify({ nodes: nodeList }));
    log('GET', p, 200);
    return;
  }

  // POST /api/push-state — proxy current WLED state to a specific device via HTTP.
  // SSRF protection: only IPs present in discoveredNodes are permitted.
  if (p === '/api/push-state' && req.method === 'POST') {
    const raw = await readBody(req);
    let targetIP;
    try { targetIP = JSON.parse(raw).ip; } catch {
      res.writeHead(400); res.end(JSON.stringify({ error: 'bad request' })); return;
    }
    if (!targetIP || !discoveredNodes.has(targetIP)) {
      res.writeHead(403); res.end(JSON.stringify({ error: 'IP not in discovered nodes' })); return;
    }
    const seg = deviceState.state.seg[0] || {};
    const stateCmd = JSON.stringify({
      on: deviceState.state.on,
      bri: deviceState.state.bri,
      seg: [{
        col: (seg.col || []).map(c => Array.isArray(c) ? [...c] : [0,0,0]),
        fx: seg.fx || 0, sx: seg.sx || 128, ix: seg.ix || 128, pal: seg.pal || 0,
      }],
    });
    const pushReq = http.request({
      hostname: targetIP, port: 80, path: '/json/state', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(stateCmd) },
      timeout: 3000,
    }, (pushRes) => {
      pushRes.resume(); // drain
      try { res.writeHead(200); res.end(JSON.stringify({ ok: true, ip: targetIP })); } catch {}
    });
    pushReq.on('timeout', () => { pushReq.destroy(); });
    pushReq.on('error', (err) => {
      try { res.writeHead(502); res.end(JSON.stringify({ error: err.message })); } catch {}
    });
    pushReq.write(stateCmd);
    pushReq.end();
    log('POST', '/api/push-state → ' + targetIP, 200);
    return;
  }

  // POST /api/push-state OPTIONS pre-flight
  if (p === '/api/push-state' && req.method === 'OPTIONS') {
    res.writeHead(204); res.end(); return;
  }

  // GET /json — combined state + info (same as /json/si)
  if (p === '/json' && req.method === 'GET') {
    refreshInfo();
    const body = { state: deviceState.state, info: deviceState.info };
    res.writeHead(200);
    res.end(JSON.stringify(body));
    log('GET', p, 200);
    return;
  }

  // POST /json — generic command endpoint
  if (p === '/json' && req.method === 'POST') {
    const raw = await readBody(req);
    try { applyCommand(JSON.parse(raw)); } catch { /* ignore */ }
    refreshInfo();
    res.writeHead(200);
    res.end(JSON.stringify({ state: deviceState.state, info: deviceState.info }));
    log('POST', p, 200);
    return;
  }

  // GET /json/live — liveview LED pixel data (JSON fallback)
  if (p === '/json/live') {
    if (LIVEVIEW_ON) {
      const pixels = generateLiveviewPixels();
      res.writeHead(200);
      res.end(JSON.stringify({ leds: pixels, n: pixels.length / 3 }));
    } else {
      res.writeHead(200);
      res.end(JSON.stringify({ leds: [], n: 0 }));
    }
    log('GET', p, 200);
    return;
  }

  // POST /reset — simulated device reboot
  if (p === '/reset' && req.method === 'POST') {
    res.writeHead(200);
    res.end(JSON.stringify({ success: true }));
    log('POST', p, 200);
    return;
  }

  // GET /settings — redirect to shell settings page
  if (p === '/settings') {
    res.writeHead(302, { Location: '/app/shell.htm#settings' });
    res.end();
    return;
  }

  // Settings sub-page redirects (simulator serves legacy pages from /data)
  if (p.startsWith('/settings/')) {
    const sub = p.replace('/settings/', 'settings_');
    res.writeHead(302, { Location: '/' + sub + '.htm' });
    res.end();
    return;
  }

  // GET /json/cfg — full device configuration (stub for settings pages)
  if (p === '/json/cfg') {
    const cfg = {
      rev: [0, 15, 0],
      vid: deviceState.info.vid || 2407260,
      id: { mdns: deviceState.info.name || 'wled-sim', name: deviceState.info.name || 'WLED-Simulator', inv: '' },
      nw: { ins: [{ ssid: 'SimulatedNetwork', pskl: 8, ip: [0,0,0,0], gw: [0,0,0,0], sn: [255,255,255,0] }] },
      ap: { ssid: 'WLED-AP', pskl: 0, chan: 1, hide: 0, behav: 0 },
      wifi: { sleep: false },
      hw: {
        led: { total: LED_COUNT, maxpwr: 850, ledma: 55, rgbwm: 0,
          ins: [{ start: 0, len: LED_COUNT, pin: [2], type: 22, order: 0, rev: false, skip: 0 }]
        },
        com: [], btn: { max: 4, ins: [] }, ir: { pin: -1, type: 0 },
        relay: { pin: -1, rev: false },
      },
      light: { scale_bri: 100, pal_mode: 0, gc: { bri: 1.0, col: 2.8, val: 1.0 }, tr: { mode: true, dur: 7, pal: 0 } },
      def: { ps: 0, on: true, bri: 128 },
      if: {
        sync: { port0: 21324, port1: 65506, recv: { bri: true, col: true, fx: true, grp: 1, seg: false, sb: false },
          send: { dir: false, btn: false, va: false, hue: false, grp: 1, ret: 0 }
        },
        nf: { on: false, host: '' }, mqtt: { en: false }, hue: { en: false }
      },
      ol: { clock: 0, cntdwn: 0 },
      timers: { cntdwn: {}, ins: [] },
      ota: { lock: false, aota: true },
      um: {},
    };
    res.writeHead(200);
    res.end(JSON.stringify(cfg));
    log('GET', p, 200);
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not found' }));
  log(req.method, p, 404);
}

// ============================================================================
// Liveview — simulated LED pixel data
//
// Generates an array of [R,G,B] values for each LED based on current effect
// color. In a real device this is the actual framebuffer; here we approximate.
//
// Per-effect LED strip simulation; returns a flat [R,G,B,...] array.
// ============================================================================

function hsvToRgb(h, s, v) {
  // h: 0-360, s: 0-1, v: 0-1 → [r, g, b] 0-255
  h = ((h % 360) + 360) % 360;
  const i = Math.floor(h / 60) % 6;
  const f = h / 60 - Math.floor(h / 60);
  const p = v * (1 - s), q = v * (1 - f * s), t2 = v * (1 - (1 - f) * s);
  let r, g, b;
  switch (i) {
    case 0: r=v; g=t2; b=p; break;
    case 1: r=q; g=v;  b=p; break;
    case 2: r=p; g=v;  b=t2; break;
    case 3: r=p; g=q;  b=v; break;
    case 4: r=t2; g=p; b=v; break;
    default: r=v; g=p; b=q;
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

function generateLiveviewPixels() {
  const s     = deviceState.state;
  const count = deviceState.info.leds.count;
  const bri   = s.on ? s.bri / 255 : 0;
  const seg   = s.seg[0];

  if (!seg || bri === 0) return new Array(count * 3).fill(0);

  const fx   = seg.fx  || 0;
  const col  = (seg.col && seg.col[0]) || [255, 160, 0];
  const col2 = (seg.col && seg.col[1]) || [0, 0, 80];
  const spd  = (seg.sx !== undefined ? seg.sx : 128) / 255;
  const intv = (seg.ix !== undefined ? seg.ix : 128) / 255;
  const t    = Date.now() / 1000;
  const pixels = [];

  function push(r, g, b) {
    pixels.push(
      clamp(Math.round(r * bri), 0, 255),
      clamp(Math.round(g * bri), 0, 255),
      clamp(Math.round(b * bri), 0, 255)
    );
  }

  // ── Stable per-pixel seeds (seeded from LED index, not Math.random) ──
  // Used for twinkle/sparkle/rain/fireworks effects so they stay coherent
  // across frames instead of flickering randomly.
  const seeds = new Float32Array(count);
  const seeds2 = new Float32Array(count);
  for (let si = 0; si < count; si++) {
    // Two independent hashes per pixel
    seeds[si]  = ((si * 2654435761) >>> 0) / 4294967296; // 0..1
    seeds2[si] = ((si * 340573321 + 7) >>> 0) / 4294967296;
  }

  // Helper: deterministic per-pixel noise that varies smoothly with time
  function pnoise(idx, freq) {
    return Math.sin(seeds[idx] * 6283.185 + t * freq) * 0.5 + 0.5;
  }

  // Helper: mix two colors
  function mixC(a, b, m) {
    return [lerp(a[0],b[0],m), lerp(a[1],b[1],m), lerp(a[2],b[2],m)];
  }

  // col3 for tri-color effects
  const col3 = (seg.col && seg.col[2]) || [0, 0, 255];

  for (let i = 0; i < count; i++) {
    const pos = count > 1 ? i / (count - 1) : 0;
    let r = 0, g = 0, b = 0;

    switch (fx) {
      // ── Basics ───────────────────────────────────────────────────────────
      case 0: { // Solid
        [r, g, b] = col; break;
      }
      case 1: { // Blink
        const on = Math.sin(t * spd * 12) > 0;
        [r, g, b] = on ? col : [0, 0, 0]; break;
      }
      case 2: { // Breathe
        const amp = 0.5 + 0.5 * Math.sin(t * spd * 3);
        r = col[0] * amp; g = col[1] * amp; b = col[2] * amp; break;
      }
      case 3: { // Wipe
        const head = (t * spd * 0.5) % 1;
        [r, g, b] = pos <= head ? col : [0, 0, 0]; break;
      }
      case 4: { // Wipe Random
        const head = (t * spd * 0.5) % 1;
        const h4 = (Math.floor(t * spd * 0.5) * 137) % 360;
        [r, g, b] = pos <= head ? hsvToRgb(h4, 1, 1) : [0, 0, 0]; break;
      }
      case 5: { // Random Colors
        const bucket = Math.floor(pos * 30);
        const ht = (bucket * 137 + Math.floor(t * spd * 0.5) * 41) % 360;
        [r, g, b] = hsvToRgb(ht, 1, 1); break;
      }
      case 6: { // Sweep
        const sw = Math.abs(((t * spd * 0.4) % 2) - 1); // 0→1→0
        [r, g, b] = pos <= sw ? col : [0, 0, 0]; break;
      }
      case 7: { // Dynamic — random segments change color
        const seg7 = Math.floor(pos * (4 + intv * 12));
        const hue7 = ((seg7 * 97 + Math.floor(t * spd * 2) * 53) % 360);
        [r, g, b] = hsvToRgb(hue7, 0.9, 0.8 + 0.2 * pnoise(i, 1)); break;
      }
      case 8: { // Colorloop
        [r, g, b] = hsvToRgb((t * spd * 60) % 360, 1, 1); break;
      }
      case 9: { // Rainbow
        [r, g, b] = hsvToRgb(((pos + t * spd * 0.3) % 1) * 360, 1, 1); break;
      }

      // ── Scan / Scanner ───────────────────────────────────────────────────
      case 10:  // Scan
      case 11:  // Dual Scan
      case 40:  // Scanner
      case 60: { // Scanner Dual
        const scanHead = (Math.sin(t * spd * Math.PI) + 1) / 2;
        const dual = (fx === 11 || fx === 60);
        const d = dual
          ? Math.min(Math.abs(pos - scanHead), Math.abs(pos - (1 - scanHead)))
          : Math.abs(pos - scanHead);
        const trailLen = 0.10 + intv * 0.15;
        const lit = Math.max(0, 1 - d / trailLen);
        r = col[0] * lit; g = col[1] * lit; b = col[2] * lit; break;
      }

      // ── Fade ─────────────────────────────────────────────────────────────
      case 12: { // Fade
        const fade = (Math.sin(t * spd * Math.PI) + 1) / 2;
        r = lerp(col[0], col2[0], fade);
        g = lerp(col[1], col2[1], fade);
        b = lerp(col[2], col2[2], fade); break;
      }

      // ── Theater variants ─────────────────────────────────────────────────
      case 13: { // Theater Chase
        const off = Math.floor(t * spd * 5) % 3;
        [r, g, b] = (i % 3 === off) ? col : [0, 0, 0]; break;
      }
      case 14: { // Theater Rainbow
        const off = Math.floor(t * spd * 5) % 3;
        [r, g, b] = (i % 3 === off)
          ? hsvToRgb((pos * 360 + t * spd * 30) % 360, 1, 1)
          : [0, 0, 0]; break;
      }

      // ── Running ──────────────────────────────────────────────────────────
      case 15: { // Running
        const wave = ((pos - t * spd * 0.4) % 0.2 + 0.2) % 0.2;
        [r, g, b] = wave < 0.1 ? col : col2; break;
      }
      case 52: { // Running Dual — two colored segments running opposite dirs
        const w52a = ((pos - t * spd * 0.3) % 0.25 + 0.25) % 0.25;
        const w52b = ((pos + t * spd * 0.3) % 0.25 + 0.25) % 0.25;
        if (w52a < 0.12) [r,g,b] = col;
        else if (w52b < 0.12) [r,g,b] = col2;
        break;
      }

      // ── Saw ──────────────────────────────────────────────────────────────
      case 16: { // Saw — sawtooth wave
        const saw = ((pos - t * spd * 0.5) % 0.15 + 0.15) % 0.15 / 0.15;
        r = col[0] * saw; g = col[1] * saw; b = col[2] * saw; break;
      }

      // ── Twinkle / Sparkle variants ───────────────────────────────────────
      case 17: { // Twinkle — random LEDs light up and fade
        const phase17 = (seeds[i] * 6.28 + t * spd * 3);
        const tw = Math.max(0, Math.sin(phase17));
        r = col[0] * tw; g = col[1] * tw; b = col[2] * tw; break;
      }
      case 20: { // Sparkle
        r = col[0]; g = col[1]; b = col[2];
        if (Math.random() < intv * 0.05) { r = 230; g = 230; b = 230; }
        break;
      }
      case 21: { // Sparkle Dark
        [r, g, b] = Math.random() < intv * 0.05 ? col : [0, 0, 0]; break;
      }
      case 22: { // Sparkle+
        r = col[0]; g = col[1]; b = col[2];
        if (Math.random() < (0.05 + intv * 0.1)) { r = 255; g = 255; b = 255; }
        break;
      }
      case 49: { // Fairy — gentle twinkling in color
        const f49 = pnoise(i, spd * 4) * pnoise(i, spd * 1.7);
        r = col[0] * f49; g = col[1] * f49; b = col[2] * f49; break;
      }
      case 51: { // Fairytwinkle — fairy with occasional bright whites
        const f51 = pnoise(i, spd * 3);
        r = col[0] * f51; g = col[1] * f51; b = col[2] * f51;
        if (f51 > 0.92) { r = 255; g = 255; b = 255; }
        break;
      }
      case 74: { // Colortwinkles — colored twinkling using palette colors
        const tw74 = pnoise(i, spd * 2.5);
        const h74 = (seeds[i] * 360 + t * spd * 10) % 360;
        const [tr, tg, tb] = hsvToRgb(h74, 0.8, tw74);
        r = tr; g = tg; b = tb; break;
      }
      case 80: { // Twinklefox — WLED's signature twinkle
        const tw80 = pnoise(i, spd * 2);
        const bright80 = tw80 * tw80; // quadratic for snappier twinkle
        const mc = mixC(col, col2, seeds[i]);
        r = mc[0] * bright80; g = mc[1] * bright80; b = mc[2] * bright80; break;
      }
      case 81: { // Twinklecat — twinklefox with darker gaps
        const tw81 = pnoise(i, spd * 2.2);
        const bright81 = Math.pow(tw81, 3); // cubic for sparser look
        r = col[0] * bright81; g = col[1] * bright81; b = col[2] * bright81; break;
      }
      case 106: { // Twinkleup — twinkle that fades up
        const phase106 = ((seeds[i] + t * spd * 0.3) % 1);
        const tw106 = phase106 < 0.3 ? phase106 / 0.3 : 0;
        r = col[0] * tw106; g = col[1] * tw106; b = col[2] * tw106; break;
      }

      // ── Dissolve ─────────────────────────────────────────────────────────
      case 18: { // Dissolve — random pixels switch from col2 to col
        const thresh18 = (t * spd * 0.3) % 1;
        [r, g, b] = seeds[i] < thresh18 ? col : col2; break;
      }
      case 19: { // Dissolve Random
        const thresh19 = (t * spd * 0.3) % 1;
        if (seeds[i] < thresh19) {
          const h19 = (seeds[i] * 360 + Math.floor(t * spd * 0.3) * 137) % 360;
          [r, g, b] = hsvToRgb(h19, 1, 1);
        }
        break;
      }

      // ── Strobe variants ──────────────────────────────────────────────────
      case 23: { // Strobe
        const strobe = (t * spd * 20 % 1) < 0.08;
        [r, g, b] = strobe ? col : [0, 0, 0]; break;
      }
      case 24: { // Strobe Rainbow
        const s24on = (t * spd * 18 % 1) < 0.08;
        [r, g, b] = s24on ? hsvToRgb((t * 60) % 360, 1, 1) : [0, 0, 0]; break;
      }
      case 25: { // Strobe Mega
        const mega = (t * spd * 15 % 1) < 0.10;
        [r, g, b] = mega ? [255, 255, 255] : [0, 0, 0]; break;
      }
      case 26: { // Blink Rainbow — full strip blinks through rainbow
        const on26 = Math.sin(t * spd * 8) > 0;
        [r, g, b] = on26 ? hsvToRgb((Math.floor(t * spd * 4) * 60) % 360, 1, 1) : [0, 0, 0]; break;
      }

      // ── Chase variants ───────────────────────────────────────────────────
      case 27: { // Android — single pixel chase with trailing glow
        const h27 = (t * spd * 0.5) % 1;
        const d27 = Math.abs(pos - h27);
        const w27 = 0.03 + intv * 0.07;
        if (d27 < w27) {
          const g27 = 1 - d27 / w27;
          r = 0; g = 200 * g27; b = 100 * g27;
        }
        break;
      }
      case 28: { // Chase — colored segment chasing
        const cPos = ((pos - t * spd * 0.4) % 0.25 + 0.25) % 0.25;
        [r, g, b] = cPos < 0.08 ? col : col2; break;
      }
      case 29: { // Chase Random — chase with random chase color
        const cPos29 = ((pos - t * spd * 0.4) % 0.25 + 0.25) % 0.25;
        if (cPos29 < 0.08) {
          const h29 = (Math.floor((pos - t * spd * 0.4) / 0.25) * 137) % 360;
          [r, g, b] = hsvToRgb(h29, 1, 1);
        } else { [r, g, b] = col2; }
        break;
      }
      case 30: { // Chase Rainbow
        const cPos30 = ((pos - t * spd * 0.4) % 0.25 + 0.25) % 0.25;
        if (cPos30 < 0.08) [r, g, b] = hsvToRgb((pos * 360 + t * 30) % 360, 1, 1);
        else [r, g, b] = col2;
        break;
      }
      case 31: { // Chase Flash — chase with white flash at head
        const cp31 = ((pos - t * spd * 0.4) % 0.2 + 0.2) % 0.2;
        if (cp31 < 0.03) [r, g, b] = [255, 255, 255];
        else if (cp31 < 0.08) [r, g, b] = col;
        else [r, g, b] = col2;
        break;
      }
      case 32: { // Chase Flash Random
        const cp32 = ((pos - t * spd * 0.4) % 0.2 + 0.2) % 0.2;
        if (cp32 < 0.03) [r, g, b] = [255, 255, 255];
        else if (cp32 < 0.08) {
          const h32 = (Math.floor((pos - t * spd * 0.4) / 0.2) * 97) % 360;
          [r, g, b] = hsvToRgb(h32, 1, 1);
        }
        break;
      }
      case 33: { // Rainbow Runner — rainbow chase dot on black
        const rr = ((t * spd * 0.5) % 1);
        const d33 = Math.abs(pos - rr);
        if (d33 < 0.05 + intv * 0.05) {
          const glow33 = 1 - d33 / (0.05 + intv * 0.05);
          [r, g, b] = hsvToRgb((t * 120) % 360, 1, glow33);
        }
        break;
      }
      case 37: { // Chase 2
        const cp37 = ((pos - t * spd * 0.35) % 0.2 + 0.2) % 0.2;
        [r, g, b] = cp37 < 0.1 ? col : col2; break;
      }
      case 54: { // Chase 3 — tri-color chase
        const seg54 = ((pos - t * spd * 0.3) % 0.3 + 0.3) % 0.3;
        if (seg54 < 0.1) [r, g, b] = col;
        else if (seg54 < 0.2) [r, g, b] = col2;
        else [r, g, b] = col3;
        break;
      }

      // ── Colorful / Traffic Light ─────────────────────────────────────────
      case 34: { // Colorful — static segments of color
        const seg34 = Math.floor(pos * 8) % 4;
        const colors34 = [[255,0,0],[0,255,0],[0,0,255],[255,255,0]];
        [r, g, b] = colors34[seg34]; break;
      }
      case 35: { // Traffic Light
        const phase35 = Math.floor(t * spd * 0.5) % 3;
        const colors35 = [[255,0,0],[255,200,0],[0,255,0]];
        [r, g, b] = colors35[phase35]; break;
      }
      case 36: { // Sweep Random
        const sw36 = Math.abs(((t * spd * 0.4) % 2) - 1);
        if (pos <= sw36) {
          const h36 = (Math.floor(t * spd * 0.4) * 137) % 360;
          [r, g, b] = hsvToRgb(h36, 1, 1);
        }
        break;
      }

      // ── Aurora ───────────────────────────────────────────────────────────
      case 38: { // Aurora
        const aurora = 0.4 + 0.6 * ((Math.sin(pos * Math.PI * 5 + t * spd * 1.2) + 1) / 2);
        const hue = ((pos + t * spd * 0.08) % 1) * 180 + 100;
        [r, g, b] = hsvToRgb(hue, 0.85, aurora * (0.5 + intv * 0.5)); break;
      }

      // ── Stream ───────────────────────────────────────────────────────────
      case 39:  // Stream
      case 61: { // Stream 2 — flowing colors
        const s39 = Math.sin(pos * Math.PI * 3 - t * spd * 2) * 0.5 + 0.5;
        const mc39 = mixC(col, col2, s39);
        r = mc39[0]; g = mc39[1]; b = mc39[2]; break;
      }

      // ── Lighthouse ───────────────────────────────────────────────────────
      case 41: { // Lighthouse — rotating beam
        const angle41 = (t * spd * 0.5) % 1;
        const d41 = Math.abs(pos - angle41);
        const beam = Math.max(0, 1 - d41 / (0.05 + intv * 0.1));
        r = col[0] * beam; g = col[1] * beam; b = col[2] * beam; break;
      }

      // ── Fireworks ────────────────────────────────────────────────────────
      case 42: { // Fireworks — random bursts
        const burst = pnoise(i, spd * 5);
        const flash = burst > 0.85 ? (burst - 0.85) / 0.15 : 0;
        r = col[0] * flash; g = col[1] * flash; b = col[2] * flash; break;
      }
      case 89: { // Fireworks Starburst
        const center89 = ((t * spd * 0.3) % 1);
        const d89 = Math.abs(pos - center89);
        const expand89 = ((t * spd * 2) % 1) * 0.3;
        if (d89 < expand89) {
          const fade89 = 1 - (t * spd * 2 % 1);
          r = col[0] * fade89; g = col[1] * fade89; b = col[2] * fade89;
        }
        break;
      }
      case 90: { // Fireworks 1D
        const spark = pnoise(i, spd * 8);
        if (spark > 0.9) {
          const bright90 = (spark - 0.9) / 0.1;
          r = col[0] * bright90; g = col[1] * bright90; b = col[2] * bright90;
        }
        break;
      }

      // ── Rain ─────────────────────────────────────────────────────────────
      case 43: { // Rain — falling droplets
        const drop = pnoise(i, spd * 6);
        const bright43 = drop > 0.8 ? (drop - 0.8) / 0.2 : 0;
        r = col[0] * bright43; g = col[1] * bright43; b = col[2] * bright43; break;
      }

      // ── Tetrix ───────────────────────────────────────────────────────────
      case 44: { // Tetrix — falling blocks stacking
        const stack44 = (t * spd * 0.2) % 1;
        const fall44 = 1 - ((t * spd * 2) % 1);
        if (pos > (1 - stack44)) [r, g, b] = col; // stacked
        else if (Math.abs(pos - fall44) < 0.02) [r, g, b] = col2; // falling piece
        break;
      }

      // ── Fire ─────────────────────────────────────────────────────────────
      case 45: { // Fire Flicker
        const flicker = (0.5 + 0.5 * Math.random()) * (0.6 + intv * 0.4) * (1 - pos * 0.4);
        r = col[0] * flicker; g = col[1] * flicker * 0.3; b = col[2] * flicker * 0.05; break;
      }
      case 66: { // Fire 2012
        const heat = clamp(
          (1 - pos) * (0.7 + 0.3 * Math.sin(pos * 12 + t * spd * 4)) + (Math.random() - 0.5) * 0.15,
          0, 1
        );
        r = clamp(Math.round(heat * 2 * 255), 0, 255);
        g = clamp(Math.round(Math.max(0, heat * 2 - 1) * 255), 0, 255);
        b = 0; break;
      }
      case 88: { // Candle
        const flick = 0.7 + 0.3 * Math.sin(t * 7 + pos * 4 + Math.random() * 0.5);
        r = col[0] * flick; g = col[1] * flick * 0.55; b = col[2] * flick * 0.05; break;
      }
      case 102: { // Candle Multi — each LED is its own candle
        const flick102 = 0.5 + 0.5 * Math.sin(t * (5 + seeds[i] * 8) + seeds2[i] * 6.28);
        r = 255 * flick102; g = 147 * flick102 * 0.7; b = 41 * flick102 * 0.1; break;
      }

      // ── Gradient / Loading ───────────────────────────────────────────────
      case 46: { // Gradient — smooth color gradient across strip
        const mc46 = mixC(col, col2, pos);
        r = mc46[0]; g = mc46[1]; b = mc46[2]; break;
      }
      case 47: { // Loading — spinning dot on a dim background
        const load = (t * spd * 0.6) % 1;
        const d47 = Math.abs(pos - load);
        const dim = 0.15;
        const bright47 = Math.max(dim, 1 - d47 / 0.08);
        r = col[0] * bright47; g = col[1] * bright47; b = col[2] * bright47; break;
      }

      // ── Bouncing / Rolling / Popcorn ─────────────────────────────────────
      case 48: { // Rolling Balls — multiple balls bouncing
        let lit48 = 0;
        for (let ball = 0; ball < 3; ball++) {
          const phase48 = t * spd * (2 + ball * 0.3) + ball * 2.1;
          const bp = Math.abs(Math.sin(phase48));
          if (Math.abs(pos - bp) < 0.03) lit48 = 1;
        }
        if (lit48) { r = col[0]; g = col[1]; b = col[2]; }
        break;
      }
      case 91: { // Bouncing Balls — gravity simulation
        let lit91 = 0;
        for (let ball = 0; ball < 3; ball++) {
          const period91 = 1.5 + ball * 0.4;
          const phase91 = ((t * spd * 0.5 + ball * 0.7) % period91) / period91;
          const height91 = 1 - 4 * (phase91 - 0.5) * (phase91 - 0.5); // parabola
          if (Math.abs(pos - clamp(height91, 0, 1)) < 0.03) lit91 = 1;
        }
        if (lit91) { r = col[0]; g = col[1]; b = col[2]; }
        break;
      }
      case 95: { // Popcorn — particles that pop up and fall
        const pop = pnoise(i, spd * 10);
        if (pop > 0.92) {
          r = col[0]; g = col[1]; b = col[2];
        }
        break;
      }

      // ── Two Dots / Oscillate ─────────────────────────────────────────────
      case 50: { // Two Dots — two colored dots bouncing
        const d50a = Math.abs(pos - (Math.sin(t * spd * 2) * 0.5 + 0.5));
        const d50b = Math.abs(pos - (Math.cos(t * spd * 2) * 0.5 + 0.5));
        if (d50a < 0.04) [r, g, b] = col;
        else if (d50b < 0.04) [r, g, b] = col2;
        break;
      }
      case 62: { // Oscillate — three segments oscillating
        const o1 = 0.3 + 0.2 * Math.sin(t * spd * 2);
        const o2 = 0.6 + 0.15 * Math.sin(t * spd * 2.5 + 1);
        if (pos < o1) [r, g, b] = col;
        else if (pos < o2) [r, g, b] = col2;
        else [r, g, b] = col3;
        break;
      }

      // ── Tri Wipe / Tri Fade ──────────────────────────────────────────────
      case 55: { // Tri Wipe — three colors wiping
        const phase55 = (t * spd * 0.3) % 3;
        const wipePos = phase55 % 1;
        if (phase55 < 1) [r,g,b] = pos < wipePos ? col : [0,0,0];
        else if (phase55 < 2) [r,g,b] = pos < wipePos ? col2 : col;
        else [r,g,b] = pos < wipePos ? col3 : col2;
        break;
      }
      case 56: { // Tri Fade — three colors fading
        const phase56 = (t * spd * 0.5) % 3;
        const fade56 = phase56 % 1;
        if (phase56 < 1) { const m = mixC(col, col2, fade56); r=m[0];g=m[1];b=m[2]; }
        else if (phase56 < 2) { const m = mixC(col2, col3, fade56); r=m[0];g=m[1];b=m[2]; }
        else { const m = mixC(col3, col, fade56); r=m[0];g=m[1];b=m[2]; }
        break;
      }

      // ── Lightning ────────────────────────────────────────────────────────
      case 57: { // Lightning — random bright flashes
        const flash57 = Math.random();
        if (flash57 > 0.97) { r = 255; g = 255; b = 255; }
        else if (flash57 > 0.95 && Math.abs(pos - 0.5) < 0.3) {
          r = 200; g = 200; b = 255;
        }
        break;
      }

      // ── ICU ──────────────────────────────────────────────────────────────
      case 58: { // ICU — two "eyes" looking around
        const eye1 = 0.3 + 0.15 * Math.sin(t * spd * 1.5);
        const eye2 = eye1 + 0.08;
        if (Math.abs(pos - eye1) < 0.015 || Math.abs(pos - eye2) < 0.015) {
          r = col[0]; g = col[1]; b = col[2];
        }
        break;
      }

      // ── Multi Comet ──────────────────────────────────────────────────────
      case 59: { // Multi Comet
        let lit59 = 0;
        for (let cm = 0; cm < 3; cm++) {
          const h59 = ((t * spd * (0.3 + cm * 0.15) + cm * 0.33) % 1.2) - 0.1;
          const d59 = h59 - pos;
          if (d59 >= 0 && d59 < 0.12) lit59 = Math.max(lit59, 1 - d59 / 0.12);
        }
        r = col[0] * lit59; g = col[1] * lit59; b = col[2] * lit59; break;
      }

      // ── Pride / Juggle ───────────────────────────────────────────────────
      case 63: { // Pride 2015 — flowing rainbow with varying brightness
        const p63 = Math.sin(pos * Math.PI * 6 + t * spd * 1.5) * 0.3;
        [r, g, b] = hsvToRgb(
          ((pos + p63 + t * spd * 0.06) % 1) * 360,
          0.9, 0.6 + 0.4 * Math.sin(pos * Math.PI * 3 + t * spd * 2)
        ); break;
      }
      case 64: { // Juggle — several colored dots bouncing independently
        let lit64 = [0, 0, 0];
        for (let j = 0; j < 8; j++) {
          const jp = (Math.sin(t * spd * (1 + j * 0.3) + j * 0.8) + 1) / 2;
          if (Math.abs(pos - jp) < 0.02) {
            const hj = (j * 45) % 360;
            const c = hsvToRgb(hj, 1, 1);
            lit64[0] = Math.min(255, lit64[0] + c[0]);
            lit64[1] = Math.min(255, lit64[1] + c[1]);
            lit64[2] = Math.min(255, lit64[2] + c[2]);
          }
        }
        [r, g, b] = lit64; break;
      }

      // ── Palette / Colorwaves / BPM ───────────────────────────────────────
      case 65: { // Palette
        [r, g, b] = hsvToRgb((pos * 360 + t * spd * 25) % 360, 0.9, 0.95); break;
      }
      case 67: { // Colorwaves
        const w = Math.sin(pos * Math.PI * 4 + t * spd * 2);
        [r, g, b] = hsvToRgb(
          ((pos + w * 0.15 + t * spd * 0.08) % 1) * 360,
          0.85, 0.5 + 0.5 * ((w + 1) / 2)
        ); break;
      }
      case 68: { // BPM
        const beat = Math.abs(Math.sin(t * spd * 5));
        [r, g, b] = hsvToRgb((pos * 360 + t * spd * 40) % 360, 1, beat); break;
      }

      // ── Noise effects ────────────────────────────────────────────────────
      case 69:  // Fill Noise
      case 70:  // Noise 1
      case 71:  // Noise 2
      case 72:  // Noise 3
      case 73:  // Noise 4
      case 107: // Noise Pal
      case 109: { // Phased Noise
        // Layered sine noise — each variant slightly different
        const freq = 2 + (fx - 69) * 0.5;
        const n = Math.sin(pos * Math.PI * freq + t * spd * 1.3)
                * Math.sin(pos * Math.PI * (freq + 2) - t * spd * 0.9) * 0.5 + 0.5;
        const mc = mixC(col, col2, n);
        r = mc[0]; g = mc[1]; b = mc[2]; break;
      }

      // ── Lake ─────────────────────────────────────────────────────────────
      case 75: { // Lake — gentle blue-green ripples
        const wave75a = Math.sin(pos * Math.PI * 6 + t * spd * 1.5) * 0.5 + 0.5;
        const wave75b = Math.sin(pos * Math.PI * 4 - t * spd * 0.8) * 0.5 + 0.5;
        const d75 = (wave75a * 0.6 + wave75b * 0.4);
        r = col[0] * d75 * 0.3; g = col[1] * d75; b = col[2] * d75; break;
      }

      // ── Meteor ───────────────────────────────────────────────────────────
      case 76: { // Meteor
        const head = ((t * spd * 0.6) % 1.3) - 0.15;
        const trail = 0.15 + intv * 0.2;
        const fromH = head - pos;
        if (fromH >= 0 && fromH <= trail) {
          const lit = (1 - fromH / trail) * (0.6 + Math.random() * 0.4);
          r = col[0] * lit; g = col[1] * lit; b = col[2] * lit;
        }
        break;
      }

      // ── Railway ──────────────────────────────────────────────────────────
      case 78: { // Railway — alternating segments sliding
        const rw = ((pos * 10 + t * spd * 2) % 2);
        [r, g, b] = rw < 1 ? col : col2; break;
      }

      // ── Ripple ───────────────────────────────────────────────────────────
      case 79: { // Ripple — expanding rings from random centers
        const center79 = (seeds[Math.floor(t * spd * 0.5) % count] || 0.5);
        const d79 = Math.abs(pos - center79);
        const ring79 = Math.abs(Math.sin((d79 - t * spd * 0.3) * Math.PI * 10));
        const fade79 = Math.max(0, 1 - d79 * 3);
        r = col[0] * ring79 * fade79; g = col[1] * ring79 * fade79; b = col[2] * ring79 * fade79;
        break;
      }
      case 99: { // Ripple Rainbow
        const center99 = 0.5;
        const d99 = Math.abs(pos - center99);
        const ring99 = Math.abs(Math.sin((d99 - t * spd * 0.3) * Math.PI * 8));
        const fade99 = Math.max(0, 1 - d99 * 2);
        [r, g, b] = hsvToRgb((d99 * 720 + t * 60) % 360, 1, ring99 * fade99);
        break;
      }

      // ── Halloween Eyes ───────────────────────────────────────────────────
      case 82: { // Halloween Eyes — pairs of glowing eyes in darkness
        const eyePos = seeds[i];
        const isPair = (eyePos > 0.3 && eyePos < 0.32) || (eyePos > 0.6 && eyePos < 0.62) || (eyePos > 0.15 && eyePos < 0.17);
        if (isPair) {
          const blink82 = pnoise(i, 0.4) > 0.15 ? 1 : 0;
          r = col[0] * blink82; g = col[1] * blink82; b = 0;
        }
        break;
      }

      // ── Solid Patterns ───────────────────────────────────────────────────
      case 83: { // Solid Pattern — alternating col/col2
        [r, g, b] = (i % 2 === 0) ? col : col2; break;
      }
      case 84: { // Solid Pattern Tri
        const p84 = i % 3;
        [r, g, b] = p84 === 0 ? col : (p84 === 1 ? col2 : col3); break;
      }

      // ── Spots ────────────────────────────────────────────────────────────
      case 85: { // Spots — evenly spaced dots
        const spacing85 = 3 + Math.floor(intv * 10);
        [r, g, b] = (i % spacing85 === 0) ? col : [0, 0, 0]; break;
      }
      case 86: { // Spots Fade — spots with gradual fade
        const spacing86 = 3 + Math.floor(intv * 10);
        const d86 = (i % spacing86) / spacing86;
        const bright86 = Math.max(0, 1 - d86 * 4);
        r = col[0] * bright86; g = col[1] * bright86; b = col[2] * bright86; break;
      }

      // ── Glitter / Solid Glitter ──────────────────────────────────────────
      case 87: { // Glitter — random white sparkles over palette
        [r, g, b] = hsvToRgb((pos * 360 + t * spd * 15) % 360, 0.7, 0.5);
        if (Math.random() < 0.04) { r = 255; g = 255; b = 255; }
        break;
      }
      case 103: { // Solid Glitter — solid color with white sparkles
        r = col[0]; g = col[1]; b = col[2];
        if (Math.random() < intv * 0.06) { r = 255; g = 255; b = 255; }
        break;
      }

      // ── Sinelon ──────────────────────────────────────────────────────────
      case 92: { // Sinelon — single dot sweeping with trail
        const sp92 = (Math.sin(t * spd * 1.5) + 1) / 2;
        const d92 = Math.abs(pos - sp92);
        const trail92 = 0.05 + intv * 0.15;
        if (d92 < trail92) {
          const glow92 = 1 - d92 / trail92;
          r = col[0] * glow92; g = col[1] * glow92; b = col[2] * glow92;
        }
        break;
      }
      case 93: { // Sinelon Dual — two dots sweeping oppositely
        const sp93a = (Math.sin(t * spd * 1.5) + 1) / 2;
        const sp93b = 1 - sp93a;
        const trail93 = 0.04 + intv * 0.1;
        const d93a = Math.abs(pos - sp93a);
        const d93b = Math.abs(pos - sp93b);
        const g93a = d93a < trail93 ? 1 - d93a / trail93 : 0;
        const g93b = d93b < trail93 ? 1 - d93b / trail93 : 0;
        r = col[0] * g93a + col2[0] * g93b;
        g = col[1] * g93a + col2[1] * g93b;
        b = col[2] * g93a + col2[2] * g93b;
        break;
      }
      case 94: { // Sinelon Rainbow — sinelon in rainbow colors
        const sp94 = (Math.sin(t * spd * 1.5) + 1) / 2;
        const d94 = Math.abs(pos - sp94);
        if (d94 < 0.06) {
          const glow94 = 1 - d94 / 0.06;
          [r, g, b] = hsvToRgb((t * 60) % 360, 1, glow94);
        }
        break;
      }

      // ── Drip ─────────────────────────────────────────────────────────────
      case 96: { // Drip — gravity drops falling and pooling
        const drip96 = ((t * spd * 0.8 + seeds[i]) % 2);
        if (drip96 < 1) {
          const fallPos = drip96 * drip96; // accelerating fall
          if (Math.abs(pos - fallPos) < 0.02) {
            r = col[0]; g = col[1]; b = col[2];
          }
        } else if (pos < 0.1) { // pool at bottom
          const pool = 0.5 + 0.5 * pnoise(i, 2);
          r = col[0] * pool * 0.5; g = col[1] * pool * 0.5; b = col[2] * pool * 0.5;
        }
        break;
      }

      // ── Plasma ───────────────────────────────────────────────────────────
      case 97: { // Plasma — smooth flowing colorful plasma
        const v97 = Math.sin(pos * Math.PI * 4 + t * spd * 2)
                  + Math.sin(pos * Math.PI * 2.5 - t * spd * 1.3)
                  + Math.sin(t * spd * 0.7);
        const n97 = (v97 + 3) / 6; // normalize 0..1
        const mc97 = mixC(col, col2, n97);
        r = mc97[0]; g = mc97[1]; b = mc97[2]; break;
      }

      // ── Percent ──────────────────────────────────────────────────────────
      case 98: { // Percent — fill bar
        const pct = intv;
        [r, g, b] = pos <= pct ? col : col2; break;
      }

      // ── Heartbeat ────────────────────────────────────────────────────────
      case 100: { // Heartbeat — double-pulse like a heartbeat
        const phase100 = (t * spd * 1.5) % 1;
        let beat100 = 0;
        if (phase100 < 0.1) beat100 = phase100 / 0.1;
        else if (phase100 < 0.2) beat100 = 1 - (phase100 - 0.1) / 0.1;
        else if (phase100 < 0.3) beat100 = (phase100 - 0.2) / 0.1 * 0.6;
        else if (phase100 < 0.4) beat100 = 0.6 * (1 - (phase100 - 0.3) / 0.1);
        r = col[0] * beat100; g = col[1] * beat100; b = col[2] * beat100; break;
      }

      // ── Pacifica ─────────────────────────────────────────────────────────
      case 101: { // Pacifica
        const w1 = 0.5 + 0.5 * Math.sin(pos * Math.PI * 4 + t * spd * 1.1);
        const w2 = 0.5 + 0.5 * Math.sin(pos * Math.PI * 6.5 - t * spd * 0.7);
        const depth = (w1 * 0.6 + w2 * 0.4) * (0.7 + intv * 0.3);
        r = depth * 20; g = depth * 140; b = depth * 200; break;
      }

      // ── Sunrise ──────────────────────────────────────────────────────────
      case 104: { // Sunrise — slow warm gradient rising
        const phase104 = clamp((t * spd * 0.02) % 1, 0, 1);
        const warmth = clamp(pos * phase104 * 2, 0, 1);
        r = lerp(10, 255, warmth);
        g = lerp(0, 180, warmth * warmth);
        b = lerp(40, 60, warmth);
        break;
      }

      // ── Phased / Sine ────────────────────────────────────────────────────
      case 105: { // Phased — phase-shifted breathing
        const ph105 = Math.sin(t * spd * 2 + pos * Math.PI * 4) * 0.5 + 0.5;
        r = col[0] * ph105; g = col[1] * ph105; b = col[2] * ph105; break;
      }
      case 108: { // Sine — sine wave in color
        const sine108 = Math.sin(pos * Math.PI * (2 + intv * 6) + t * spd * 3) * 0.5 + 0.5;
        r = col[0] * sine108; g = col[1] * sine108; b = col[2] * sine108; break;
      }

      // ── Flow ─────────────────────────────────────────────────────────────
      case 110: { // Flow — smooth flowing palette
        const flow = ((pos + t * spd * 0.15) % 1);
        const mc110 = mixC(col, col2, flow);
        r = mc110[0]; g = mc110[1]; b = mc110[2]; break;
      }

      // ── Chunchun ─────────────────────────────────────────────────────────
      case 111: { // Chunchun — bouncing colored birds
        let lit111 = 0;
        for (let bird = 0; bird < 4; bird++) {
          const bp111 = (Math.sin(t * spd * (2 + bird * 0.7) + bird * 1.5) + 1) / 2;
          if (Math.abs(pos - bp111) < 0.025) lit111 = 1;
        }
        if (lit111) { r = col[0]; g = col[1]; b = col[2]; }
        break;
      }

      // ── Dancing Shadows ──────────────────────────────────────────────────
      case 112: { // Dancing Shadows
        const shadow = pnoise(i, spd * 1.5);
        const mc112 = mixC(col, [0,0,0], shadow * shadow);
        r = mc112[0]; g = mc112[1]; b = mc112[2]; break;
      }

      // ── Washing Machine ──────────────────────────────────────────────────
      case 113: { // Washing Machine — oscillating back and forth
        const swing = Math.sin(t * spd * 1.5) * 0.4;
        const flow113 = ((pos + swing + t * spd * 0.1) % 1 + 1) % 1;
        const mc113 = mixC(col, col2, flow113);
        r = mc113[0]; g = mc113[1]; b = mc113[2]; break;
      }

      // ── Blends / Dynamic Smooth ──────────────────────────────────────────
      case 115: { // Blends — smooth palette blending
        const blend = ((pos * 3 + t * spd * 0.2) % 1);
        const mc115 = mixC(col, col2, blend);
        r = mc115[0]; g = mc115[1]; b = mc115[2]; break;
      }
      case 116: { // TV Simulator — flickering warm-cool light
        const flicker116 = 0.6 + 0.4 * Math.sin(t * 17 + Math.random() * 3);
        const warm116 = 0.5 + 0.5 * Math.sin(t * 3);
        r = lerp(100, 200, warm116) * flicker116;
        g = lerp(120, 180, warm116) * flicker116;
        b = lerp(200, 120, warm116) * flicker116;
        break;
      }
      case 117: { // Dynamic Smooth — smooth random colors
        const h117 = (seeds[i] * 360 + t * spd * 5) % 360;
        const v117 = 0.6 + 0.4 * pnoise(i, spd * 0.8);
        [r, g, b] = hsvToRgb(h117, 0.8, v117); break;
      }

      // ── Audio-reactive (1D) simulations ──────────────────────────────────
      // These use sine-based "fake audio" so they look alive without real input
      case 128:  // Pixels
      case 129: { // Pixelwave
        const wave128 = pnoise(i, spd * 4);
        const bright128 = wave128 > 0.4 ? (wave128 - 0.4) / 0.6 : 0;
        r = col[0] * bright128; g = col[1] * bright128; b = col[2] * bright128;
        break;
      }
      case 130: { // Juggles (audio) — like Juggle but audio-driven
        let lit130 = [0,0,0];
        for (let j = 0; j < 6; j++) {
          const jp = (Math.sin(t * spd * (1.5 + j * 0.4) + j) + 1) / 2;
          if (Math.abs(pos - jp) < 0.025) {
            const c130 = hsvToRgb((j * 60) % 360, 1, 1);
            lit130[0] += c130[0]; lit130[1] += c130[1]; lit130[2] += c130[2];
          }
        }
        r = Math.min(255, lit130[0]); g = Math.min(255, lit130[1]); b = Math.min(255, lit130[2]);
        break;
      }
      case 131: { // Matripix — matrix-style falling pixels
        const fall131 = ((seeds[i] + t * spd * 0.5) % 1);
        const bright131 = Math.max(0, 1 - fall131 * 3);
        r = 0; g = col[1] * bright131; b = 0; break;
      }
      case 132: { // Gravimeter — gravity-reactive bar
        const level132 = 0.3 + 0.4 * Math.sin(t * spd * 1.8);
        const lit132 = pos < level132 ? 1 : 0;
        [r, g, b] = lit132 ? hsvToRgb(pos * 120, 1, 1) : [0,0,0]; break;
      }
      case 133: { // Plasmoid
        const v133 = Math.sin(pos * 10 + t * spd * 3) * Math.sin(pos * 7 - t * spd * 2);
        const n133 = v133 * 0.5 + 0.5;
        [r, g, b] = hsvToRgb((n133 * 360 + t * 30) % 360, 0.9, n133); break;
      }
      case 134: { // Puddles — colored puddles that grow and shrink
        const puddle = pnoise(i, spd * 1.5);
        const bright134 = puddle > 0.6 ? (puddle - 0.6) / 0.4 : 0;
        r = col[0] * bright134; g = col[1] * bright134; b = col[2] * bright134; break;
      }
      case 139: { // GEQ — graphic equalizer bars
        const barIdx = Math.floor(pos * 16);
        const barHeight = Math.sin(t * spd * (2 + barIdx * 0.5) + barIdx * 0.7) * 0.5 + 0.5;
        const inBar = (1 - (pos * 16 - barIdx)) < barHeight;
        if (inBar) [r, g, b] = hsvToRgb((barIdx / 16) * 180, 1, barHeight);
        break;
      }
      case 140: { // Waterfall — flowing colored bands
        const wf = ((pos + t * spd * 0.4) % 0.2) / 0.2;
        const mc140 = mixC(col, col2, wf);
        r = mc140[0]; g = mc140[1]; b = mc140[2]; break;
      }

      // ── Matrix (1D) ──────────────────────────────────────────────────────
      case 153: { // Matrix — green falling code
        const fall153 = ((seeds[i] + t * spd * 0.3) % 1);
        const bright153 = Math.pow(Math.max(0, 1 - fall153 * 2), 2);
        r = 0; g = 255 * bright153; b = 30 * bright153; break;
      }

      // ── GEQ 2D, Funky Plank ──────────────────────────────────────────────
      case 160: { // Funky Plank — colored bars bouncing
        const bar160 = Math.floor(pos * 8);
        const h160 = pnoise(bar160 % count, spd * 3);
        [r, g, b] = hsvToRgb((bar160 * 45 + t * 30) % 360, 0.9, h160); break;
      }

      // ── Shimmer / Pulser ─────────────────────────────────────────────────
      case 161: { // Shimmer
        const sh = pnoise(i, spd * 6) * pnoise(i, spd * 2);
        r = col[0] * sh; g = col[1] * sh; b = col[2] * sh; break;
      }
      case 162: { // Pulser
        const pulse = Math.pow(Math.sin(t * spd * 3 + pos * Math.PI * 4) * 0.5 + 0.5, 3);
        r = col[0] * pulse; g = col[1] * pulse; b = col[2] * pulse; break;
      }

      // ── Blurz / Drift / Waverly ──────────────────────────────────────────
      case 163: { // Blurz — blur-like spreading colors
        const blur = pnoise(i, spd * 2);
        const mc163 = mixC(col, col2, blur);
        r = mc163[0]; g = mc163[1]; b = mc163[2]; break;
      }
      case 164: { // Drift — drifting particles
        const drift = ((pos + t * spd * 0.1 + seeds[i] * 0.5) % 1);
        const bright164 = pnoise(i, spd * 3);
        r = col[0] * bright164 * drift; g = col[1] * bright164 * drift; b = col[2] * bright164 * drift; break;
      }
      case 165: { // Waverly — flowing colored waves
        const wave165 = Math.sin(pos * Math.PI * 6 + t * spd * 2) * 0.5 + 0.5;
        const mc165 = mixC(col, col2, wave165);
        r = mc165[0]; g = mc165[1]; b = mc165[2]; break;
      }

      // ── PS (Particle System) effects ─────────────────────────────────────
      // These simulate the particle system effects with flowing/bouncing patterns
      case 184: { // PS Fireworks 1D
        const burst184 = pnoise(i, spd * 8);
        if (burst184 > 0.88) {
          const bright184 = (burst184 - 0.88) / 0.12;
          const h184 = (seeds[i] * 360 + t * 100) % 360;
          [r, g, b] = hsvToRgb(h184, 1, bright184);
        }
        break;
      }
      case 185: { // PS Sparkler
        const sp185 = pnoise(i, spd * 10);
        if (sp185 > 0.85) {
          const bright185 = (sp185 - 0.85) / 0.15;
          r = 255 * bright185; g = 220 * bright185; b = 150 * bright185;
        }
        break;
      }
      case 189: { // PS Chase
        const cp189 = ((pos - t * spd * 0.4) % 0.15 + 0.15) % 0.15;
        [r, g, b] = cp189 < 0.05 ? col : [0,0,0]; break;
      }
      case 190: { // PS Starburst
        const center190 = 0.5;
        const expand190 = ((t * spd * 0.5) % 1) * 0.5;
        const d190 = Math.abs(pos - center190);
        if (Math.abs(d190 - expand190) < 0.02) {
          const fade190 = 1 - (t * spd * 0.5 % 1);
          r = col[0] * fade190; g = col[1] * fade190; b = col[2] * fade190;
        }
        break;
      }
      case 191: { // PS GEQ 1D — graphic equalizer
        const bar191 = Math.floor(pos * 16);
        const h191 = Math.sin(t * spd * (2 + bar191 * 0.6) + bar191) * 0.5 + 0.5;
        [r, g, b] = hsvToRgb((bar191 / 16) * 240, 0.9, h191); break;
      }
      case 192: { // PS Fire 1D
        const fire192 = clamp(
          (1 - pos) * (0.6 + 0.4 * pnoise(i, spd * 5)) + (Math.random() - 0.5) * 0.1,
          0, 1
        );
        r = 255 * fire192; g = 80 * fire192 * fire192; b = 0; break;
      }

      // ── Image / Copy Segment (special) ───────────────────────────────────
      case 53: { // Image — displays a stored image; simulate as static gradient
        const mc53 = mixC(col, col2, pos);
        r = mc53[0]; g = mc53[1]; b = mc53[2]; break;
      }
      case 77: { // Copy Segment — copies another segment; show col with position marker
        r = col[0] * 0.4; g = col[1] * 0.4; b = col[2] * 0.4;
        if (Math.abs(pos - ((t * spd * 0.3) % 1)) < 0.02) { r = 255; g = 255; b = 255; }
        break;
      }

      // ── 2D effects (linearized for 1D strip preview) ────────────────────
      case 114: { // Rotozoomer — rotating zooming pattern
        const angle114 = t * spd * 1.5;
        const zoom114 = 2 + Math.sin(t * spd * 0.4);
        const u114 = Math.cos(angle114) * pos * zoom114;
        const v114 = Math.sin(angle114) * pos * zoom114;
        const checker = (Math.sin(u114 * 10) * Math.sin(v114 * 10) > 0) ? 1 : 0.2;
        r = col[0] * checker; g = col[1] * checker; b = col[2] * checker; break;
      }
      case 118: { // Spaceships — moving dots like ships
        let lit118 = 0;
        for (let s = 0; s < 5; s++) {
          const sp118 = ((t * spd * (0.2 + s * 0.15) + s * 0.2) % 1);
          if (Math.abs(pos - sp118) < 0.02) lit118 = 1;
        }
        if (lit118) { r = col[0]; g = col[1]; b = col[2]; }
        break;
      }
      case 119: { // Crazy Bees — erratic bouncing dots
        let lit119 = 0;
        for (let bee = 0; bee < 4; bee++) {
          const bp119 = (Math.sin(t * spd * (3 + bee * 1.7) + bee * 2.3) + 1) / 2;
          if (Math.abs(pos - bp119) < 0.015) lit119 = 1;
        }
        if (lit119) [r, g, b] = hsvToRgb((t * 60) % 360, 1, 1);
        break;
      }
      case 120: { // Ghost Rider — fiery trail moving along strip
        const gh120 = ((t * spd * 0.4) % 1.3) - 0.15;
        const gd120 = gh120 - pos;
        if (gd120 >= 0 && gd120 < 0.2) {
          const glow120 = 1 - gd120 / 0.2;
          r = 255 * glow120; g = 100 * glow120 * glow120; b = 20 * glow120 * glow120 * glow120;
        }
        break;
      }
      case 121: { // Blobs — organic drifting blobs
        let val121 = 0;
        for (let bl = 0; bl < 3; bl++) {
          const center = (Math.sin(t * spd * (0.5 + bl * 0.3) + bl * 2.1) + 1) / 2;
          const d121 = Math.abs(pos - center);
          val121 += Math.max(0, 0.15 - d121) / 0.15;
        }
        val121 = clamp(val121, 0, 1);
        r = col[0] * val121; g = col[1] * val121; b = col[2] * val121; break;
      }
      case 122: { // Scrolling Text — simulated scrolling marquee
        const scroll = ((pos * 6 - t * spd * 0.5) % 1 + 1) % 1;
        const bar = Math.sin(scroll * Math.PI * 10) > 0.3 ? 1 : 0;
        r = col[0] * bar; g = col[1] * bar; b = col[2] * bar; break;
      }
      case 123: { // Drift Rose — spirograph-like drifting pattern
        const dr123 = Math.sin(pos * Math.PI * 8 + t * spd * 1.5) * Math.cos(pos * Math.PI * 5 - t * spd * 0.7);
        const n123 = dr123 * 0.5 + 0.5;
        [r, g, b] = hsvToRgb((n123 * 180 + t * 20) % 360, 0.8, n123); break;
      }
      case 124: { // Distortion Waves — overlapping sine distortions
        const w1 = Math.sin(pos * Math.PI * 6 + t * spd * 2.5);
        const w2 = Math.sin(pos * Math.PI * 10 - t * spd * 1.8);
        const w3 = Math.sin(pos * Math.PI * 3 + t * spd * 0.9);
        const d124 = (w1 + w2 + w3 + 3) / 6;
        [r, g, b] = hsvToRgb((d124 * 360 + t * 30) % 360, 0.85, d124); break;
      }
      case 125: { // Soap — iridescent soap bubble colors
        const soap = Math.sin(pos * Math.PI * 12 + t * spd * 1.2) * 0.5 + 0.5;
        [r, g, b] = hsvToRgb((soap * 360 + pos * 180 + t * 25) % 360, 0.6, 0.7 + 0.3 * soap); break;
      }
      case 126: { // Octopus — undulating tentacle-like waves
        const oct = Math.sin(pos * Math.PI * 8 + t * spd * 1.5) * Math.sin(pos * Math.PI * 3 - t * spd * 2);
        const n126 = oct * 0.5 + 0.5;
        r = col[0] * n126; g = col[1] * n126; b = col[2] * n126 * 1.5;
        r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255); break;
      }
      case 127: { // Waving Cell — cellular animation
        const cell = Math.sin(pos * Math.PI * 6 + t * spd * 2) * Math.cos(pos * Math.PI * 4 + t * spd * 1.3);
        const n127 = cell * 0.5 + 0.5;
        const mc127 = mixC(col, col2, n127);
        r = mc127[0]; g = mc127[1]; b = mc127[2]; break;
      }

      // ── Audio-reactive (remaining 1D) ────────────────────────────────────
      case 135: { // Midnoise — mid-frequency noise visualization
        const mn = pnoise(i, spd * 3) * pnoise(i, spd * 1.2);
        const mc135 = mixC(col, col2, mn);
        r = mc135[0]; g = mc135[1]; b = mc135[2]; break;
      }
      case 136: { // Noisemeter — noise reactive bar meter
        const level136 = pnoise(i, spd * 4);
        const bar136 = level136 > (1 - pos) ? 1 : 0.05;
        [r, g, b] = hsvToRgb(pos * 120, 1, bar136); break;
      }
      case 137: { // Freqwave — frequency-driven wave
        const fw = Math.sin(pos * Math.PI * (4 + Math.sin(t * spd * 0.5) * 6) + t * spd * 3) * 0.5 + 0.5;
        r = col[0] * fw; g = col[1] * fw; b = col[2] * fw; break;
      }
      case 138: { // Freqmatrix — frequency-mapped falling lines
        const fm = ((seeds[i] + t * spd * (0.2 + seeds2[i] * 0.3)) % 1);
        const bright138 = Math.pow(Math.max(0, 1 - fm * 2.5), 2);
        r = col[0] * bright138; g = col[1] * bright138; b = col[2] * bright138; break;
      }
      case 141: { // Freqpixels — frequency-colored pixels
        const fp = pnoise(i, spd * 5);
        if (fp > 0.5) {
          const h141 = (seeds[i] * 360 + t * spd * 20) % 360;
          [r, g, b] = hsvToRgb(h141, 0.9, (fp - 0.5) * 2);
        }
        break;
      }
      case 142: { // Binmap — frequency bin mapping
        const bin = Math.floor(pos * 16);
        const h142 = Math.abs(Math.sin(t * spd * (1.5 + bin * 0.4) + bin * 0.9));
        [r, g, b] = hsvToRgb((bin / 16) * 360, 0.9, h142); break;
      }
      case 143: { // Noisefire — noise-driven fire
        const nf = pnoise(i, spd * 5) * (1 - pos * 0.5);
        r = 255 * nf; g = 120 * nf * nf; b = 20 * nf * nf * nf; break;
      }
      case 144: { // Puddlepeak — puddles that react to peaks
        const pp = pnoise(i, spd * 4);
        const peak144 = pp > 0.7 ? (pp - 0.7) / 0.3 : 0;
        r = col[0] * peak144; g = col[1] * peak144; b = col[2] * peak144; break;
      }
      case 145: { // Noisemove — moving noise pattern
        const nm = pnoise(i, spd * 2.5 + Math.sin(t * spd * 0.5) * 2);
        const mc145 = mixC(col, col2, nm);
        r = mc145[0]; g = mc145[1]; b = mc145[2]; break;
      }
      case 148: { // Ripple Peak — ripple reactive to peaks
        const center148 = 0.5;
        const d148 = Math.abs(pos - center148);
        const ring148 = Math.abs(Math.sin((d148 - t * spd * 0.5) * Math.PI * 12));
        const peak148 = (Math.sin(t * spd * 3) + 1) / 2;
        const fade148 = Math.max(0, 1 - d148 * 2) * peak148;
        r = col[0] * ring148 * fade148; g = col[1] * ring148 * fade148; b = col[2] * ring148 * fade148;
        break;
      }
      case 155: { // Freqmap — frequency mapped to position
        const fq = Math.sin(pos * Math.PI * 2 + t * spd * 2) * 0.5 + 0.5;
        [r, g, b] = hsvToRgb((pos * 240 + fq * 60) % 360, 0.9, fq); break;
      }
      case 156: { // Gravcenter — gravity-reactive centered bar
        const level156 = 0.2 + 0.3 * (Math.sin(t * spd * 2) + 1) / 2;
        const d156 = Math.abs(pos - 0.5);
        if (d156 < level156) {
          const bright156 = 1 - d156 / level156;
          [r, g, b] = hsvToRgb(d156 * 240, 1, bright156);
        }
        break;
      }
      case 157: { // Gravcentric — centered gravity with mirrored bars
        const level157 = 0.25 + 0.25 * (Math.sin(t * spd * 1.8) + 1) / 2;
        const d157 = Math.abs(pos - 0.5);
        if (d157 < level157) {
          [r, g, b] = hsvToRgb(((d157 / level157) * 180 + t * 30) % 360, 1, 1 - d157 / level157);
        }
        break;
      }
      case 158: { // Gravfreq — gravity with frequency coloring
        const level158 = 0.3 + 0.2 * Math.sin(t * spd * 2.5);
        if (pos < level158) {
          const hp = pos / level158;
          [r, g, b] = hsvToRgb(hp * 180, 1, 1);
        }
        break;
      }
      case 159: { // DJ Light — colored spotlight sweeping
        const djPos = (Math.sin(t * spd * 1.2) + 1) / 2;
        const djd = Math.abs(pos - djPos);
        if (djd < 0.15) {
          const djBright = 1 - djd / 0.15;
          [r, g, b] = hsvToRgb((t * 60) % 360, 0.8, djBright);
        }
        break;
      }

      // ── 2D effects (linearized, continued) ──────────────────────────────
      case 146: { // Noise2D — 2D noise projected to 1D
        const n1 = Math.sin(pos * 10 + t * spd * 1.5) * Math.sin(pos * 7 - t * spd * 0.8);
        const n2 = Math.sin(pos * 13 + t * spd * 1.1) * Math.cos(pos * 5 + t * spd * 0.6);
        const n146 = (n1 + n2 + 2) / 4;
        const mc146 = mixC(col, col2, n146);
        r = mc146[0]; g = mc146[1]; b = mc146[2]; break;
      }
      case 147: { // Perlin Move — smooth perlin-like noise movement
        const pn = Math.sin(pos * 8 + t * spd * 1.2) * Math.sin(pos * 5 - t * spd * 0.7);
        const np = pn * 0.5 + 0.5;
        [r, g, b] = hsvToRgb((np * 360 + t * 15) % 360, 0.9, np * 0.8 + 0.2); break;
      }
      case 149: { // Firenoise — noise-modulated fire
        const fn1 = Math.sin(pos * 12 + t * spd * 3) * 0.5 + 0.5;
        const fn2 = (1 - pos) * 0.8;
        const fn = fn1 * fn2;
        r = 255 * fn; g = 120 * fn * fn; b = 0; break;
      }
      case 150: { // Squared Swirl — swirling squared pattern
        const sw150 = Math.sin(pos * Math.PI * 4 + t * spd * 2) * Math.cos(pos * Math.PI * 6 - t * spd * 1.5);
        const n150 = Math.abs(sw150);
        [r, g, b] = hsvToRgb((n150 * 180 + t * 40) % 360, 0.9, n150); break;
      }
      case 151: { // PacMan — pacman animation
        const pacPos = (t * spd * 0.3) % 1;
        const mouthOpen = Math.abs(Math.sin(t * spd * 8)) > 0.3;
        const dp = Math.abs(pos - pacPos);
        if (dp < 0.04) { r = 255; g = 255; b = 0; }  // pacman
        else {
          // dots
          const dotSpacing = 0.08;
          const dotPos = ((pos % dotSpacing) + dotSpacing) % dotSpacing;
          if (dotPos < 0.015 && pos > pacPos + 0.06) { r = 200; g = 200; b = 200; }
        }
        break;
      }
      case 152: { // DNA — double helix pattern
        const helix1 = Math.sin(pos * Math.PI * 6 + t * spd * 2) * 0.3 + 0.5;
        const helix2 = Math.sin(pos * Math.PI * 6 + t * spd * 2 + Math.PI) * 0.3 + 0.5;
        const dh1 = Math.abs(pos - helix1) < 0.03;
        const dh2 = Math.abs(pos - helix2) < 0.03;
        if (dh1) [r, g, b] = col;
        else if (dh2) [r, g, b] = col2;
        else {
          // rungs between helices
          const rung = Math.sin(pos * Math.PI * 30) > 0.9 && pos > Math.min(helix1, helix2) && pos < Math.max(helix1, helix2);
          if (rung) { r = 100; g = 100; b = 100; }
        }
        break;
      }
      case 154: { // Metaballs — organic merging blobs
        let field = 0;
        for (let mb = 0; mb < 4; mb++) {
          const center154 = (Math.sin(t * spd * (0.7 + mb * 0.3) + mb * 1.8) + 1) / 2;
          const d154 = Math.abs(pos - center154) + 0.01;
          field += 0.03 / (d154 * d154);
        }
        field = clamp(field, 0, 1);
        [r, g, b] = hsvToRgb((field * 120 + t * 20) % 360, 0.9, field); break;
      }

      // ── Sun Radiation / Colored Bursts / Julia ───────────────────────────
      case 166: { // Sun Radiation — radiating warm glow
        const center166 = 0.5;
        const d166 = Math.abs(pos - center166);
        const pulse166 = 0.6 + 0.4 * Math.sin(t * spd * 2);
        const glow166 = Math.max(0, 1 - d166 * 2) * pulse166;
        const flare = pnoise(i, spd * 5) * 0.3;
        r = 255 * (glow166 + flare); g = 180 * glow166; b = 50 * glow166;
        r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255); break;
      }
      case 167: { // Colored Bursts — random colored explosions
        const burst167 = pnoise(i, spd * 6);
        if (burst167 > 0.75) {
          const bright167 = (burst167 - 0.75) / 0.25;
          const h167 = (seeds[i] * 360 + t * 80) % 360;
          [r, g, b] = hsvToRgb(h167, 1, bright167);
        }
        break;
      }
      case 168: { // Julia — Julia set fractal approximation
        const jx = pos * 4 - 2;
        const jy = Math.sin(t * spd * 0.3) * 1.5;
        let zr = jx, zi = jy, iter = 0;
        const cr = -0.7 + 0.1 * Math.sin(t * spd * 0.2);
        const ci = 0.27 + 0.05 * Math.cos(t * spd * 0.15);
        for (; iter < 12; iter++) {
          const zr2 = zr * zr - zi * zi + cr;
          zi = 2 * zr * zi + ci;
          zr = zr2;
          if (zr * zr + zi * zi > 4) break;
        }
        const j168 = iter / 12;
        [r, g, b] = hsvToRgb((j168 * 300 + t * 10) % 360, 0.9, j168); break;
      }

      // ── 2D Game-like / Pattern effects (linearized) ─────────────────────
      case 172: { // Game Of Life — cellular automata simulation
        const alive = Math.sin(seeds[i] * 50 + t * spd * 0.5) > (0.3 - intv * 0.3);
        if (alive) [r, g, b] = col;
        break;
      }
      case 173: { // Tartan — plaid/tartan pattern
        const stripe1 = Math.sin(pos * Math.PI * 12) > 0;
        const stripe2 = Math.sin(pos * Math.PI * 8 + 0.5) > 0;
        if (stripe1 && stripe2) [r, g, b] = col;
        else if (stripe1) [r, g, b] = col2;
        else if (stripe2) { r = col[0] * 0.5; g = col[1] * 0.5; b = col[2] * 0.5; }
        else { r = col2[0] * 0.3; g = col2[1] * 0.3; b = col2[2] * 0.3; }
        break;
      }
      case 174: { // Polar Lights — aurora borealis style
        const w174a = Math.sin(pos * Math.PI * 5 + t * spd * 0.8);
        const w174b = Math.sin(pos * Math.PI * 3 - t * spd * 0.5);
        const v174 = (w174a + w174b + 2) / 4;
        const h174 = 100 + v174 * 80; // green-cyan range
        [r, g, b] = hsvToRgb(h174, 0.8, v174 * (0.4 + intv * 0.6)); break;
      }
      case 175: { // Swirl — spiraling color pattern
        const angle175 = pos * Math.PI * 6 + t * spd * 2;
        const v175 = Math.sin(angle175) * 0.5 + 0.5;
        [r, g, b] = hsvToRgb((v175 * 360 + t * 30) % 360, 0.85, v175); break;
      }
      case 176: { // Lissajous — Lissajous curve approximation
        const lx = Math.sin(3 * (t * spd * 0.5 + pos * Math.PI)) * 0.5 + 0.5;
        const d176 = Math.abs(pos - lx);
        if (d176 < 0.03) {
          const glow176 = 1 - d176 / 0.03;
          r = col[0] * glow176; g = col[1] * glow176; b = col[2] * glow176;
        }
        break;
      }
      case 177: { // Frizzles — frizzy animated lines
        const fz1 = Math.sin(pos * 20 + t * spd * 3) * 0.5 + 0.5;
        const fz2 = Math.sin(pos * 15 - t * spd * 2.5) * 0.5 + 0.5;
        const fz = fz1 * fz2;
        r = col[0] * fz; g = col[1] * fz; b = col[2] * fz; break;
      }
      case 178: { // Plasma Ball — electric plasma tendrils
        let field178 = 0;
        for (let t178 = 0; t178 < 3; t178++) {
          const tendril = Math.sin(pos * Math.PI * (5 + t178 * 3) + t * spd * (2 + t178 * 0.8) + t178 * 2);
          field178 += Math.max(0, tendril);
        }
        field178 = clamp(field178 / 2, 0, 1);
        r = 100 * field178; g = 50 * field178; b = 255 * field178; break;
      }
      case 179: { // Flow Stripe — flowing colored stripes
        const stripe179 = ((pos * 8 + t * spd * 0.5) % 1);
        const mc179 = mixC(col, col2, stripe179);
        r = mc179[0]; g = mc179[1]; b = mc179[2]; break;
      }
      case 180: { // Hiphotic — hypnotic spiraling pattern
        const hip = Math.sin(pos * Math.PI * 8 + t * spd * 1.5) * Math.cos(pos * Math.PI * 4 + t * spd * 2.5);
        const n180 = hip * 0.5 + 0.5;
        [r, g, b] = hsvToRgb((n180 * 360 + t * 40) % 360, 0.9, n180); break;
      }
      case 181: { // Sindots — sine-driven dots
        const sd = Math.pow(Math.abs(Math.sin(pos * Math.PI * 8 + t * spd * 2)), 8);
        r = col[0] * sd; g = col[1] * sd; b = col[2] * sd; break;
      }
      case 182: { // DNA Spiral — animated DNA double helix
        const h1 = 0.5 + 0.4 * Math.sin(pos * Math.PI * 8 + t * spd * 2);
        const h2 = 0.5 + 0.4 * Math.sin(pos * Math.PI * 8 + t * spd * 2 + Math.PI);
        const dh1_182 = Math.abs(pos - h1);
        const dh2_182 = Math.abs(pos - h2);
        if (dh1_182 < 0.02) [r, g, b] = col;
        else if (dh2_182 < 0.02) [r, g, b] = col2;
        break;
      }
      case 183: { // Black Hole — gravitational lensing effect
        const center183 = 0.5;
        const d183 = Math.abs(pos - center183);
        const warp = d183 < 0.05 ? 0 : Math.max(0, 1 - 0.08 / (d183 * d183 + 0.01));
        const ring183 = d183 > 0.1 && d183 < 0.15 ? 1 : warp * 0.3;
        [r, g, b] = hsvToRgb((d183 * 720 + t * 20) % 360, 0.7, ring183); break;
      }
      case 186: { // Akemi — character face animation (show bouncing face elements)
        const eyeL = 0.35, eyeR = 0.65, mouth = 0.5;
        const bounce186 = Math.sin(t * spd * 2) * 0.03;
        if (Math.abs(pos - (eyeL + bounce186)) < 0.02 || Math.abs(pos - (eyeR + bounce186)) < 0.02) {
          r = 255; g = 255; b = 255; // eyes
        } else if (Math.abs(pos - (mouth + bounce186)) < 0.04 && Math.sin(t * 3) > 0) {
          r = 255; g = 100; b = 100; // mouth
        } else if (pos > 0.2 && pos < 0.8) {
          r = 255 * 0.3; g = 150 * 0.3; b = 200 * 0.3; // body tint
        }
        break;
      }

      // ── PS (Particle System) 2D effects (linearized) ────────────────────
      case 187: { // PS Volcano — erupting particles
        const erupt = ((t * spd * 0.5) % 1);
        const center187 = 0.5;
        const d187 = Math.abs(pos - center187);
        const particle = d187 < erupt * 0.5 ? Math.max(0, 1 - erupt) : 0;
        if (particle > 0) {
          const heat187 = 1 - d187 / (erupt * 0.5 + 0.01);
          r = 255 * heat187 * particle; g = 100 * heat187 * particle; b = 0;
        }
        break;
      }
      case 188: { // PS Fire — particle system fire
        const pf = clamp(
          (1 - pos) * (0.7 + 0.3 * pnoise(i, spd * 4)) + (Math.random() - 0.5) * 0.15,
          0, 1
        );
        r = 255 * pf; g = 120 * pf * pf; b = 20 * pf * pf * pf; break;
      }
      case 193: { // PS Box — bouncing box/rectangle
        const boxCenter = (Math.sin(t * spd * 1.5) + 1) / 2;
        const boxSize = 0.05 + intv * 0.1;
        if (Math.abs(pos - boxCenter) < boxSize) {
          const edge = Math.abs(pos - boxCenter) / boxSize;
          if (edge > 0.7) [r, g, b] = col2; // border
          else [r, g, b] = col; // fill
        }
        break;
      }
      case 194: { // PS Attractor — particles drawn to attractor point
        const att = (Math.sin(t * spd * 0.8) + 1) / 2;
        const d194 = Math.abs(pos - att);
        const density = Math.max(0, 1 - d194 * 5) * (0.5 + pnoise(i, spd * 3) * 0.5);
        r = col[0] * density; g = col[1] * density; b = col[2] * density; break;
      }
      case 195: { // PS Impact — particle explosion impact
        const impactTime = (t * spd * 0.3) % 1;
        const center195 = 0.5;
        const expand195 = impactTime * 0.5;
        const d195 = Math.abs(pos - center195);
        if (Math.abs(d195 - expand195) < 0.03) {
          const fade195 = Math.max(0, 1 - impactTime);
          r = 255 * fade195; g = 200 * fade195; b = 100 * fade195;
        }
        break;
      }
      case 196: { // PS Waterfall — falling colored particles
        const wf196 = ((seeds[i] + t * spd * 0.4) % 1);
        const bright196 = Math.pow(Math.max(0, 1 - wf196 * 1.5), 1.5);
        const mc196 = mixC(col, col2, seeds[i]);
        r = mc196[0] * bright196; g = mc196[1] * bright196; b = mc196[2] * bright196; break;
      }
      case 197: { // PS Spray — spraying particles from a point
        const spray = ((seeds[i] * 0.5 + t * spd * 0.5) % 1);
        const fromCenter = Math.abs(pos - 0.5);
        const visible = fromCenter < spray * 0.5;
        if (visible) {
          const fade197 = Math.max(0, 1 - spray);
          r = col[0] * fade197; g = col[1] * fade197; b = col[2] * fade197;
        }
        break;
      }
      case 198: { // PS GEQ 2D — 2D graphic equalizer
        const bar198 = Math.floor(pos * 16);
        const h198 = Math.sin(t * spd * (1.8 + bar198 * 0.5) + bar198 * 0.6) * 0.5 + 0.5;
        const bright198 = h198 > 0.3 ? h198 : 0;
        [r, g, b] = hsvToRgb((bar198 / 16) * 270, 0.9, bright198); break;
      }
      case 199: { // PS GEQ Nova — GEQ with nova-style explosions
        const bar199 = Math.floor(pos * 12);
        const h199 = Math.pow(Math.sin(t * spd * (2 + bar199 * 0.6) + bar199) * 0.5 + 0.5, 0.5);
        const flash199 = h199 > 0.85 ? 1 : h199;
        [r, g, b] = hsvToRgb((bar199 / 12) * 300, 0.8, flash199); break;
      }
      case 200: { // PS Ghost Rider — particle ghost trail
        const gr200 = ((t * spd * 0.35) % 1.3) - 0.15;
        const gd200 = gr200 - pos;
        if (gd200 >= 0 && gd200 < 0.25) {
          const glow200 = Math.pow(1 - gd200 / 0.25, 2);
          r = 200 * glow200; g = 80 * glow200 * glow200; b = 30 * glow200 * glow200;
        }
        break;
      }
      case 201: { // PS Blobs — particle system blobs
        let val201 = 0;
        for (let bl = 0; bl < 4; bl++) {
          const c201 = (Math.sin(t * spd * (0.4 + bl * 0.25) + bl * 1.6) + 1) / 2;
          const d201 = Math.abs(pos - c201);
          val201 += Math.max(0, 0.12 - d201) / 0.12;
        }
        val201 = clamp(val201, 0, 1);
        const mc201 = mixC(col, col2, val201);
        r = mc201[0]; g = mc201[1]; b = mc201[2]; break;
      }
      case 202: { // PS DripDrop — dripping and dropping particles
        const drip = ((seeds[i] + t * spd * 0.6) % 2);
        if (drip < 1) {
          const fall = drip * drip;
          if (Math.abs(pos - fall) < 0.02) [r, g, b] = col;
        } else {
          const splash = (drip - 1);
          const d202 = Math.abs(pos - 0.95);
          if (d202 < splash * 0.1) {
            const fade202 = 1 - splash;
            r = col[0] * fade202; g = col[1] * fade202; b = col[2] * fade202;
          }
        }
        break;
      }
      case 203: { // PS Pinball — bouncing ball with bumpers
        const ball203 = Math.abs(Math.sin(t * spd * 2.5));
        if (Math.abs(pos - ball203) < 0.02) { r = 255; g = 255; b = 255; }
        else {
          // bumpers
          const bumpers = [0.2, 0.5, 0.8];
          for (const bp of bumpers) {
            if (Math.abs(pos - bp) < 0.015) {
              r = col[0]; g = col[1]; b = col[2];
            }
          }
        }
        break;
      }
      case 204: { // PS Dancing Shadows — particle dancing shadows
        const shadow204 = pnoise(i, spd * 1.8);
        const mc204 = mixC(col, [0,0,0], shadow204 * shadow204);
        r = mc204[0] * 0.8; g = mc204[1] * 0.8; b = mc204[2] * 0.8; break;
      }
      case 205: { // PS Fireworks 1D — particle fireworks 1D
        const burst205 = pnoise(i, spd * 7);
        if (burst205 > 0.85) {
          const bright205 = (burst205 - 0.85) / 0.15;
          const h205 = (seeds[i] * 360 + t * 90) % 360;
          [r, g, b] = hsvToRgb(h205, 1, bright205);
        }
        break;
      }
      case 206: { // PS Sparkler (alt) — particle sparkler
        const sp206 = pnoise(i, spd * 12);
        if (sp206 > 0.82) {
          const bright206 = (sp206 - 0.82) / 0.18;
          r = 255 * bright206; g = 230 * bright206; b = 180 * bright206;
        }
        break;
      }
      case 207: { // PS Hourglass — sand falling through hourglass
        const half = (t * spd * 0.1) % 1;
        if (pos < half * 0.5) {
          r = 200; g = 180; b = 100; // sand at bottom
        } else if (pos > 1 - (1 - half) * 0.5) {
          r = 200; g = 180; b = 100; // sand at top
        } else if (Math.abs(pos - 0.5) < 0.01) {
          r = 200 * (1 - half); g = 180 * (1 - half); b = 100 * (1 - half); // falling grain
        }
        break;
      }
      case 208: { // PS Spray 1D — spraying particles outward
        const spray208 = ((seeds[i] + t * spd * 0.8) % 1);
        const bright208 = Math.max(0, 1 - spray208 * 2);
        r = col[0] * bright208; g = col[1] * bright208; b = col[2] * bright208; break;
      }
      case 209: { // PS 1D Balance — balancing particles
        const bal = (Math.sin(t * spd * 1.2) + 1) / 2;
        const d209 = Math.abs(pos - bal);
        if (d209 < 0.1) {
          const bright209 = 1 - d209 / 0.1;
          r = col[0] * bright209; g = col[1] * bright209; b = col[2] * bright209;
        }
        break;
      }
      case 210: { // PS Chase (alt) — particle chase pattern
        const cp210 = ((pos - t * spd * 0.5) % 0.2 + 0.2) % 0.2;
        if (cp210 < 0.06) {
          const glow210 = 1 - cp210 / 0.06;
          r = col[0] * glow210; g = col[1] * glow210; b = col[2] * glow210;
        }
        break;
      }
      case 211: { // PS Starburst (alt) — expanding starburst
        const phase211 = (t * spd * 0.4) % 1;
        const center211 = 0.5;
        const expand211 = phase211 * 0.5;
        const d211 = Math.abs(pos - center211);
        if (Math.abs(d211 - expand211) < 0.025) {
          const fade211 = Math.pow(1 - phase211, 1.5);
          const h211 = (d211 * 720 + t * 60) % 360;
          [r, g, b] = hsvToRgb(h211, 1, fade211);
        }
        break;
      }
      case 212: { // PS GEQ 1D (alt) — particle GEQ
        const bar212 = Math.floor(pos * 16);
        const h212 = Math.sin(t * spd * (2.2 + bar212 * 0.4) + bar212 * 0.8) * 0.5 + 0.5;
        [r, g, b] = hsvToRgb((bar212 / 16) * 200, 1, h212); break;
      }
      case 213: { // PS Fire 1D (alt) — particle fire
        const pf213 = clamp(
          (1 - pos) * (0.65 + 0.35 * pnoise(i, spd * 6)) + (Math.random() - 0.5) * 0.12,
          0, 1
        );
        r = 255 * pf213; g = 100 * pf213 * pf213; b = 10 * pf213 * pf213 * pf213; break;
      }
      case 214: { // PS Sonic Stream — flowing sonic wave
        const ss = Math.sin(pos * Math.PI * (6 + intv * 8) + t * spd * 4) * 0.5 + 0.5;
        const mc214 = mixC(col, col2, ss);
        r = mc214[0]; g = mc214[1]; b = mc214[2]; break;
      }
      case 215: { // PS Sonic Boom — expanding shockwave
        const boom = (t * spd * 0.3) % 1;
        const d215 = Math.abs(pos - 0.5);
        if (Math.abs(d215 - boom * 0.5) < 0.03) {
          const fade215 = Math.pow(1 - boom, 2);
          r = 255 * fade215; g = 255 * fade215; b = 255 * fade215;
        }
        break;
      }
      case 216: { // PS Springy — spring-like oscillating particles
        let lit216 = 0;
        for (let sp = 0; sp < 4; sp++) {
          const springPos = (Math.sin(t * spd * (2 + sp * 0.5) + sp * 1.5) + 1) / 2;
          const dampen = 0.8 + 0.2 * Math.cos(t * spd * 0.3 + sp);
          if (Math.abs(pos - springPos * dampen) < 0.02) lit216 = 1;
        }
        if (lit216) [r, g, b] = col;
        break;
      }
      case 217: { // PS Galaxy — spiral galaxy pattern
        const angle217 = pos * Math.PI * 4 + t * spd * 0.5;
        const spiral = Math.sin(angle217) * 0.5 + 0.5;
        const star = pnoise(i, spd * 3) > 0.8 ? 1 : 0;
        const gal = spiral * 0.4 + star * 0.6;
        [r, g, b] = hsvToRgb((pos * 240 + t * 10) % 360, 0.7, gal); break;
      }

      // ── SupaFire Visualizer ──────────────────────────────────────────────
      case 218: { // SupaFire Visualizer — white comet on black
        const cHead = ((t * spd * 0.65) % 1.25) - 0.1;
        const cTrail = 0.20 + intv * 0.25;
        const cDist = cHead - pos;
        if (cDist >= 0 && cDist <= cTrail) {
          const glow = Math.pow(1.0 - cDist / cTrail, 1.8);
          r = Math.round(255 * glow); g = Math.round(255 * glow); b = Math.round(255 * glow);
        } else if (cDist > -0.025 && cDist < 0) {
          const lead = 1 + cDist / 0.025;
          r = Math.round(160 * lead); g = Math.round(200 * lead); b = Math.round(255 * lead);
        }
        break;
      }

      // ── Default: use the user's colors with gentle flowing animation ─────
      default: {
        // Instead of rainbow, use the user's col/col2 with flowing variation
        // so unimplemented effects still look unique to the chosen palette.
        const flow = Math.sin(pos * Math.PI * 4 + t * spd * 2) * 0.5 + 0.5;
        const bright = 0.5 + 0.5 * Math.sin(pos * Math.PI * 2 - t * spd * 1.3);
        const mc = mixC(col, col2, flow);
        r = mc[0] * bright; g = mc[1] * bright; b = mc[2] * bright;
      }
    }

    push(r, g, b);
  }
  return pixels;
}

// ============================================================================
// Static file server
// ============================================================================
function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let urlPath = url.pathname;

  // Root → shell
  if (urlPath === '/') urlPath = '/app/shell.htm';
  if (urlPath === '/shell') {
    res.writeHead(302, { Location: '/app/shell.htm' });
    res.end();
    return;
  }

  // Path traversal prevention
  const filePath = path.resolve(STATIC_ROOT, '.' + urlPath);
  if (!filePath.startsWith(STATIC_ROOT + path.sep) && filePath !== STATIC_ROOT) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

// ============================================================================
// Minimal WebSocket server (zero dependencies, RFC 6455)
// ============================================================================
const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const wsClients = new Set();

function wsUpgrade(req, socket, head) {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }

  const accept = crypto.createHash('sha1')
    .update(key + WS_MAGIC)
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n'
  );

  const client = { socket, buffer: Buffer.alloc(0) };
  wsClients.add(client);

  // Process any data that arrived during the upgrade handshake
  if (head && head.length > 0) {
    client.buffer = Buffer.concat([client.buffer, head]);
    wsProcessFrames(client);
  }

  socket.on('data', (data) => {
    client.buffer = Buffer.concat([client.buffer, data]);
    wsProcessFrames(client);
  });
  socket.on('close', ()  => { wsClients.delete(client); log('WS', '/ws', 'disconnected (' + wsClients.size + ' remaining)'); });
  socket.on('error', (e) => { wsClients.delete(client); log('WS', '/ws', 'error: ' + (e.message || 'unknown')); });

  socket.setNoDelay(true);

  log('WS', '/ws', 'connected (' + wsClients.size + ' total)');

  // Send initial full state
  refreshInfo();
  wsSend(client, JSON.stringify({ state: deviceState.state, info: deviceState.info }));
}

function wsProcessFrames(client) {
  while (true) {
    const frame = wsParseFrame(client.buffer);
    if (!frame) break;
    client.buffer = client.buffer.subarray(frame.consumed);

    if (frame.opcode === 0x01) {             // Text frame = JSON command
      try { applyCommand(JSON.parse(frame.payload.toString())); } catch { /* ignore */ }
    } else if (frame.opcode === 0x08) {      // Close
      wsSendFrame(client, Buffer.alloc(0), 0x08);
      client.socket.end();
    } else if (frame.opcode === 0x09) {      // Ping → Pong
      wsSendFrame(client, frame.payload, 0x0A);
    }
  }
}

function wsParseFrame(buf) {
  if (buf.length < 2) return null;
  const opcode = buf[0] & 0x0F;
  const masked = (buf[1] & 0x80) !== 0;
  let payloadLen = buf[1] & 0x7F;
  let offset = 2;

  if (payloadLen === 126) {
    if (buf.length < 4) return null;
    payloadLen = buf.readUInt16BE(2);
    offset = 4;
  } else if (payloadLen === 127) {
    if (buf.length < 10) return null;
    payloadLen = Number(buf.readBigUInt64BE(2));
    offset = 10;
  }

  const totalLen = offset + (masked ? 4 : 0) + payloadLen;
  if (buf.length < totalLen) return null;

  let payload;
  if (masked) {
    const mask = buf.subarray(offset, offset + 4);
    offset += 4;
    payload = Buffer.allocUnsafe(payloadLen);
    for (let i = 0; i < payloadLen; i++) payload[i] = buf[offset + i] ^ mask[i & 3];
  } else {
    payload = buf.subarray(offset, offset + payloadLen);
  }
  return { opcode, payload, consumed: totalLen };
}

function wsSendFrame(client, data, opcode) {
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const len = payload.length;
  let header;

  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(len, 6);
  }
  try { client.socket.write(Buffer.concat([header, payload])); } catch { /* disconnected */ }
}

function wsSend(client, text) { wsSendFrame(client, text, 0x01); }
function wsSendBinary(client, buf) { wsSendFrame(client, buf, 0x02); }

function wsBroadcast(text) {
  for (const client of wsClients) wsSend(client, text);
}

function wsBroadcastBinary(buf) {
  for (const client of wsClients) wsSendBinary(client, buf);
}

// ============================================================================
// Live update loop (10 Hz)
//
// Ticks night-light countdown, refreshes volatile info fields, generates
// audio simulation, and optionally sends liveview binary frames.
//
// EXTENSION: Add any periodic simulation logic here — e.g. playlist
// advancement, transition animations, scheduled preset changes.
// ============================================================================
let liveInterval = null;

function startLiveLoop() {
  liveInterval = setInterval(() => {
    if (wsClients.size === 0) return; // no clients, skip work

    // Night-light countdown
    tickNightLight();

    // Audio simulation
    if (AUDIO_ON) {
      generateAudioFrame();
      // Push audio data as a lightweight JSON message
      // EXTENSION: The frontend can listen for messages with an `audio` key
      // and use it to drive visualizations (bars, beat flash, etc.)
      wsBroadcast(JSON.stringify({
        audio: {
          vol: audioFrame.vol,
          fft: audioFrame.fft,
          beat: audioFrame.beat,
        }
      }));
    }

    // Liveview binary frames (LED pixel data for canvas)
    if (LIVEVIEW_ON) {
      const pixels = generateLiveviewPixels();
      // WLED liveview format: [2 (type), count_hi, count_lo, R, G, B, ...]
      const count = pixels.length / 3;
      const buf = Buffer.allocUnsafe(3 + pixels.length);
      buf[0] = 2; // type: 1D LED data
      buf[1] = (count >> 8) & 0xFF;
      buf[2] = count & 0xFF;
      for (let i = 0; i < pixels.length; i++) buf[3 + i] = pixels[i];
      wsBroadcastBinary(buf);
    }
  }, LIVE_TICK_MS);
}

// ============================================================================
// Logging
// ============================================================================
function log(method, url, status) {
  const t = new Date().toLocaleTimeString('en-US', { hour12: false });
  console.log(`  ${t}  ${method.padEnd(5)} ${url} \u2192 ${status}`);
}

// ============================================================================
// Network helpers
// ============================================================================
function getIPv4() {
  const ifaces = os.networkInterfaces();
  const addrs = [];
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) addrs.push(iface.address);
    }
  }
  return addrs;
}

// ============================================================================
// Server startup
// ============================================================================
loadState();

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname.startsWith('/json') || pathname === '/presets.json' || pathname === '/reset' || pathname.startsWith('/settings')) {
    handleAPI(req, res);
  } else {
    serveStatic(req, res);
  }
});

server.on('upgrade', (req, socket, head) => {
  const wsPath = new URL(req.url, 'http://localhost').pathname;
  if (wsPath === '/ws') {
    wsUpgrade(req, socket, head);
  } else {
    socket.destroy();
  }
});

// ============================================================================
// Real WLED device discovery
//
// Passive: any valid WLED UDP sync packet from a foreign IP registers that
//   device into discoveredNodes, then fetches /json/info from it to get the
//   human-readable name.
// Active:  broadcastDiscovery() sends our notification packet as a broadcast;
//   real WLED devices on the LAN will see it, note us, and eventually send
//   their own notifications back (triggering passive registration above).
// ============================================================================
const discoveredNodes = new Map(); // ip → {name, ip, type, vid, lastSeen}
const NODE_TIMEOUT_MS = 90000;     // drop device if silent for 90 s

function registerNode(ip) {
  if (!ip || ip === '127.0.0.1' || ip === deviceState.info.ip) return;
  const now = Date.now();
  const existing = discoveredNodes.get(ip);
  if (existing) { existing.lastSeen = now; return; } // refresh TTL, skip re-fetch

  // New device — fetch its info for a real name
  const req = http.get('http://' + ip + '/json/info', (res) => {
    let body = '';
    res.on('data', d => { body += d; });
    res.on('end', () => {
      try {
        const info = JSON.parse(body);
        discoveredNodes.set(ip, {
          name: info.name || ('WLED @ ' + ip),
          ip,
          type: 32,
          vid: info.vid || 0,
          lastSeen: Date.now(),
        });
        log('DISC', ip, 'found: ' + (info.name || 'WLED'));
      } catch { /* malformed — ignore */ }
    });
  });
  req.setTimeout(3000, () => req.destroy());
  req.on('error', () => { /* unreachable — don't add */ });
}

function pruneNodes() {
  const cutoff = Date.now() - NODE_TIMEOUT_MS;
  for (const [ip, node] of discoveredNodes) {
    if (node.lastSeen < cutoff) discoveredNodes.delete(ip);
  }
}

// Tracks IPs already probed this session so we don't hammer the same host
// repeatedly; cleared on subnet change (IP reassignment is uncommon).
const _scannedIPs = new Set();
let _lastScanSubnet = '';

// Active device discovery via HTTP — probes every host on the local /24 with
// a short timeout.  Does NOT send any UDP packets, so real devices are never
// modified.  Passive UDP discovery (registerNode in the message handler below)
// still catches devices that announce themselves via sync packets.
function broadcastDiscovery() {
  const selfIP = deviceState.info.ip;
  if (!selfIP || selfIP === '127.0.0.1') return;
  const parts = selfIP.split('.');
  if (parts.length !== 4) return;
  const base = parts.slice(0, 3).join('.') + '.';

  // Reset cache when our own subnet changes (e.g. DHCP re-lease)
  if (base !== _lastScanSubnet) {
    _scannedIPs.clear();
    _lastScanSubnet = base;
  }

  for (let i = 1; i <= 254; i++) {
    const ip = base + i;
    if (ip === selfIP || _scannedIPs.has(ip)) continue;
    _scannedIPs.add(ip);

    const req = http.get('http://' + ip + '/json/info', (res) => {
      let body = '';
      res.on('data', d => { body += d; });
      res.on('end', () => {
        try {
          const info = JSON.parse(body);
          if (!info.ver) return; // not a WLED device
          const existing = discoveredNodes.get(ip);
          if (existing) { existing.lastSeen = Date.now(); return; }
          discoveredNodes.set(ip, {
            name: info.name || ('WLED @ ' + ip),
            ip, type: 32, vid: info.vid || 0,
            lastSeen: Date.now(),
          });
          log('DISC', ip, 'HTTP scan: ' + (info.name || 'WLED'));
        } catch { /* not JSON or not WLED — ignore */ }
      });
    });
    req.setTimeout(800, () => req.destroy());
    req.on('error', () => { /* host unreachable — ignore */ });
  }
}

// ============================================================================
// UDP Discovery & Sync (port 21324)
//
// WLED firmware uses UDP port 21324 for state synchronisation.
// The dev server is intentionally RECEIVE-ONLY for UDP:
//   - Responds to WLED discovery probes (4-byte "WLED" magic)
//   - Accepts incoming UDP state packets and applies them to device state
//   - Registers any foreign WLED device (passive discovery)
// The server does NOT broadcast state changes — see broadcastDiscovery() for
// active discovery via HTTP which does not affect real device state.
// ============================================================================
const UDP_PORT = 21324;
let udpServer = null;

function startUDP(selfIP) {
  udpServer = dgram.createSocket({ type: 'udp4', reuseAddr: true });

  udpServer.on('message', (msg, rinfo) => {
    // Ignore our own broadcast to avoid state feedback loops
    if (rinfo.address === deviceState.info.ip || rinfo.address === '127.0.0.1') return;

    // WLED discovery probe: 4 bytes "WLED" (0x57 0x4C 0x45 0x44)
    if (msg.length >= 4 && msg[0] === 0x57 && msg[1] === 0x4C && msg[2] === 0x45 && msg[3] === 0x44) {
      // Respond with a WLED notification packet
      const reply = buildNotifyPacket(selfIP);
      udpServer.send(reply, rinfo.port, rinfo.address, () => {});
      log('UDP', 'discovery reply → ' + rinfo.address + ':' + rinfo.port);
      return;
    }

    // WLED UDP sync packet: first byte is protocol version (0-2)
    // Accept incoming sync packets and apply state; also register the sender
    if (msg.length >= 24 && msg[0] <= 2) {
      const callMode = msg[1];
      const bri = msg[2];
      const col0 = [msg[3], msg[4], msg[5]];
      const fx = msg[10];
      const speed = msg[11];
      const intensity = msg[12];
      log('UDP', 'sync recv from ' + rinfo.address + ' bri=' + bri + ' fx=' + fx);

      // Register any foreign WLED device we hear from
      registerNode(rinfo.address);

      if (deviceState.state.udpn.recv) {
        deviceState.state.bri = bri;
        if (deviceState.state.seg[0]) {
          deviceState.state.seg[0].col[0] = [col0[0], col0[1], col0[2]];
          deviceState.state.seg[0].fx = fx;
          deviceState.state.seg[0].sx = speed;
          deviceState.state.seg[0].ix = intensity;
        }
        wsBroadcast(JSON.stringify({ state: deviceState.state, info: deviceState.info }));
        scheduleSave();
      }
      return;
    }
  });

  udpServer.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log('  UDP:       port ' + UDP_PORT + ' in use (skipped)');
    } else {
      console.log('  UDP:       error — ' + err.message);
    }
  });

  udpServer.bind(UDP_PORT, '0.0.0.0', () => {
    try { udpServer.setBroadcast(true); } catch {}
  });
}

// Build a WLED-compatible notification packet.
// Byte layout matches WLED firmware udp.cpp (compatibility version byte = 12,
// 41-byte minimum: 41 bytes covers sync groups at byte 36 + CCT + segment header).
function buildNotifyPacket() {
  const s   = deviceState.state;
  const seg = (s.seg && s.seg[0]) || {};
  const c0  = (seg.col && seg.col[0]) || [128, 128, 128];
  const c1  = (seg.col && seg.col[1]) || [0, 0, 0];
  const c2  = (seg.col && seg.col[2]) || [0, 0, 0];
  const sgrp = (s.udpn && s.udpn.sgrp) || 1;
  const buf = Buffer.alloc(41, 0);
  buf[0]  = 0;                              // protocol: wled notifier (not WARLS)
  buf[1]  = 1;                              // callMode: CALL_MODE_DIRECT_CHANGE
  buf[2]  = s.bri || 0;                     // brightness
  buf[3]  = c0[0]; buf[4]  = c0[1]; buf[5] = c0[2]; // primary RGB
  buf[6]  = (s.nl && s.nl.on) ? 1 : 0;     // nightlight active
  buf[7]  = (s.nl && s.nl.dur) || 0;        // nightlight delay minutes
  buf[8]  = seg.fx  || 0;                   // effect mode index
  buf[9]  = seg.sx  || 0;                   // speed
  buf[10] = 0;                              // W of primary (RGB-only = 0)
  buf[11] = 12;                             // compat version byte (12 = current)
  buf[12] = c1[0]; buf[13] = c1[1]; buf[14] = c1[2]; // secondary RGB
  buf[15] = 0;                              // secondary W
  buf[16] = seg.ix  || 0;                   // intensity
  buf[17] = 7;  buf[18] = 0;               // transition delay (7 × 10 ms = 70 ms)
  buf[19] = seg.pal || 0;                   // palette
  buf[20] = c2[0]; buf[21] = c2[1]; buf[22] = c2[2]; // tertiary RGB
  buf[23] = 0;                              // tertiary W
  // buf[24] = followUp (0), buf[25-35] = timebase/time sync (zeroed, not critical)
  buf[36] = sgrp;                           // sync group bitmask
  buf[37] = 255;                            // CCT type: 255 = not valid / no CCT
  buf[38] = 0;                              // CCT value
  buf[39] = 0;                              // num active segments in this packet
  buf[40] = 36;                             // UDP_SEG_SIZE (36 bytes per segment)
  return buf;
}

// UDP notify — sends a broadcast sync packet to 255.255.255.255:21324 when
// udpn.send is enabled.  Real WLED devices on the LAN with sync-receive and a
// matching group will adopt the state change, mirroring what a real device does.
function udpNotify() {
  if (!udpServer) return;
  const udpn = deviceState.state.udpn;
  if (!udpn || !udpn.send) return;
  const packet = buildNotifyPacket();
  try {
    udpServer.send(packet, 0, packet.length, UDP_PORT, '255.255.255.255', () => {});
  } catch (e) { /* ignore send errors */ }
}

// Graceful shutdown
function shutdown() {
  clearInterval(liveInterval);
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (udpServer) { try { udpServer.close(); } catch {} }
  saveState();
  process.exit(0);
}
process.on('SIGINT',  shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, '0.0.0.0', () => {
  const ips = getIPv4();
  if (ips.length) deviceState.info.ip = ips[0];

  startLiveLoop();

  console.log('');
  console.log('  \u250C\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2510');
  console.log('  \u2502  WLED Simulator  \u00B7  Development Server  \u2502');
  console.log('  \u2514\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2518');
  console.log('');
  console.log('  Local:     http://localhost:' + PORT + '/app/shell.htm');
  ips.forEach(ip => {
    console.log('  Network:   http://' + ip + ':' + PORT + '/app/shell.htm');
  });
  console.log('');
  console.log('  Serving:   ' + STATIC_ROOT);
  console.log('  Simulator: ' + EFFECTS.length + ' effects, ' + PALETTES.length + ' palettes, ' + Object.keys(presets).length + ' presets');
  console.log('  LEDs:      ' + LED_COUNT);
  console.log('  Audio:     ' + (AUDIO_ON ? 'ON (10 Hz envelope + FFT)' : 'off  (set AUDIO=1 to enable)'));
  console.log('  Liveview:  ' + (LIVEVIEW_ON ? 'ON (binary frames)' : 'off  (set LIVEVIEW=0 to disable)'));
  console.log('  UDP Sync:  port 21324 (receive-only — no state broadcast)');
  console.log('  Discovery: HTTP scan of local /24 on startup + every 5 min');
  console.log('  State:     ' + STATE_FILE);
  console.log('');
  console.log('  Press Ctrl+C to stop.\n');

  // Start UDP listener for passive discovery (real devices announcing themselves)
  startUDP(ips[0] || '127.0.0.1');

  // Initial HTTP subnet scan — delay 1 s so the server IP is fully resolved
  setTimeout(broadcastDiscovery, 1000);
  // Periodic rescan: clear the IP cache every 5 min so newly-joined devices
  // are picked up without requiring a server restart.
  setInterval(() => { _scannedIPs.clear(); broadcastDiscovery(); pruneNodes(); }, 300000);

  if (OPEN_BROWSER) {
    const url = 'http://localhost:' + PORT + '/app/shell.htm';
    const { spawn: spawnChild } = require('child_process');
    const openArgs = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
                   : process.platform === 'darwin' ? ['open', [url]]
                   : ['xdg-open', [url]];
    try { spawnChild(openArgs[0], openArgs[1], { detached: true, stdio: 'ignore' }).unref(); } catch {}
  }
});

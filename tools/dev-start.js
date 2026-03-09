#!/usr/bin/env node
/**
 * Combined development launcher — runs the WLED simulator + file watcher
 * together in a single terminal window.
 *
 * What it starts:
 *   1. dev-server.js  — static file server + WLED device simulator
 *   2. cdata.js watch — rebuilds html_*.h headers when source files change
 *      (skipped with --no-watch flag, since dev-server serves raw files)
 *
 * All environment variables supported by dev-server.js are forwarded
 * (PORT, LED_COUNT, AUDIO, LIVEVIEW, OPEN_BROWSER).
 *
 * Usage:
 *   node tools/dev-start.js             # server + watcher
 *   node tools/dev-start.js --no-watch  # server only (faster startup)
 *   npm run dev:start                   # via npm script
 */
'use strict';

const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const noWatch = args.includes('--no-watch');

const children = [];

// ── Helper: spawn a labeled child process ───────────────────────────
function run(label, cmd, cmdArgs) {
  const child = spawn(cmd, cmdArgs, {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env },
    windowsHide: true,
  });

  const prefix = `[${label}] `;

  child.stdout.on('data', (data) => {
    for (const line of data.toString().split('\n')) {
      if (line.trim()) process.stdout.write(prefix + line + '\n');
    }
  });
  child.stderr.on('data', (data) => {
    for (const line of data.toString().split('\n')) {
      if (line.trim()) process.stderr.write(prefix + line + '\n');
    }
  });
  child.on('exit', (code) => {
    console.log(prefix + 'exited (code ' + code + ')');
  });

  children.push(child);
  return child;
}

// ── Graceful shutdown ───────────────────────────────────────────────
function shutdown() {
  for (const child of children) {
    try { child.kill('SIGTERM'); } catch {}
  }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// ── Start processes ─────────────────────────────────────────────────
console.log('');
console.log('  Starting WLED development environment...');
console.log('');

// 1. Simulator + static file server
run('server', process.execPath, [path.join(__dirname, 'dev-server.js')]);

// 2. File watcher (rebuilds .h headers on source changes)
if (!noWatch) {
  run('watch', process.execPath, [
    path.join(ROOT, 'node_modules', 'nodemon', 'bin', 'nodemon.js'),
    '-e', 'js,html,htm,css,png,jpg,gif,ico',
    '-w', 'wled00/data/',
    '-w', 'tools/cdata.js',
    '--delay', '1',
    '-x', 'node tools/cdata.js',
  ]);
} else {
  console.log('  File watcher disabled (--no-watch).\n');
}

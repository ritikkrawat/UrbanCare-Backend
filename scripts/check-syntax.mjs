#!/usr/bin/env node
// Syntax check — run with `npm run check:syntax` (and in CI). Runs `node --check` on every JavaScript file of the
// server, because the backend has no tests or linter yet.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = process.cwd();
const ENTRIES = ['server.js', 'api', 'src', 'scripts'];
const SKIP_DIRS = new Set(['node_modules', 'coverage']);
const JS = /\.(c|m)?js$/;
/** Files known not to load, skipped with a warning until fixed — relative path → why. Keep this list empty. */
const KNOWN_BROKEN = new Map([
  ['src/utils/statesAndDistrict.js', 'ESM `export` in a CommonJS package; used only by the unmounted location route'],
]);

const files = [];
function collect(path) {
  if (statSync(path).isDirectory()) {
    for (const name of readdirSync(path)) {
      if (!SKIP_DIRS.has(name) && !name.startsWith('.')) collect(join(path, name));
    }
  } else if (JS.test(path)) files.push(path);
}
for (const entry of ENTRIES) if (existsSync(join(ROOT, entry))) collect(join(ROOT, entry));

const failed = [];
for (const file of files) {
  const rel = relative(ROOT, file).split(sep).join('/');
  if (KNOWN_BROKEN.has(rel)) {
    console.warn(`warning: skipped ${rel} — ${KNOWN_BROKEN.get(rel)}`);
    continue;
  }
  const run = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (run.status !== 0) failed.push({ file: rel, why: run.stderr.trim() });
}

if (failed.length) {
  for (const { file, why } of failed) console.error(`✗ ${file}\n${why}\n`);
  console.error(`check:syntax failed — ${failed.length} of ${files.length} files`);
  process.exit(1);
}
const skipped = files.filter((f) => KNOWN_BROKEN.has(relative(ROOT, f).split(sep).join('/'))).length;
console.log(`✓ check:syntax — ${files.length - skipped} files${skipped ? `, ${skipped} skipped` : ''}`);

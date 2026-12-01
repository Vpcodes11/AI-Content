// Builds dist/terrarium-playables.zip and checks it against YouTube Playables bundle rules.
// Run: node tools/build.js
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, statSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'dist');
const stage = join(out, 'bundle');
const FILES = ['index.html', 'style.css', 'src'];

rmSync(out, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const f of FILES) cpSync(join(root, f), join(stage, f), { recursive: true });

const MiB = 1024 * 1024;
const problems = [];
const warnings = [];
let total = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) { walk(p); continue; }
    const rel = relative(stage, p);
    total += st.size;
    if (!/^[A-Za-z0-9_.\-/]+$/.test(rel)) problems.push(`bad filename: ${rel}`);
    if (st.size >= 30 * MiB) problems.push(`file over 30 MiB: ${rel}`);
    else if (st.size >= 512 * 1024) warnings.push(`file over 512 KiB (SHOULD limit): ${rel}`);
  }
}
walk(stage);
if (total >= 30 * MiB) problems.push(`initial bundle ${total} bytes is over 30 MiB`);
else if (total >= 15 * MiB) warnings.push('initial bundle over 15 MiB (SHOULD limit)');

if (problems.length) {
  console.error('Bundle check FAILED:\n  ' + problems.join('\n  '));
  process.exit(1);
}
const zip = join(out, 'terrarium-playables.zip');
execFileSync('zip', ['-qr9', zip, '.'], { cwd: stage });
console.log(`ok - ${zip}`);
console.log(`   ${(total / 1024).toFixed(1)} KiB uncompressed, ${(statSync(zip).size / 1024).toFixed(1)} KiB zipped`);
for (const w of warnings) console.warn('   warning: ' + w);

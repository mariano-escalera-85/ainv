#!/usr/bin/env node
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function run(label, cmd, args) {
  console.log(`\n=== ${label} ===`);
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
}

run('Sync skills', 'node', ['scripts/sync-skills.mjs']);
run('Install extensions', 'node', ['scripts/install-extensions.mjs']);
run('Run tests', 'npm', ['test']);

console.log('\nainv setup complete.');

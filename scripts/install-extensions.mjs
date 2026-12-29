#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const EXTENSIONS_DIR = path.join(ROOT, 'extensions');
const passthroughArgs = process.argv.slice(2);

if (!fs.existsSync(EXTENSIONS_DIR)) {
  console.log('No extensions/ directory found.');
  process.exit(0);
}

const entries = fs.readdirSync(EXTENSIONS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
let installed = 0;

for (const entry of entries) {
  const extDir = path.join(EXTENSIONS_DIR, entry.name);
  const pkgPath = path.join(extDir, 'package.json');
  if (!fs.existsSync(pkgPath)) continue;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  if (!pkg.scripts || !pkg.scripts['install:antigravity']) continue;

  console.log(`\nInstalling extension: ${pkg.publisher ? `${pkg.publisher}.` : ''}${pkg.name} (${extDir})`);
  const npmArgs = ['--prefix', extDir, 'run', 'install:antigravity'];
  if (passthroughArgs.length > 0) {
    npmArgs.push('--', ...passthroughArgs);
  }
  execFileSync('npm', npmArgs, { stdio: 'inherit' });
  installed += 1;
}

if (installed === 0) {
  console.log('No extensions with install:antigravity script found.');
} else {
  console.log(`\nInstalled ${installed} extension(s).`);
}

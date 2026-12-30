#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function scanGroup(groupDir, { isExtension = false } = {}, errors, checked) {
  const absGroup = path.join(ROOT, groupDir);
  if (!fs.existsSync(absGroup)) return;

  for (const entry of fs.readdirSync(absGroup, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const pkgPath = path.join(absGroup, entry.name, 'package.json');
    if (!fs.existsSync(pkgPath)) continue;

    const relPkg = path.relative(ROOT, pkgPath);
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    checked.push(relPkg);

    if (pkg.dependencies && Object.keys(pkg.dependencies).length > 0) {
      errors.push(`${relPkg}: must keep zero runtime dependencies (found: ${Object.keys(pkg.dependencies).join(', ')})`);
    }

    if (isExtension) {
      if (!pkg.name || typeof pkg.name !== 'string' || pkg.name.includes('@') || pkg.name.includes('/')) {
        errors.push(`${relPkg}: extension "name" must be unscoped (no "@" or "/"), got "${pkg.name}"`);
      }
      if (!pkg.publisher || typeof pkg.publisher !== 'string' || !pkg.publisher.trim()) {
        errors.push(`${relPkg}: extension "publisher" must be a non-empty string`);
      }
    }
  }
}

const errors = [];
const checked = [];

scanGroup('packages', { isExtension: false }, errors, checked);
scanGroup('extensions', { isExtension: true }, errors, checked);

console.log(`Workspace manifests checked: ${checked.join(', ') || '(none)'}`);

if (errors.length > 0) {
  console.error('\nWorkspace guardrail errors:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('Workspace guardrails passed.');

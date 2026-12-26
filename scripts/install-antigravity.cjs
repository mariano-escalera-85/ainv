#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const extId = `${pkg.publisher}.${pkg.name}`;
const folderName = `${extId}-${pkg.version}`;

const ANTIGRAVITY_EXT_ROOT = path.join(os.homedir(), '.antigravity', 'extensions');
const TARGET_DIR = path.join(ANTIGRAVITY_EXT_ROOT, folderName);
const EXTENSIONS_JSON = path.join(ANTIGRAVITY_EXT_ROOT, 'extensions.json');

if (!fs.existsSync(ANTIGRAVITY_EXT_ROOT)) {
    throw new Error(`No existe ${ANTIGRAVITY_EXT_ROOT}. ¿Está instalado Antigravity IDE?`);
}

// 1. Limpiar versiones previas del mismo extId
for (const entry of fs.readdirSync(ANTIGRAVITY_EXT_ROOT)) {
    if (entry.startsWith(`${extId}-`)) {
        fs.rmSync(path.join(ANTIGRAVITY_EXT_ROOT, entry), { recursive: true, force: true });
    }
}

// 2. Copiar archivos de la extensión
fs.mkdirSync(TARGET_DIR, { recursive: true });
for (const entry of ['package.json', 'README.md', 'LICENSE', 'src', 'media']) {
    fs.cpSync(path.join(ROOT, entry), path.join(TARGET_DIR, entry), { recursive: true });
}

// 3. Registrar en extensions.json con respaldo previo
let list = [];
if (fs.existsSync(EXTENSIONS_JSON)) {
    const raw = fs.readFileSync(EXTENSIONS_JSON, 'utf8');
    fs.writeFileSync(`${EXTENSIONS_JSON}.bak`, raw);
    list = JSON.parse(raw);
}

list = list.filter((item) => !(item && item.identifier && item.identifier.id === extId));
list.push({
    identifier: { id: extId },
    version: pkg.version,
    location: {
        $mid: 1,
        path: TARGET_DIR,
        scheme: 'file',
    },
    relativeLocation: folderName,
    metadata: {
        isApplicationScoped: false,
        isMachineScoped: false,
        isBuiltin: false,
        installedTimestamp: Date.now(),
        pinned: false,
        source: 'vsix',
    },
});

fs.writeFileSync(EXTENSIONS_JSON, JSON.stringify(list));

console.log(`Instalada extensión ${extId}@${pkg.version} en:`);
console.log(`  ${TARGET_DIR}`);
console.log(`Registrada en: ${EXTENSIONS_JSON} (respaldo en .bak)`);
console.log('Recarga Antigravity IDE: Ctrl+Shift+P -> Developer: Reload Window');

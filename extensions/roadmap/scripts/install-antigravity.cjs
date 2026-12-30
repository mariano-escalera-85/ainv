#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const CORE_ROOT = path.resolve(ROOT, '..', '..', 'packages', 'roadmap-core');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const extId = `${pkg.publisher}.${pkg.name}`;
const folderName = `${extId}-${pkg.version}`;
const LEGACY_EXT_IDS = ['mariano-escalera.github-roadmap-tree'];

function resolveTargetRoots(argv) {
    const dirArg = argv.find((a) => a.startsWith('--dir='));
    if (dirArg) {
        const custom = path.resolve(dirArg.slice('--dir='.length).trim());
        if (!fs.existsSync(custom)) {
            throw new Error(`No existe el directorio indicado: ${custom}`);
        }
        return [custom];
    }

    const candidates = [
        path.join(os.homedir(), '.antigravity-ide', 'extensions'),
        path.join(os.homedir(), '.antigravity', 'extensions'),
    ];
    const found = candidates.filter((dir) => fs.existsSync(dir));
    if (found.length === 0) {
        throw new Error(`No se encontró ningún directorio de extensiones en: ${candidates.join(', ')}`);
    }
    return found;
}

function installIntoRoot(extRoot) {
    const targetDir = path.join(extRoot, folderName);
    const extensionsJson = path.join(extRoot, 'extensions.json');

    // 1. Limpiar versiones previas del mismo extId y de IDs legados
    const idsToClean = [extId, ...LEGACY_EXT_IDS];
    for (const entry of fs.readdirSync(extRoot)) {
        if (idsToClean.some((id) => entry.startsWith(`${id}-`))) {
            fs.rmSync(path.join(extRoot, entry), { recursive: true, force: true });
        }
    }

    // 2. Copiar archivos de la extensión y núcleo compartido roadmap-core (sin bundler)
    fs.mkdirSync(targetDir, { recursive: true });
    for (const entry of ['package.json', 'README.md', 'LICENSE', 'src', 'media']) {
        fs.cpSync(path.join(ROOT, entry), path.join(targetDir, entry), { recursive: true });
    }
    const vendorCoreDir = path.join(targetDir, 'vendor', 'roadmap-core');
    fs.mkdirSync(vendorCoreDir, { recursive: true });
    for (const entry of ['package.json', 'src']) {
        fs.cpSync(path.join(CORE_ROOT, entry), path.join(vendorCoreDir, entry), { recursive: true });
    }

    // 3. Registrar en extensions.json con respaldo previo
    let list = [];
    if (fs.existsSync(extensionsJson)) {
        const raw = fs.readFileSync(extensionsJson, 'utf8');
        fs.writeFileSync(`${extensionsJson}.bak`, raw);
        list = JSON.parse(raw);
    }

    list = list.filter((item) => !(item && item.identifier && idsToClean.includes(item.identifier.id)));
    list.push({
        identifier: { id: extId },
        version: pkg.version,
        location: {
            $mid: 1,
            fsPath: targetDir,
            external: pathToFileURL(targetDir).href,
            path: targetDir,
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

    fs.writeFileSync(extensionsJson, JSON.stringify(list));

    console.log(`Instalada extensión ${extId}@${pkg.version} en:`);
    console.log(`  ${targetDir}`);
    console.log(`  Registrada en: ${extensionsJson} (respaldo en .bak)`);
}

const roots = resolveTargetRoots(process.argv.slice(2));
for (const extRoot of roots) {
    installIntoRoot(extRoot);
}
console.log('Recarga Antigravity IDE: Ctrl+Shift+P -> Developer: Reload Window');

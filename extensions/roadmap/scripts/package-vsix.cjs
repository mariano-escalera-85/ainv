#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const CORE_ROOT = path.resolve(ROOT, '..', '..', 'packages', 'roadmap-core');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const DIST = path.join(ROOT, 'dist');
const VSIX_NAME = `${pkg.name}-${pkg.version}.vsix`;
const VSIX_PATH = path.join(DIST, VSIX_NAME);

function escapeXml(s) {
    return String(s || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
}

const contentTypesXml = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json" />
  <Default Extension=".js" ContentType="application/javascript" />
  <Default Extension=".md" ContentType="text/markdown" />
  <Default Extension=".svg" ContentType="image/svg+xml" />
  <Default Extension=".vsixmanifest" ContentType="text/xml" />
</Types>
`;

const vsixManifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="${escapeXml(pkg.name)}" Version="${escapeXml(pkg.version)}" Publisher="${escapeXml(pkg.publisher)}" />
    <DisplayName>${escapeXml(pkg.displayName)}</DisplayName>
    <Description xml:space="preserve">${escapeXml(pkg.description)}</Description>
    <License>extension/LICENSE</License>
    <Tags>${escapeXml((pkg.keywords || []).join(','))}</Tags>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
  </Assets>
</PackageManifest>
`;

const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsix-stage-'));
const extDir = path.join(stageDir, 'extension');

try {
    fs.mkdirSync(extDir, { recursive: true });
    fs.mkdirSync(DIST, { recursive: true });

    fs.writeFileSync(path.join(stageDir, '[Content_Types].xml'), contentTypesXml);
    fs.writeFileSync(path.join(stageDir, 'extension.vsixmanifest'), vsixManifest);

    for (const entry of ['package.json', 'README.md', 'LICENSE', 'src', 'media']) {
        fs.cpSync(path.join(ROOT, entry), path.join(extDir, entry), { recursive: true });
    }
    const vendorCoreDir = path.join(extDir, 'vendor', 'roadmap-core');
    fs.mkdirSync(vendorCoreDir, { recursive: true });
    for (const entry of ['package.json', 'src']) {
        fs.cpSync(path.join(CORE_ROOT, entry), path.join(vendorCoreDir, entry), { recursive: true });
    }

    if (fs.existsSync(VSIX_PATH)) {
        fs.rmSync(VSIX_PATH, { force: true });
    }

    execFileSync('zip', ['-r', '-q', VSIX_PATH, '[Content_Types].xml', 'extension.vsixmanifest', 'extension'], {
        cwd: stageDir,
    });

    const sizeKb = (fs.statSync(VSIX_PATH).size / 1024).toFixed(1);
    console.log(`Empaquetado: ${VSIX_PATH} (${sizeKb} KB)`);
} finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
}

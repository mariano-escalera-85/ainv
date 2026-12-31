'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const EXT_ROOT = path.resolve(__dirname, '..');
const INSTALL_SCRIPT = path.join(EXT_ROOT, 'scripts', 'install-antigravity.cjs');
const PACKAGE_VSIX_SCRIPT = path.join(EXT_ROOT, 'scripts', 'package-vsix.cjs');
const extPkg = JSON.parse(fs.readFileSync(path.join(EXT_ROOT, 'package.json'), 'utf8'));
const EXPECTED_FOLDER = `${extPkg.publisher}.${extPkg.name}-${extPkg.version}`;

test('install-antigravity empaqueta vendor/roadmap-core y carga autónomamente', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'roadmap-pkg-test-'));
    try {
        execFileSync(process.execPath, [INSTALL_SCRIPT, `--dir=${tmpDir}`], {
            stdio: 'pipe',
        });

        const installedDir = path.join(tmpDir, EXPECTED_FOLDER);
        const vendoredIndex = path.join(installedDir, 'vendor', 'roadmap-core', 'src', 'index.js');
        assert.equal(fs.existsSync(vendoredIndex), true, `Falta ${vendoredIndex}`);
        for (const moduleFile of ['gitReadClient.js', 'integrationModel.js']) {
            const modulePath = path.join(installedDir, 'vendor', 'roadmap-core', 'src', moduleFile);
            assert.equal(fs.existsSync(modulePath), true, `Falta ${modulePath}`);
        }

        const loaderPath = path.join(installedDir, 'src', 'loadRoadmapCore.js');
        assert.equal(fs.existsSync(loaderPath), true, `Falta ${loaderPath}`);

        const loader = require(loaderPath);
        const resolved = loader.resolveRoadmapCorePath();
        assert.equal(
            path.resolve(resolved),
            path.join(installedDir, 'vendor', 'roadmap-core'),
            `Se esperaba resolución dentro del paquete instalado, obtuvo: ${resolved}`
        );

        assert.deepEqual(loader.DEFAULT_CONFIG.humanGateLabels, ['ready-for-human']);
        const model = loader.buildRoadmapModel({
            repository: { nameWithOwner: 'acme/demo' },
            milestones: [],
            issues: [],
        });
        assert.equal(model.frontierGroups[2].label, 'Puertas Humanas');

        assert.equal(typeof loader.readGitState, 'function');
        assert.equal(typeof loader.readGitDiffBetween, 'function');
        assert.equal(typeof loader.readGitFileAtRef, 'function');
        assert.equal(typeof loader.buildIntegrationModel, 'function');
        assert.equal(typeof loader.buildComparisonModel, 'function');
        assert.equal(typeof loader.formatIntegrationMarkdown, 'function');
        const integrationModel = loader.buildIntegrationModel({
            gitState: { isGitRepo: false },
            roadmapModel: model,
        });
        assert.match(loader.formatIntegrationMarkdown(integrationModel), /## Línea de Integración/);

        const ghClient = require(path.join(installedDir, 'src', 'githubClient.js'));
        assert.deepEqual(ghClient.parseRepoSlug('acme/demo'), {
            owner: 'acme',
            repo: 'demo',
            nameWithOwner: 'acme/demo',
            url: 'https://github.com/acme/demo',
        });
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('package-vsix incluye vendor/roadmap-core completo dentro del archivo .vsix', () => {
    execFileSync(process.execPath, [PACKAGE_VSIX_SCRIPT], { stdio: 'pipe' });

    const vsixPath = path.join(EXT_ROOT, 'dist', `${extPkg.name}-${extPkg.version}.vsix`);
    assert.equal(fs.existsSync(vsixPath), true, `Falta ${vsixPath}`);

    const entries = execFileSync('unzip', ['-Z1', vsixPath], { encoding: 'utf8' })
        .split(/\r?\n/)
        .filter(Boolean);

    for (const required of [
        'extension/vendor/roadmap-core/package.json',
        'extension/vendor/roadmap-core/src/index.js',
        'extension/vendor/roadmap-core/src/treeModel.js',
        'extension/vendor/roadmap-core/src/settings.js',
        'extension/vendor/roadmap-core/src/githubReadClient.js',
        'extension/vendor/roadmap-core/src/gitReadClient.js',
        'extension/vendor/roadmap-core/src/integrationModel.js',
        'extension/vendor/roadmap-core/src/markdownFormatter.js',
        'extension/vendor/roadmap-core/src/cli.js',
    ]) {
        assert.equal(entries.includes(required), true, `Falta ${required} en ${vsixPath}`);
    }
});
